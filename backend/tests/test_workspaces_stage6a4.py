"""Stage 6A.4 tests: multi-company workspaces, auth & data isolation, safe arithmetic, chunk boundaries, typo retrieval, and evaluator scoring."""

from pathlib import Path
import secrets

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.schemas import EvalDatasetQuestion, SearchResultItem
from app.services.claim_verifier import verify_claim_grounding_detailed
from app.services.evaluation_service import _check_answer_correctness
from app.services.rag_service import (
    LLMRAGOutput,
    RAGService,
    _safe_fuzzy_corpus_match,
)
from app.services.workspace_store import DEFAULT_WORKSPACE_ID, DEMO_NEXACORE_WORKSPACE_ID


POLICIES_DIR = Path(__file__).resolve().parent.parent / "data" / "policies"
NEXACORE_DIR = Path(__file__).resolve().parent.parent / "data" / "test_fixtures" / "nexacore"


def _make_app(tmp_path: Path, monkeypatch, **setting_overrides):
    temp_data = tmp_path / "data"
    temp_policies = temp_data / "policies"
    temp_policies.mkdir(parents=True, exist_ok=True)
    for pdf in POLICIES_DIR.glob("*.pdf"):
        (temp_policies / pdf.name).write_bytes(pdf.read_bytes())

    passcode = setting_overrides.pop("ADMIN_PASSCODE", secrets.token_urlsafe(12))
    params = {
        "DATA_DIR": temp_data,
        "CHROMA_PERSIST_DIR": tmp_path / "chroma_db",
        "GEMINI_API_KEY": "test-fake-key",
        "ADMIN_PASSCODE": passcode,
    }
    params.update(setting_overrides)
    test_settings = Settings(**params)
    monkeypatch.setattr("app.main.get_settings", lambda: test_settings)
    return create_app(), test_settings, passcode


def _login_admin(client: TestClient, passcode: str) -> dict[str, str]:
    resp = client.post("/api/auth/login", json={"passcode": passcode})
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_workspace_crud_default_protection_and_cascading_delete(tmp_path: Path, monkeypatch):
    app, _settings, passcode = _make_app(tmp_path, monkeypatch)
    with TestClient(app) as client:
        # Unauthenticated sees default public_demo workspace with migrated 6 TechNova PDFs
        ws_list = client.get("/api/workspaces")
        assert ws_list.status_code == 200
        body = ws_list.json()
        assert body["default_workspace_id"] == DEFAULT_WORKSPACE_ID
        assert len(body["workspaces"]) == 1
        tn = body["workspaces"][0]
        assert tn["workspace_id"] == DEFAULT_WORKSPACE_ID
        assert tn["is_default"] is True
        assert tn["document_count"] == 6
        assert tn["chunk_count"] == 29
        assert tn["vector_count"] == 29

        # Unauthenticated mutations rejected
        assert client.post("/api/workspaces", json={"name": "Acme", "visibility": "private"}).status_code == 401
        assert client.patch(f"/api/workspaces/{DEFAULT_WORKSPACE_ID}", json={"name": "Nope"}).status_code == 401
        assert client.delete(f"/api/workspaces/{DEFAULT_WORKSPACE_ID}").status_code == 401

        headers = _login_admin(client, passcode)

        # Create workspace omitting visibility -> MUST default to 'private' (fail-safe)
        create_resp = client.post(
            "/api/workspaces",
            json={"name": "NexaCore Technologies", "description": "Test corp"},
            headers=headers,
        )
        assert create_resp.status_code == 201
        nc = create_resp.json()
        nc_id = nc["workspace_id"]
        assert nc["visibility"] == "private"
        assert nc["document_count"] == 0

        # Duplicate workspace name rejected (case-insensitive)
        dup_resp = client.post(
            "/api/workspaces",
            json={"name": "nexacore technologies", "visibility": "private"},
            headers=headers,
        )
        assert dup_resp.status_code == 409

        # Update workspace description/name
        patch_resp = client.patch(
            f"/api/workspaces/{nc_id}",
            json={"description": "Updated description"},
            headers=headers,
        )
        assert patch_resp.status_code == 200
        assert patch_resp.json()["description"] == "Updated description"

        # Default workspace cannot be deleted
        del_default = client.delete(f"/api/workspaces/{DEFAULT_WORKSPACE_ID}", headers=headers)
        assert del_default.status_code == 409

        # Upload one NexaCore PDF into NexaCore workspace
        sample_pdf = sorted(NEXACORE_DIR.glob("*.pdf"))[0]
        with sample_pdf.open("rb") as fh:
            up = client.post(
                f"/api/documents/upload?workspace_id={nc_id}",
                files={"file": (sample_pdf.name, fh, "application/pdf")},
                headers=headers,
            )
        assert up.status_code == 201
        nc_doc = up.json()["document"]
        assert nc_doc["workspace_id"] == nc_id
        expected_vectors = nc_doc["chunk_count"]
        assert expected_vectors > 0

        # Same filename allowed in a different workspace (upload into default workspace)
        with sample_pdf.open("rb") as fh:
            up_tn = client.post(
                f"/api/documents/upload?workspace_id={DEFAULT_WORKSPACE_ID}",
                files={"file": (sample_pdf.name, fh, "application/pdf")},
                headers=headers,
            )
        assert up_tn.status_code == 201
        tn_dup_doc_id = up_tn.json()["document"]["doc_id"]

        # Delete duplicate from TechNova to keep TechNova at 6 docs
        assert (
            client.delete(
                f"/api/documents/{tn_dup_doc_id}?workspace_id={DEFAULT_WORKSPACE_ID}",
                headers=headers,
            ).status_code
            == 200
        )

        # Delete NexaCore workspace cascades docs and vectors accurately
        del_nc = client.delete(f"/api/workspaces/{nc_id}", headers=headers)
        assert del_nc.status_code == 200
        del_body = del_nc.json()
        assert del_body["deleted_documents"] == 1
        assert del_body["deleted_vectors"] == expected_vectors

        # TechNova remains completely untouched
        health = client.get(f"/api/health?workspace_id={DEFAULT_WORKSPACE_ID}").json()
        assert health["document_count"] == 6
        assert health["vector_count"] == 29


def test_cross_workspace_auth_and_isolation_enforcement(tmp_path: Path, monkeypatch):
    app, _settings, passcode = _make_app(tmp_path, monkeypatch)
    with TestClient(app) as client:
        headers = _login_admin(client, passcode)

        # Create two private workspaces A and B
        ws_a = client.post(
            "/api/workspaces",
            json={"name": "Alpha Corp", "visibility": "private"},
            headers=headers,
        ).json()["workspace_id"]
        ws_b = client.post(
            "/api/workspaces",
            json={"name": "Beta Corp", "visibility": "private"},
            headers=headers,
        ).json()["workspace_id"]

        pdfs = sorted(NEXACORE_DIR.glob("*.pdf"))
        with pdfs[0].open("rb") as fh:
            doc_a = client.post(
                f"/api/documents/upload?workspace_id={ws_a}",
                files={"file": (pdfs[0].name, fh, "application/pdf")},
                headers=headers,
            ).json()["document"]
        with pdfs[1].open("rb") as fh:
            doc_b = client.post(
                f"/api/documents/upload?workspace_id={ws_b}",
                files={"file": (pdfs[1].name, fh, "application/pdf")},
                headers=headers,
            ).json()["document"]

        # Unauthenticated cannot see or query private workspaces
        listed_unauth = [w["workspace_id"] for w in client.get("/api/workspaces").json()["workspaces"]]
        assert ws_a not in listed_unauth and ws_b not in listed_unauth
        assert client.get(f"/api/documents?workspace_id={ws_a}").status_code == 401
        assert client.get(f"/api/health?workspace_id={ws_a}").status_code == 401
        assert client.post("/api/search", json={"query": "leave", "workspace_id": ws_a}).status_code == 401
        assert client.post("/api/chat", json={"question": "What is leave?", "workspace_id": ws_a}).status_code == 401
        assert client.get(f"/api/evaluation/overview?workspace_id={ws_a}").status_code == 401

        # Scoped member token for Alpha ONLY gets 403 on Beta
        member_a_token = app.state.auth_service.issue_token(role="member", workspace_ids=[ws_a])
        member_a_headers = {"Authorization": f"Bearer {member_a_token}"}
        listed_member_a = [
            w["workspace_id"]
            for w in client.get("/api/workspaces", headers=member_a_headers).json()["workspaces"]
        ]
        assert ws_a in listed_member_a
        assert ws_b not in listed_member_a
        assert client.get(f"/api/documents?workspace_id={ws_a}", headers=member_a_headers).status_code == 200
        assert client.get(f"/api/documents?workspace_id={ws_b}", headers=member_a_headers).status_code == 403
        assert client.post(
            "/api/search", json={"query": "policy", "workspace_id": ws_b}, headers=member_a_headers
        ).status_code == 403
        assert client.post(
            "/api/chat", json={"question": "What is policy?", "workspace_id": ws_b}, headers=member_a_headers
        ).status_code == 403

        # Manipulated / invalid workspace IDs rejected cleanly
        assert client.get("/api/documents?workspace_id=../evil", headers=headers).status_code == 400
        assert client.get("/api/documents?workspace_id=ws-does-not-exist", headers=headers).status_code == 404

        # Cross-workspace doc_id access returns 404 across chunks, search, chat, and delete
        assert (
            client.get(f"/api/documents/{doc_b['doc_id']}/chunks?workspace_id={ws_a}", headers=headers).status_code
            == 404
        )
        assert (
            client.post(
                "/api/search",
                json={"query": "leave", "workspace_id": ws_a, "doc_id": doc_b["doc_id"]},
                headers=headers,
            ).status_code
            == 404
        )
        assert (
            client.post(
                "/api/chat",
                json={"question": "What is the policy?", "workspace_id": ws_a, "doc_id": doc_b["doc_id"]},
                headers=headers,
            ).status_code
            == 404
        )
        assert (
            client.delete(
                f"/api/documents/{doc_b['doc_id']}?workspace_id={ws_a}", headers=headers
            ).status_code
            == 404
        )

        # Search inside Alpha never returns Beta or TechNova chunks
        search_a = client.post(
            "/api/search",
            json={"query": "policy employee leave remote expense", "top_k": 10, "workspace_id": ws_a},
            headers=headers,
        )
        assert search_a.status_code == 200
        results_a = search_a.json()["results"]
        assert results_a
        assert all(r["doc_id"] == doc_a["doc_id"] for r in results_a)
        assert all(r["workspace_id"] == ws_a for r in results_a)

        # Ensure doc_b is still intact in Beta
        assert (
            client.get(f"/api/documents/{doc_b['doc_id']}/chunks?workspace_id={ws_b}", headers=headers).status_code
            == 200
        )


def test_safe_deterministic_arithmetic_accepts_valid_and_rejects_wrong_math():
    # Clock-time delta: 10:18 AM vs 10:00 AM = 18 minutes (and 18 - 10 = 8 minutes past grace window)
    ev_clock = [
        "Core collaboration hours start at 10:00 AM. Employees have a 10-minute grace window after core start time."
    ]
    assert verify_claim_grounding_detailed(
        "Arriving at 10:18 AM is 18 minutes after 10:00 AM, which is 8 minutes past the 10-minute grace window.",
        "I clocked in at 10:18 AM when core hours start at 10:00 AM. Am I late?",
        ev_clock,
    ).passed
    assert not verify_claim_grounding_detailed(
        "Arriving at 10:18 AM is 25 minutes after 10:00 AM.",
        "I clocked in at 10:18 AM when core hours start at 10:00 AM.",
        ev_clock,
    ).passed

    # Percentage * user amount: 25% of $800 = $200
    ev_pct = [
        "Monthly home office stipend reimbursement covers 25% of eligible internet bills up to a $250 cap."
    ]
    assert verify_claim_grounding_detailed(
        "For an $800 bill, 25% equals $200, which is within the $250 cap.",
        "My bill is $800. How much is 25% reimbursed?",
        ev_pct,
    ).passed
    assert not verify_claim_grounding_detailed(
        "For an $800 bill, 25% equals $350.",
        "My bill is $800. How much is 25% reimbursed?",
        ev_pct,
    ).passed

    # Calendar date interval: Oct 1 to Nov 20 = 50 days (and 50 - 30 = 20 days over 30-day limit)
    ev_date = ["Temporary remote work requests are limited to 30 calendar days per year."]
    assert verify_claim_grounding_detailed(
        "Working remotely from Oct 1 to Nov 20 is 50 calendar days, exceeding the 30 calendar days limit by 20 days.",
        "I want to work remotely from Oct 1 to Nov 20. Is that allowed?",
        ev_date,
    ).passed
    assert not verify_claim_grounding_detailed(
        "Working remotely from Oct 1 to Nov 20 is 42 calendar days.",
        "I want to work remotely from Oct 1 to Nov 20.",
        ev_date,
    ).passed

    # Simple scenario delta: 45 - 30 = 15 more days
    assert verify_claim_grounding_detailed(
        "45 calendar days exceeds the 30 calendar days limit by 15 more days.",
        "Can I request 45 calendar days of remote work?",
        ev_date,
    ).passed
    assert not verify_claim_grounding_detailed(
        "Employees are entitled to 99 days of temporary remote work.",
        "Can I get 99 days of remote work?",
        ev_date,
    ).passed


def test_chunk_boundary_expansion_promotes_adjacent_chunk_citation(tmp_path: Path, monkeypatch):
    app, settings, _passcode = _make_app(tmp_path, monkeypatch)
    with TestClient(app) as client:
        docs = client.get("/api/documents").json()["documents"]
        leave_doc = next(d for d in docs if d["document_name"] == "TechNova_Leave_Policy.pdf")
        chunks = client.get(f"/api/documents/{leave_doc['doc_id']}/chunks").json()["chunks"]
        # Find the TechNova split between "and 8" (p2_c0) and "weeks of 100% paid Parental Leave" (p2_c1)
        p2_c0 = next(c for c in chunks if c["page_number"] == 2 and c["chunk_index"] == 0)
        p2_c1 = next(c for c in chunks if c["page_number"] == 2 and c["chunk_index"] == 1)

        seed = SearchResultItem(
            chunk_id=p2_c0["chunk_id"],
            doc_id=p2_c0["doc_id"],
            workspace_id=DEFAULT_WORKSPACE_ID,
            document_name=p2_c0["document_name"],
            page_number=p2_c0["page_number"],
            chunk_index=p2_c0["chunk_index"],
            global_chunk_index=p2_c0["global_chunk_index"],
            text=p2_c0["text"],
            similarity_score=0.72,
            distance=0.28,
        )
        # End-to-end RAGService check: model only cites p2_c0, while the 6-month eligibility
        # requirement lives strictly in adjacent continuation chunk p2_c1 -> verifier promotes p2_c1 explicitly.
        def runner(context: str, question: str) -> LLMRAGOutput:
            assert p2_c1["chunk_id"] in context
            return LLMRAGOutput(
                answered=True,
                answer=(
                    f"Secondary caregivers receive 8 weeks of 100% paid Parental Leave after "
                    f"completing at least 6 months of continuous full-time service "
                    f"[{p2_c0['document_name']}, p. {p2_c0['page_number']}]."
                ),
                cited_chunk_ids=[p2_c0["chunk_id"]],
            )

        svc = RAGService(
            settings=settings,
            vector_store=app.state.document_store.vector_store,
            llm_runner=runner,
        )
        expanded, adjacent_map = svc._expand_chunk_boundaries(
            [seed], workspace_id=DEFAULT_WORKSPACE_ID
        )
        expanded_ids = {c.chunk_id for c in expanded}
        assert p2_c1["chunk_id"] in expanded_ids
        assert p2_c0["chunk_id"] in adjacent_map

        res = svc.answer_question(
            "How many weeks of paid parental leave do secondary caregivers get?",
            workspace_id=DEFAULT_WORKSPACE_ID,
            doc_id=leave_doc["doc_id"],
            company_name="TechNova Solutions",
        )
        assert res.grounded is True
        cited_ids = {c.chunk_id for c in res.citations}
        assert p2_c0["chunk_id"] in cited_ids
        assert p2_c1["chunk_id"] in cited_ids


def test_heavy_typo_fuzzy_matching_and_evaluator_scoring_fixes():
    vocab = ["upload", "personal", "dropbox", "google", "drive", "parental", "leave"]
    assert _safe_fuzzy_corpus_match("uplod", vocab) == "upload"
    assert _safe_fuzzy_corpus_match("persnal", vocab) == "personal"
    assert _safe_fuzzy_corpus_match("dropbx", vocab) == "dropbox"
    assert _safe_fuzzy_corpus_match("gogle", vocab) == "google"
    assert _safe_fuzzy_corpus_match("drve", vocab) == "drive"

    # Word boundary fix: forbidden "2 hours" must NOT match "12 hours"
    q_12 = EvalDatasetQuestion(
        id="T-WB",
        category="Direct",
        question="What is the minimum response window?",
        expect_grounded=True,
        expected_answer="12 hours",
        expected_sources=[],
        required_fact_groups=[["12 hours"]],
        forbidden_phrases=["2 hours"],
    )
    ans_12 = "The minimum response window is 12 hours after an incident."
    ok, reasons = _check_answer_correctness(ans_12, q_12)
    assert ok is True, reasons

    # Still catches genuine forbidden "2 hours"
    q_bad = EvalDatasetQuestion(
        id="T-BAD",
        category="Direct",
        question="When to respond?",
        expect_grounded=True,
        expected_answer="within",
        expected_sources=[],
        required_fact_groups=[["within"]],
        forbidden_phrases=["2 hours"],
    )
    ok_bad, _reasons_bad = _check_answer_correctness("Please respond within 2 hours.", q_bad)
    assert ok_bad is False

    # Negation fix: "do not permit rollover" must NOT fail forbidden "rollover"
    q_neg = EvalDatasetQuestion(
        id="T-NEG",
        category="Direct",
        question="Do wellness credits roll over?",
        expect_grounded=True,
        expected_answer="No rollover",
        expected_sources=[],
        required_fact_groups=[["unused"]],
        forbidden_phrases=["rollover"],
    )
    ans_neg = "The policy states that we do not permit rollover of unused wellness credits."
    ok_neg, reasons_neg = _check_answer_correctness(ans_neg, q_neg)
    assert ok_neg is True, reasons_neg


def test_demo_bootstrap_idempotent_and_respects_intentional_deletion(tmp_path: Path, monkeypatch):
    """Fresh install seeds both TechNova (6/29) & NexaCore (6/25) = 12/54, stays idempotent, and respects deletions."""
    app, settings, passcode = _make_app(tmp_path, monkeypatch)
    nc_fixtures = settings.DATA_DIR / "test_fixtures" / "nexacore"
    nc_fixtures.mkdir(parents=True, exist_ok=True)
    for pdf in NEXACORE_DIR.glob("*.pdf"):
        (nc_fixtures / pdf.name).write_bytes(pdf.read_bytes())

    # Boot 1: Fresh install populates both demo workspaces (12 PDFs / 54 vectors)
    with TestClient(app) as client:
        ws_list = client.get("/api/workspaces").json()
        assert ws_list["total_workspaces"] == 2
        by_id = {w["workspace_id"]: w for w in ws_list["workspaces"]}
        assert by_id[DEFAULT_WORKSPACE_ID]["document_count"] == 6
        assert by_id[DEFAULT_WORKSPACE_ID]["vector_count"] == 29
        assert by_id[DEMO_NEXACORE_WORKSPACE_ID]["document_count"] == 6
        assert by_id[DEMO_NEXACORE_WORKSPACE_ID]["vector_count"] == 25
        health = client.get("/api/health").json()
        assert health["total_document_count"] == 12
        assert health["total_vector_count"] == 54

    # Boot 2: Restart is strictly idempotent (zero duplicates)
    app2 = create_app()
    with TestClient(app2) as client:
        health = client.get("/api/health").json()
        assert health["workspace_count"] == 2
        assert health["total_document_count"] == 12
        assert health["total_vector_count"] == 54

        # Intentionally delete one TechNova sample PDF + the entire NexaCore demo workspace
        headers = _login_admin(client, passcode)
        tn_docs = client.get(f"/api/documents?workspace_id={DEFAULT_WORKSPACE_ID}").json()["documents"]
        removed_doc = tn_docs[0]
        assert (
            client.delete(
                f"/api/documents/{removed_doc['doc_id']}?workspace_id={DEFAULT_WORKSPACE_ID}",
                headers=headers,
            ).status_code
            == 200
        )
        assert (
            client.delete(
                f"/api/workspaces/{DEMO_NEXACORE_WORKSPACE_ID}",
                headers=headers,
            ).status_code
            == 200
        )

    # Boot 3: Restart MUST respect both intentional deletions (no resurrection)
    app3 = create_app()
    with TestClient(app3) as client:
        ws_list = client.get("/api/workspaces").json()
        assert ws_list["total_workspaces"] == 1
        tn_docs_after = client.get(f"/api/documents?workspace_id={DEFAULT_WORKSPACE_ID}").json()["documents"]
        assert len(tn_docs_after) == 5
        assert all(d["doc_id"] != removed_doc["doc_id"] for d in tn_docs_after)


def test_evaluation_endpoint_workspace_isolation_and_shared_labels(tmp_path: Path, monkeypatch):
    """Shared fictional benchmark mutations reject non-default workspaces and reads carry report_scope metadata."""
    app, settings, passcode = _make_app(tmp_path, monkeypatch)
    # Copy real evaluation dataset for dataset/overview endpoints
    real_eval_dir = Path(__file__).resolve().parent.parent / "data" / "evaluation"
    dst_eval = settings.DATA_DIR / "evaluation"
    dst_eval.mkdir(parents=True, exist_ok=True)
    (dst_eval / "eval_dataset_56.json").write_bytes((real_eval_dir / "eval_dataset_56.json").read_bytes())

    # Verify production warnings helper emits non-sensitive messages without secrets
    prod_settings = Settings(ENVIRONMENT="production", ADMIN_PASSCODE="", SESSION_SECRET="")
    warns = prod_settings.production_config_warnings()
    assert len(warns) == 2

    with TestClient(app) as client:
        headers = _login_admin(client, passcode)
        priv_ws = client.post(
            "/api/workspaces",
            json={"name": "Private Eval Co"},
            headers=headers,
        ).json()
        assert priv_ws["visibility"] == "private"
        priv_id = priv_ws["workspace_id"]

        # Unauth read on private workspace evaluation overview blocked with 401
        assert client.get(f"/api/evaluation/overview?workspace_id={priv_id}").status_code == 401

        # Authorized overview returns empty history and no leaked TechNova retrieval study
        ov = client.get(f"/api/evaluation/overview?workspace_id={priv_id}", headers=headers)
        assert ov.status_code == 200
        assert ov.json()["latest_retrieval_study"] is None
        assert ov.json()["run_history"] == []

        # Shared fictional benchmark mutation endpoints reject non-default workspaces with 400
        assert (
            client.post(f"/api/evaluation/retrieval-analysis?workspace_id={priv_id}", headers=headers).status_code
            == 400
        )
        assert (
            client.post(
                "/api/evaluation/run",
                json={"mode": "mocked", "dataset_scope": "quick_14", "top_k": 8, "workspace_id": priv_id},
                headers=headers,
            ).status_code
            == 400
        )
        assert (
            client.post(
                f"/api/evaluation/robustness/retrieval-sweep?workspace_id={priv_id}",
                headers=headers,
            ).status_code
            == 400
        )

        # Shared fictional benchmark read endpoints clearly declare report_scope
        assert client.get("/api/evaluation/dataset").json()["report_scope"] == "shared_fictional_benchmark"
        assert client.get("/api/evaluation/robustness").json()["report_scope"] == "shared_fictional_benchmark"
        assert client.get("/api/evaluation/generalization").json()["report_scope"] == "shared_fictional_benchmark"

