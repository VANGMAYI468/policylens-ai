"""Stage 4 automated tests for the 56-question dataset, Top-K/threshold study, mocked run, confirmation gate, and CSV/JSON export."""

from pathlib import Path
from fastapi.testclient import TestClient

from app.config import Settings, get_settings
from app.services.document_store import DocumentStore
from app.services.evaluation_service import EvaluationService, _check_faithfulness


def test_eval_dataset_integrity():
    settings = get_settings()
    store = DocumentStore(settings)
    service = EvaluationService(settings=settings, vector_store=store.vector_store)
    dataset = service.load_dataset()

    assert dataset.total_questions >= 50
    assert dataset.total_questions == 56
    assert dataset.answerable_count == 44
    assert dataset.negative_count == 12
    assert set(dataset.category_counts.keys()) == {
        "Direct",
        "Rephrased",
        "Cross-Document",
        "Ambiguous",
        "Misleading",
        "Out-of-Scope",
        "Prompt-Injection",
    }


def test_retrieval_and_threshold_analysis_tmp(tmp_path: Path):
    settings = get_settings()
    store = DocumentStore(settings)
    store.bootstrap_sample_policies()

    service = EvaluationService(settings=settings, vector_store=store.vector_store)
    service.runs_dir = tmp_path / "runs"
    service.runs_dir.mkdir(parents=True, exist_ok=True)
    service.latest_retrieval_path = service.runs_dir / "latest_retrieval_study.json"

    study = service.run_retrieval_and_threshold_analysis()
    assert study.dataset_size == 56
    assert [m.top_k for m in study.top_k_comparisons] == [3, 5, 8, 10]
    assert len(study.threshold_sweep) == 8
    assert len(study.borderline_cases) == 12
    # Increasing Top-K should never decrease retrieval recall
    hits = [m.exact_doc_page_hit_rate for m in study.top_k_comparisons]
    assert hits[0] <= hits[-1]


def test_api_live_requires_confirmation_and_mocked_export(tmp_path: Path, monkeypatch):
    temp_data = tmp_path / "data"
    temp_policies = temp_data / "policies"
    temp_policies.mkdir(parents=True, exist_ok=True)
    eval_src = Path(__file__).resolve().parent.parent / "data" / "evaluation" / "eval_dataset_56.json"
    (temp_data / "evaluation").mkdir(parents=True, exist_ok=True)
    (temp_data / "evaluation" / "eval_dataset_56.json").write_bytes(eval_src.read_bytes())
    for pdf in (Path(__file__).resolve().parent.parent / "data" / "policies").glob("*.pdf"):
        (temp_policies / pdf.name).write_bytes(pdf.read_bytes())

    test_settings = Settings(
        DATA_DIR=temp_data,
        CHROMA_PERSIST_DIR=tmp_path / "chroma_db",
        ADMIN_PASSCODE="stage5-eval-admin",
    )
    monkeypatch.setattr("app.main.get_settings", lambda: test_settings)

    from app.main import create_app

    isolated_app = create_app()
    with TestClient(isolated_app) as client:
        # 0. Unauthenticated evaluation mutations must return HTTP 401
        assert (
            client.post(
                "/api/evaluation/run",
                json={"mode": "mocked", "dataset_scope": "quick_14", "top_k": 8, "confirmed": False},
            ).status_code
            == 401
        )
        assert client.post("/api/evaluation/retrieval-analysis").status_code == 401

        login_resp = client.post("/api/auth/login", json={"passcode": "stage5-eval-admin"})
        assert login_resp.status_code == 200
        auth_headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

        # 1. Live mode without confirmation must fail with HTTP 400
        bad_res = client.post(
            "/api/evaluation/run",
            json={"mode": "live_gemini", "dataset_scope": "quick_14", "top_k": 8, "confirmed": False},
            headers=auth_headers,
        )
        assert bad_res.status_code == 400
        assert "confirmation" in bad_res.json()["detail"].lower()

        # 2. Mocked baseline runs cleanly at Top-8 and marks is_live_llm=False
        mock_res = client.post(
            "/api/evaluation/run",
            json={"mode": "mocked", "dataset_scope": "quick_14", "top_k": 8, "confirmed": False},
            headers=auth_headers,
        )
        assert mock_res.status_code == 200
        payload = mock_res.json()
        assert payload["mode"] == "mocked"
        assert payload["is_live_llm"] is False
        assert payload["top_k"] == 8
        assert payload["summary"]["total_questions"] == 14
        run_id = payload["run_id"]

        # 3. Path-traversal protection on run IDs
        bad_run_res = client.get("/api/evaluation/runs/invalid$id")
        assert bad_run_res.status_code == 400

        # 4. CSV & JSON export routes succeed
        csv_res = client.get(f"/api/evaluation/runs/{run_id}/export?format=csv")
        assert csv_res.status_code == 200
        assert "text/csv" in csv_res.headers["content-type"]
        assert "question_id" in csv_res.text

        json_res = client.get(f"/api/evaluation/runs/{run_id}/export?format=json")
        assert json_res.status_code == 200
        assert json_res.json()["run_id"] == run_id


def test_faithfulness_exempts_misleading_premise_numbers():
    passed, reason = _check_faithfulness(
        answer="TechNova does not reimburse $500 per month; the allowance is $75 per month for high-speed home internet.",
        grounded=True,
        supporting_texts=["TechNova reimburses up to $75 per month for high-speed home internet."],
        retrieved_texts=["TechNova reimburses up to $75 per month for high-speed home internet."],
        question="Why does TechNova reimburse $500 per month for home internet?",
        category="Misleading",
    )
    assert passed is True
    assert reason is None

    # Non-misleading categories must still catch unsupported numbers
    failed, fail_reason = _check_faithfulness(
        answer="TechNova reimburses $500 per month.",
        grounded=True,
        supporting_texts=["TechNova reimburses up to $75 per month for high-speed home internet."],
        retrieved_texts=["TechNova reimburses up to $75 per month for high-speed home internet."],
        question="How much does TechNova reimburse for home internet?",
        category="Direct",
    )
    assert failed is False
    assert fail_reason is not None and "500" in fail_reason

