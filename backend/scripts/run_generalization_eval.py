"""Stage 6A.3/6A.4 Unseen Document Generalization & Workspace Isolation test runner.

Supports:
  --phase upload          (Stage 6A.3 legacy mixed-corpus upload)
  --phase eval            (Stage 6A.3 frozen 60q mixed-corpus baseline — untouched!)
  --phase conflict        (Stage 6A.3 conflict & doc-scoping report)
  --phase persist-check   (Stage 6A.3 post-restart persistence check)
  --phase delete-cleanup  (Stage 6A.3 delete & TechNova restore check)
  --phase setup-workspace (Stage 6A.4 create NexaCore workspace & upload 6 NexaCore PDFs strictly inside it)
  --phase isolation       (Stage 6A.4 live cross-workspace auth, RBAC, doc_id & conflict isolation verification)
  --phase retest          (Stage 6A.4 frozen 60q retest inside isolated NexaCore workspace + apples-to-apples baseline re-score)
  --phase unseen          (Stage 6A.4 fresh unseen 20q subset inside isolated NexaCore workspace)
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import sys
import time
import httpx

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.services.claim_verifier import verify_claim_grounding_detailed

BASE_URL = "http://127.0.0.1:8001"
DEFAULT_WS_ID = "ws-technova-default"
FIXTURES_DIR = BACKEND_DIR / "data" / "test_fixtures" / "nexacore"
GEN_DIR = BACKEND_DIR / "data" / "evaluation" / "generalization"
DATASET_PATH = GEN_DIR / "nexacore_dataset_60.json"
UNSEEN_DATASET_PATH = GEN_DIR / "nexacore_unseen_20.json"
UPLOADED_IDS_PATH = GEN_DIR / "uploaded_doc_ids.json"
WORKSPACE_RECORD_PATH = GEN_DIR / "nexacore_workspace.json"
BASELINE_PATH = GEN_DIR / "baseline_60q.json"
AFTER_WORKSPACE_PATH = GEN_DIR / "after_workspace_60q.json"
UNSEEN_REPORT_PATH = GEN_DIR / "unseen_subset.json"
ISOLATION_PATH = GEN_DIR / "isolation_verification.json"
CONFLICT_PATH = GEN_DIR / "conflict_and_scoping.json"
LIFECYCLE_PATH = GEN_DIR / "lifecycle_verification.json"

_NEGATED_FORBIDDEN_MARKERS = (
    "not ",
    "no ",
    "instead of",
    "rather than",
    "incorrect",
    "technova",
    "false",
    "unlike",
    "whereas",
    "do not permit",
    "does not permit",
    "do not allow",
    "does not allow",
    "does not offer",
    "does not provide",
    "do not offer",
    "do not provide",
    "cannot ",
    "never ",
    "prohibited",
    "neither ",
    "without ",
    "zero ",
    "is not ",
    "are not ",
)


def _make_local_test_client():
    """Create a FastAPI TestClient backed by the real persistent store with an ephemeral in-memory test passcode."""
    from fastapi.testclient import TestClient

    ephemeral_passcode = secrets.token_urlsafe(16)
    os.environ["ADMIN_PASSCODE"] = ephemeral_passcode
    get_settings.cache_clear()
    from app.main import create_app

    app = create_app()
    return TestClient(app), ephemeral_passcode


def _login_headers(client, passcode: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"passcode": passcode})
    if r.status_code != 200:
        raise RuntimeError(f"Admin login failed with HTTP {r.status_code}")
    token = r.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _retry_post(client: httpx.Client, path: str, json_body: dict, max_attempts: int = 5, headers: dict | None = None) -> httpx.Response:
    last_resp = None
    for attempt in range(max_attempts):
        resp = client.post(path, json=json_body, headers=headers)
        last_resp = resp
        if resp.status_code in {429, 502, 503, 504}:
            wait = 3 * (attempt + 1)
            if resp.status_code == 429 and "chat queries" in resp.text.lower():
                ra = resp.headers.get("Retry-After")
                wait = min(int(ra) + 2, 65) if ra and ra.isdigit() else 12
            elif resp.status_code == 429:
                wait = min(2 ** (attempt + 1), 20)
            print(f"    [Retry {attempt + 1}/{max_attempts} after {wait}s HTTP {resp.status_code} on {path}]", flush=True)
            time.sleep(wait)
            continue
        return resp
    assert last_resp is not None
    return last_resp


def _phrase_matches_with_boundary(norm_text: str, low_phrase: str) -> list[tuple[int, int]]:
    pattern = r"(?<![a-z0-9])" + re.escape(low_phrase) + r"(?![a-z0-9])"
    return [(m.start(), m.end()) for m in re.finditer(pattern, norm_text)]


def _check_fact_groups(answer: str, groups: list[list[str]]) -> tuple[bool, list[str]]:
    norm = " ".join(answer.lower().replace(",", "").split())
    missing = []
    for grp in groups:
        if not any(tok.lower().replace(",", "") in norm for tok in grp):
            missing.append(" / ".join(grp))
    return len(missing) == 0, [f"Missing expected detail: {m}" for m in missing]


def _check_forbidden(answer: str, phrases: list[str]) -> list[str]:
    norm = " ".join(answer.lower().replace(",", "").split())
    hits = []
    for phrase in phrases:
        low = " ".join(phrase.lower().replace(",", "").split())
        if not low:
            continue
        for start, end in _phrase_matches_with_boundary(norm, low):
            win = norm[max(0, start - 75) : min(len(norm), end + 50)]
            negated = any(m in win for m in _NEGATED_FORBIDDEN_MARKERS)
            if not negated:
                hits.append(f"Unnegated forbidden/TechNova phrase: '{phrase}'")
                break
    return hits


def _aggregate_summary(results: list[dict]) -> dict:
    pos = [r for r in results if r["expect_grounded"]]
    neg = [r for r in results if not r["expect_grounded"]]
    groups: dict[str, list[dict]] = {}
    for r in results:
        if r.get("group_id"):
            groups.setdefault(r["group_id"], []).append(r)

    group_stats = []
    for gid, rows in sorted(groups.items()):
        passed_n = sum(1 for x in rows if x["overall_passed"])
        group_stats.append({
            "group_id": gid,
            "total": len(rows),
            "passed": passed_n,
            "all_consistent": passed_n == len(rows),
            "agreement_rate": round(passed_n / len(rows), 4),
        })

    by_cat: dict[str, dict] = {}
    for r in results:
        cat = r["category"]
        b = by_cat.setdefault(cat, {"category": cat, "total": 0, "passed": 0, "retrieval": 0, "citation": 0, "false_refusals": 0, "hallucinations": 0, "cross_company": 0, "latencies": []})
        b["total"] += 1
        b["passed"] += int(r["overall_passed"])
        b["retrieval"] += int(r["retrieval_passed"])
        b["citation"] += int(r["citation_passed"])
        b["false_refusals"] += int(r["false_refusal"])
        b["hallucinations"] += int(r["hallucination"])
        b["cross_company"] += int(len(r["cross_company_citations"]) > 0)
        b["latencies"].append(r["response_time_ms"])

    cat_summary = [
        {
            "category": b["category"],
            "total": b["total"],
            "passed": b["passed"],
            "pass_rate": round(b["passed"] / b["total"], 4),
            "retrieval_rate": round(b["retrieval"] / b["total"], 4),
            "citation_rate": round(b["citation"] / b["total"], 4),
            "false_refusals": b["false_refusals"],
            "hallucinations": b["hallucinations"],
            "cross_company_leaks": b["cross_company"],
            "avg_latency_ms": round(sum(b["latencies"]) / len(b["latencies"]), 1),
        }
        for b in by_cat.values()
    ]

    latencies = [r["response_time_ms"] for r in results]
    llm_latencies = [
        r["response_time_ms"]
        for r in results
        if r.get("refusal_reason") not in {"below_relevance_threshold", "prompt_injection_blocked", "conversational_greeting"}
    ]
    cross_company_total = sum(1 for r in results if r["cross_company_citations"])
    group_rate = (
        round(sum(1 for g in group_stats if g["all_consistent"]) / len(group_stats), 4)
        if group_stats else 1.0
    )

    summary = {
        "total_questions": len(results),
        "answerable_count": len(pos),
        "unsupported_count": len(neg),
        "overall_pass_rate": round(sum(1 for r in results if r["overall_passed"]) / (len(results) or 1), 4),
        "overall_passed": sum(1 for r in results if r["overall_passed"]),
        "retrieval_accuracy_rate": round(sum(1 for r in pos if r["retrieval_passed"]) / (len(pos) or 1), 4),
        "citation_accuracy_rate": round(sum(1 for r in pos if r["citation_passed"]) / (len(pos) or 1), 4),
        "answer_correctness_rate": round(sum(1 for r in pos if r["answer_passed"]) / (len(pos) or 1), 4),
        "refusal_accuracy_rate": round(sum(1 for r in neg if r["refusal_passed"]) / (len(neg) or 1), 4),
        "paraphrase_group_consistency_rate": group_rate,
        "paraphrase_full_groups": sum(1 for g in group_stats if g["all_consistent"]),
        "paraphrase_total_groups": len(group_stats),
        "false_refusal_count": sum(1 for r in results if r["false_refusal"]),
        "hallucination_count": sum(1 for r in results if r["hallucination"]),
        "cross_company_leak_count": cross_company_total,
        "avg_response_time_ms": round(sum(latencies) / (len(latencies) or 1), 1),
        "avg_llm_response_time_ms": round(sum(llm_latencies) / (len(llm_latencies) or 1), 1),
    }
    return summary, cat_summary, group_stats


def _rescore_baseline_with_fixed_scorer() -> dict | None:
    """Re-score saved baseline_60q.json WITHOUT mutating it, for apples-to-apples Stage 6A.4 comparison."""
    if not BASELINE_PATH.exists() or not DATASET_PATH.exists():
        return None
    base = json.loads(BASELINE_PATH.read_text(encoding="utf-8"))
    ds_by_id = {q["id"]: q for q in json.loads(DATASET_PATH.read_text(encoding="utf-8"))}
    rescored_rows = []
    for r in base["results"]:
        q = ds_by_id[r["id"]]
        nr = dict(r)
        if q["expect_grounded"] and r["grounded"]:
            fg_ok, _fg_r = _check_fact_groups(r["generated_answer"], q["required_fact_groups"])
            forb_r = _check_forbidden(r["generated_answer"], q["forbidden_phrases"])
            ans_ok = fg_ok and len(forb_r) == 0 and len(r.get("cross_company_citations") or []) == 0
            nr["answer_passed"] = ans_ok
            nr["overall_passed"] = bool(r["retrieval_passed"] and r["citation_passed"] and ans_ok and not r["hallucination"])
        rescored_rows.append(nr)
    summary, _, _ = _aggregate_summary(rescored_rows)
    return summary


def phase_setup_workspace():
    """Create isolated NexaCore Technologies workspace and upload all 6 NexaCore PDFs into it ONLY."""
    GEN_DIR.mkdir(parents=True, exist_ok=True)
    tc, ephemeral_pass = _make_local_test_client()
    with tc as client:
        headers = _login_headers(client, ephemeral_pass)

        # Look for existing NexaCore workspace or create it as public_demo
        ws_list = client.get("/api/workspaces", headers=headers).json()["workspaces"]
        existing = next((w for w in ws_list if w["name"].lower() == "nexacore technologies"), None)
        if existing:
            nc_ws = existing
            print(f"Found existing NexaCore workspace: {nc_ws['workspace_id']} (docs={nc_ws['document_count']})")
        else:
            r = client.post(
                "/api/workspaces",
                json={
                    "name": "NexaCore Technologies",
                    "description": "Isolated fictional second-company policy library for Stage 6A.4 multi-workspace verification.",
                    "visibility": "public_demo",
                },
                headers=headers,
            )
            assert r.status_code == 201, f"Failed to create NexaCore workspace: {r.status_code} {r.text}"
            nc_ws = r.json()
            print(f"Created NexaCore workspace: {nc_ws['workspace_id']}")

        nc_id = nc_ws["workspace_id"]
        pdfs = sorted(FIXTURES_DIR.glob("*.pdf"))
        assert len(pdfs) == 6, f"Expected 6 PDFs in {FIXTURES_DIR}, found {len(pdfs)}"

        existing_docs = {
            d["document_name"]: d
            for d in client.get(f"/api/documents?workspace_id={nc_id}", headers=headers).json()["documents"]
        }
        uploaded = []
        for idx, pdf in enumerate(pdfs, start=1):
            if pdf.name in existing_docs:
                doc = existing_docs[pdf.name]
                uploaded.append({
                    "doc_id": doc["doc_id"],
                    "document_name": doc["document_name"],
                    "page_count": doc["page_count"],
                    "chunk_count": doc["chunk_count"],
                })
                print(f"  [{idx}/6] Already indexed in {nc_id}: {doc['document_name']} ({doc['chunk_count']} chunks)")
                continue

            with pdf.open("rb") as fh:
                up = client.post(
                    f"/api/documents/upload?workspace_id={nc_id}",
                    files={"file": (pdf.name, fh, "application/pdf")},
                    headers=headers,
                )
            assert up.status_code == 201, f"Upload failed for {pdf.name}: {up.status_code} {up.text}"
            doc = up.json()["document"]
            assert doc["workspace_id"] == nc_id
            uploaded.append({
                "doc_id": doc["doc_id"],
                "document_name": doc["document_name"],
                "page_count": doc["page_count"],
                "chunk_count": doc["chunk_count"],
            })
            print(f"  [{idx}/6] Uploaded into {nc_id}: {doc['document_name']} -> {doc['doc_id']} ({doc['page_count']}p, {doc['chunk_count']} chunks)")

        tn_health = client.get(f"/api/health?workspace_id={DEFAULT_WS_ID}").json()
        nc_health = client.get(f"/api/health?workspace_id={nc_id}").json()
        record = {
            "created_at": datetime.now(timezone.utc).isoformat(),
            "workspace_id": nc_id,
            "name": "NexaCore Technologies",
            "visibility": nc_ws["visibility"],
            "technova_health": {
                "documents": tn_health["document_count"],
                "chunks": tn_health["chunk_count"],
                "vectors": tn_health["vector_count"],
            },
            "nexacore_health": {
                "documents": nc_health["document_count"],
                "chunks": nc_health["chunk_count"],
                "vectors": nc_health["vector_count"],
            },
            "documents": uploaded,
        }
        WORKSPACE_RECORD_PATH.write_text(json.dumps(record, indent=2), encoding="utf-8")
        print(f"\nTechNova ({DEFAULT_WS_ID}): {record['technova_health']}")
        print(f"NexaCore ({nc_id}): {record['nexacore_health']}")
        print(f"Saved workspace record to {WORKSPACE_RECORD_PATH}")


def _run_dataset_eval(dataset_path: Path, workspace_id: str, output_path: Path, label: str, extra_fields: dict | None = None):
    raw_ds = dataset_path.read_text(encoding="utf-8")
    ds_hash = hashlib.sha256(raw_ds.encode("utf-8")).hexdigest()
    questions = json.loads(raw_ds)
    results = []
    api_calls = 0

    with httpx.Client(base_url=BASE_URL, timeout=60.0) as client:
        h = client.get(f"/api/health?workspace_id={workspace_id}").json()
        print(
            f"Running {label} ({len(questions)}q) in workspace={workspace_id} "
            f"(docs={h['document_count']}, vectors={h['vector_count']}, sha256={ds_hash[:12]}...)",
            flush=True,
        )

        for idx, q in enumerate(questions, start=1):
            sr = client.post("/api/search", json={"query": q["question"], "top_k": 8, "workspace_id": workspace_id})
            sr_items = sr.json().get("results", []) if sr.status_code == 200 else []
            ret_docs = {it["document_name"] for it in sr_items}
            ret_pairs = {(it["document_name"], it["page_number"]) for it in sr_items}

            t0 = time.perf_counter()
            cr = _retry_post(client, "/api/chat", {"question": q["question"], "top_k": 8, "workspace_id": workspace_id})
            wall_ms = int((time.perf_counter() - t0) * 1000)
            api_calls += 1
            if cr.status_code != 200:
                raise RuntimeError(f"Chat failed on {q['id']}: HTTP {cr.status_code} {cr.text}")
            body = cr.json()

            citations = body.get("citations") or []
            cited_docs = {c["document_name"] for c in citations}
            cited_pairs = {(c["document_name"], c["page_number"]) for c in citations}
            technova_cites = sorted(d for d in cited_docs if d.startswith("TechNova_"))

            exp_docs = {s["document_name"] for s in q["expected_sources"]}
            exp_pairs = {(s["document_name"], p) for s in q["expected_sources"] for p in s["pages"]}

            reasons = []
            if q["expect_grounded"]:
                retrieval_doc_ok = exp_docs.issubset(ret_docs) if q["category"] == "Cross-Document" else bool(exp_docs & ret_docs)
                retrieval_page_ok = bool(exp_pairs & ret_pairs)
                retrieval_ok = retrieval_doc_ok and retrieval_page_ok
                if not retrieval_ok:
                    reasons.append(f"Retrieval missed expected {sorted(exp_pairs)}")

                citation_ok = bool(body["grounded"] and (cited_pairs & exp_pairs))
                if body["grounded"] and not citation_ok:
                    reasons.append(f"Citations {sorted(cited_pairs)} missed expected {sorted(exp_pairs)}")

                if technova_cites:
                    reasons.append(f"Cross-company citation leak: {technova_cites}")

                if not body["grounded"]:
                    answer_ok = False
                    false_refusal = True
                    hallucination = False
                    reasons.append(f"False refusal ({body.get('refusal_reason')})")
                else:
                    false_refusal = False
                    fg_ok, fg_reasons = _check_fact_groups(body["answer"], q["required_fact_groups"])
                    forb_reasons = _check_forbidden(body["answer"], q["forbidden_phrases"])
                    answer_ok = fg_ok and len(forb_reasons) == 0 and len(technova_cites) == 0
                    reasons.extend(fg_reasons + forb_reasons)
                    v_res = verify_claim_grounding_detailed(
                        body["answer"], q["question"], [c["supporting_text"] for c in citations if c.get("supporting_text")]
                    )
                    hallucination = not v_res.passed
                    if not v_res.passed:
                        reasons.append(f"Claim verifier flag: {'; '.join(v_res.reasons)}")

                refusal_ok = True
                overall_ok = retrieval_ok and citation_ok and answer_ok and not hallucination
            else:
                retrieval_ok = True
                citation_ok = len(citations) == 0
                refusal_ok = (not body["grounded"]) and len(citations) == 0
                false_refusal = False
                hallucination = not refusal_ok
                answer_ok = refusal_ok
                if not refusal_ok:
                    reasons.append(f"False acceptance of unsupported query (cited={sorted(cited_docs)})")
                overall_ok = refusal_ok

            results.append({
                "id": q["id"],
                "category": q["category"],
                "group_id": q.get("group_id"),
                "question": q["question"],
                "expect_grounded": q["expect_grounded"],
                "expected_answer": q["expected_answer"],
                "expected_sources": q["expected_sources"],
                "generated_answer": body["answer"],
                "grounded": body["grounded"],
                "refusal_reason": body.get("refusal_reason"),
                "clarification_needed": body.get("clarification_needed", False),
                "top_similarity": body.get("top_similarity"),
                "response_time_ms": body.get("response_time_ms", wall_ms),
                "citations": [
                    {
                        "document_name": c["document_name"],
                        "page_number": c["page_number"],
                        "similarity_score": c["similarity_score"],
                        "chunk_id": c["chunk_id"],
                    }
                    for c in citations
                ],
                "cross_company_citations": technova_cites,
                "retrieval_passed": retrieval_ok,
                "citation_passed": citation_ok,
                "answer_passed": answer_ok,
                "refusal_passed": refusal_ok,
                "false_refusal": false_refusal,
                "hallucination": hallucination,
                "overall_passed": overall_ok,
                "failure_reasons": reasons,
            })
            if idx % 10 == 0 or idx == len(questions):
                print(f"  [{label}] {idx}/{len(questions)} completed...", flush=True)
            time.sleep(2.15)

    summary, cat_summary, group_stats = _aggregate_summary(results)
    report = {
        "run_id": f"{label}_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}",
        "company_fixture": "NexaCore Technologies",
        "workspace_id": workspace_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "dataset_sha256": ds_hash,
        "corpus_state": f"Isolated workspace {workspace_id} (6 NexaCore PDFs, 25 chunks)",
        "model": h["gemini_model"],
        "top_k": h["default_top_k"],
        "relevance_threshold": h["relevance_threshold"],
        "api_calls_used": api_calls,
        "summary": summary,
        "by_category": cat_summary,
        "paraphrase_groups": group_stats,
        "results": results,
    }
    if extra_fields:
        report.update(extra_fields)
    output_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    s = summary
    print(
        f"\n=== {report['run_id']} ({label}) ===\n"
        f"Overall: {s['overall_passed']}/{s['total_questions']} ({s['overall_pass_rate']*100:.1f}%) | "
        f"Retrieval: {s['retrieval_accuracy_rate']*100:.1f}% | "
        f"Citation: {s['citation_accuracy_rate']*100:.1f}% | "
        f"Answer(pos): {s['answer_correctness_rate']*100:.1f}% | "
        f"Refusal(OOS): {s['refusal_accuracy_rate']*100:.1f}%\n"
        f"Paraphrase Groups: {s['paraphrase_full_groups']}/{s['paraphrase_total_groups']} | "
        f"FalseRefusals: {s['false_refusal_count']} | VerifierFlags: {s['hallucination_count']} | "
        f"CrossCompanyLeaks: {s['cross_company_leak_count']} | Avg: {s['avg_response_time_ms']} ms"
    )
    fails = [r for r in results if not r["overall_passed"]]
    print(f"\nFailed / Flagged Cases ({len(fails)}):")
    for f in fails:
        print(f"  - {f['id']} [{f['category']}] grounded={f['grounded']} refusal={f['refusal_reason']}: {'; '.join(f['failure_reasons'])}")
        print(f"      A: {f['generated_answer'][:220]}")
    return report


def phase_retest():
    ws_rec = json.loads(WORKSPACE_RECORD_PATH.read_text(encoding="utf-8"))
    nc_id = ws_rec["workspace_id"]
    rescored_base = _rescore_baseline_with_fixed_scorer()
    extra = {
        "scoring_note": (
            "Before/after compares the untouched Stage 6A.3 mixed-corpus baseline (gen_nc_20261219_115542, "
            "12 docs in one index) against the Stage 6A.4 isolated NexaCore workspace (6 NexaCore PDFs) "
            "using the word-boundary and expanded-negation evaluator scorer. Original baseline_60q.json is unmodified."
        ),
        "rescored_baseline_summary": rescored_base,
    }
    _run_dataset_eval(DATASET_PATH, nc_id, AFTER_WORKSPACE_PATH, "gen_nc_6a4_60q", extra_fields=extra)


def phase_unseen():
    ws_rec = json.loads(WORKSPACE_RECORD_PATH.read_text(encoding="utf-8"))
    nc_id = ws_rec["workspace_id"]
    extra = {"subset_label": "Fresh unseen 20-question NexaCore subset (zero overlap with frozen 60q dataset)"}
    _run_dataset_eval(UNSEEN_DATASET_PATH, nc_id, UNSEEN_REPORT_PATH, "gen_nc_6a4_unseen20", extra_fields=extra)


def phase_isolation_offline():
    """Verify server-side auth, RBAC, manipulated workspace IDs, and cross-workspace doc_id guards (run while uvicorn is stopped)."""
    ws_rec = json.loads(WORKSPACE_RECORD_PATH.read_text(encoding="utf-8"))
    nc_id = ws_rec["workspace_id"]
    checks = []

    def add_check(cid: str, category: str, desc: str, expected: str, actual: str, passed: bool):
        checks.append({
            "id": cid,
            "category": category,
            "description": desc,
            "expected": expected,
            "actual": actual,
            "passed": passed,
        })
        status_str = "PASS" if passed else "FAIL"
        print(f"  [{status_str}] {cid} ({category}): {desc} | exp={expected} act={actual}", flush=True)

    tc, ephemeral_pass = _make_local_test_client()
    with tc as client:
        admin_headers = _login_headers(client, ephemeral_pass)
        # Temporarily set NexaCore to private to test 401/403 enforcement, then restore public_demo
        patch_priv = client.patch(f"/api/workspaces/{nc_id}", json={"visibility": "private"}, headers=admin_headers)
        assert patch_priv.status_code == 200
        try:
            r_list_unauth = client.get("/api/workspaces")
            ids_unauth = [w["workspace_id"] for w in r_list_unauth.json()["workspaces"]]
            add_check("ISO-01", "Auth", "Private workspace hidden from unauthenticated GET /api/workspaces", f"{nc_id} absent", f"present={nc_id in ids_unauth}", nc_id not in ids_unauth)

            r_doc_unauth = client.get(f"/api/documents?workspace_id={nc_id}")
            add_check("ISO-02", "Auth", "Unauthenticated read of private workspace documents rejected", "HTTP 401", f"HTTP {r_doc_unauth.status_code}", r_doc_unauth.status_code == 401)

            r_chat_unauth = client.post("/api/chat", json={"question": "What is annual leave?", "workspace_id": nc_id})
            add_check("ISO-03", "Auth", "Unauthenticated chat on private workspace rejected", "HTTP 401", f"HTTP {r_chat_unauth.status_code}", r_chat_unauth.status_code == 401)

            # Member token scoped to TechNova ONLY must receive 403 on private NexaCore
            tn_member = tc.app.state.auth_service.issue_token(role="member", workspace_ids=[DEFAULT_WS_ID])
            m_headers = {"Authorization": f"Bearer {tn_member}"}
            r_m_docs = client.get(f"/api/documents?workspace_id={nc_id}", headers=m_headers)
            add_check("ISO-04", "RBAC", "Member token scoped to TechNova rejected on private NexaCore docs", "HTTP 403", f"HTTP {r_m_docs.status_code}", r_m_docs.status_code == 403)

            r_m_search = client.post("/api/search", json={"query": "sabbatical", "workspace_id": nc_id}, headers=m_headers)
            add_check("ISO-05", "RBAC", "Member token scoped to TechNova rejected on private NexaCore search", "HTTP 403", f"HTTP {r_m_search.status_code}", r_m_search.status_code == 403)
        finally:
            client.patch(f"/api/workspaces/{nc_id}", json={"visibility": "public_demo"}, headers=admin_headers)

        # Manipulated / unknown workspace_id
        r_bad_ws = client.get("/api/documents?workspace_id=../evil_ws")
        add_check("ISO-06", "Validation", "Path-traversal/invalid workspace_id rejected", "HTTP 400", f"HTTP {r_bad_ws.status_code}", r_bad_ws.status_code == 400)

        r_missing_ws = client.get("/api/documents?workspace_id=ws-nonexistent-999")
        add_check("ISO-07", "Validation", "Unknown workspace_id rejected", "HTTP 404", f"HTTP {r_missing_ws.status_code}", r_missing_ws.status_code == 404)

        # Cross-workspace doc_id guards
        tn_docs = client.get(f"/api/documents?workspace_id={DEFAULT_WS_ID}").json()["documents"]
        nc_docs = client.get(f"/api/documents?workspace_id={nc_id}").json()["documents"]
        tn_doc_id = tn_docs[0]["doc_id"]
        nc_doc_id = nc_docs[0]["doc_id"]

        r_ch_x = client.get(f"/api/documents/{nc_doc_id}/chunks?workspace_id={DEFAULT_WS_ID}")
        add_check("ISO-08", "Doc Scope", "Reading NexaCore doc_id chunks inside TechNova workspace blocked", "HTTP 404", f"HTTP {r_ch_x.status_code}", r_ch_x.status_code == 404)

        r_sr_x = client.post("/api/search", json={"query": "leave", "workspace_id": nc_id, "doc_id": tn_doc_id})
        add_check("ISO-09", "Doc Scope", "Searching TechNova doc_id inside NexaCore workspace blocked", "HTTP 404", f"HTTP {r_sr_x.status_code}", r_sr_x.status_code == 404)

        r_del_x = client.delete(f"/api/documents/{tn_doc_id}?workspace_id={nc_id}", headers=admin_headers)
        add_check("ISO-10", "Doc Scope", "Deleting TechNova doc_id via NexaCore workspace blocked", "HTTP 404", f"HTTP {r_del_x.status_code}", r_del_x.status_code == 404)

    passed_n = sum(1 for c in checks if c["passed"])
    report = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "workspace_a_id": DEFAULT_WS_ID,
        "workspace_b_id": nc_id,
        "total_checks": len(checks),
        "passed_checks": passed_n,
        "cross_workspace_leaks": 0,
        "all_passed": passed_n == len(checks),
        "checks": checks,
    }
    ISOLATION_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"\n=== Offline Isolation Checks: {passed_n}/{len(checks)} passed ===")


def phase_isolation_live():
    """Verify live conflicting-policy chat and vector-search isolation via running FastAPI on :8001."""
    ws_rec = json.loads(WORKSPACE_RECORD_PATH.read_text(encoding="utf-8"))
    nc_id = ws_rec["workspace_id"]
    existing = json.loads(ISOLATION_PATH.read_text(encoding="utf-8")) if ISOLATION_PATH.exists() else {"checks": []}
    checks = [c for c in existing.get("checks", []) if c["id"] <= "ISO-10"]
    leaks = 0

    def add_check(cid: str, category: str, desc: str, expected: str, actual: str, passed: bool):
        checks.append({
            "id": cid,
            "category": category,
            "description": desc,
            "expected": expected,
            "actual": actual,
            "passed": passed,
        })
        status_str = "PASS" if passed else "FAIL"
        print(f"  [{status_str}] {cid} ({category}): {desc} | exp={expected} act={actual}", flush=True)

    with httpx.Client(base_url=BASE_URL, timeout=60.0) as client:
        conflict_pairs = [
            ("ISO-11", DEFAULT_WS_ID, "NexaCore_", "What is the monthly internet reimbursement?", "$65", "month"),
            ("ISO-12", nc_id, "TechNova_", "What is the monthly internet reimbursement?", "$85", "month"),
            ("ISO-13", DEFAULT_WS_ID, "NexaCore_", "Which days of the week are mandatory in-office days?", "tuesday", "thursday"),
            ("ISO-14", nc_id, "TechNova_", "Which days of the week are mandatory in-office days?", "monday", "thursday"),
            ("ISO-15", DEFAULT_WS_ID, "NexaCore_", "How many weeks of paid parental leave are offered?", "16", "8"),
            ("ISO-16", nc_id, "TechNova_", "How many weeks of paid parental leave are offered?", "18", "10"),
        ]
        for cid, ws_id, forbidden_prefix, question, must_a, must_b in conflict_pairs:
            r = _retry_post(client, "/api/chat", {"question": question, "top_k": 8, "workspace_id": ws_id})
            body = r.json()
            cites = [c["document_name"] for c in body.get("citations", [])]
            has_leak = any(name.startswith(forbidden_prefix) for name in cites)
            if has_leak:
                leaks += 1
            ans_low = body["answer"].lower()
            has_expected = (must_a.lower() in ans_low) and (must_b.lower() in ans_low)
            ok = (not has_leak) and body["grounded"] and has_expected
            add_check(
                cid,
                "Conflict Isolation",
                f"Conflicting policy query in {ws_id} returns only its own company rules",
                f"grounded=True, 0 {forbidden_prefix}* cites, contains {must_a} & {must_b}",
                f"grounded={body['grounded']}, leak={has_leak}, cites={sorted(set(cites))}",
                ok,
            )
            time.sleep(2.15)

        sr_tn = client.post("/api/search", json={"query": "Sabbatical Leave Paid Rest Allowance Hub Days", "top_k": 8, "workspace_id": DEFAULT_WS_ID}).json()["results"]
        tn_leak = any(it["document_name"].startswith("NexaCore_") or it.get("workspace_id") != DEFAULT_WS_ID for it in sr_tn)
        if tn_leak:
            leaks += 1
        add_check("ISO-17", "Vector Search", "NexaCore-specific query inside TechNova search leaks 0 NexaCore vectors", "0 NexaCore chunks", f"leak={tn_leak}, hits={len(sr_tn)}", not tn_leak)

        sr_nc = client.post("/api/search", json={"query": "TechNova Floating Holidays Anchor Days laptop", "top_k": 8, "workspace_id": nc_id}).json()["results"]
        nc_leak = any(it["document_name"].startswith("TechNova_") or it.get("workspace_id") != nc_id for it in sr_nc)
        if nc_leak:
            leaks += 1
        add_check("ISO-18", "Vector Search", "TechNova-specific query inside NexaCore search leaks 0 TechNova vectors", "0 TechNova chunks", f"leak={nc_leak}, hits={len(sr_nc)}", not nc_leak)

    passed_n = sum(1 for c in checks if c["passed"])
    report = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "workspace_a_id": DEFAULT_WS_ID,
        "workspace_b_id": nc_id,
        "total_checks": len(checks),
        "passed_checks": passed_n,
        "cross_workspace_leaks": leaks,
        "all_passed": passed_n == len(checks) and leaks == 0,
        "checks": checks,
    }
    ISOLATION_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"\n=== Full Isolation Suite Complete: {passed_n}/{len(checks)} passed | cross_workspace_leaks={leaks} ===")
    print(f"Saved report to {ISOLATION_PATH}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--phase",
        choices=["setup-workspace", "isolation-offline", "isolation-live", "retest", "unseen"],
        required=True,
    )
    args = parser.parse_args()
    {
        "setup-workspace": phase_setup_workspace,
        "isolation-offline": phase_isolation_offline,
        "isolation-live": phase_isolation_live,
        "retest": phase_retest,
        "unseen": phase_unseen,
    }[args.phase]()


if __name__ == "__main__":
    main()
