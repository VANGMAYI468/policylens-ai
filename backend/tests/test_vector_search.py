"""Tests for Stage 2A: Sentence Transformers embeddings, ChromaDB persistence, sync, and semantic search."""

from pathlib import Path
from fastapi.testclient import TestClient
import pytest

from app.config import Settings
from app.main import create_app
from app.services.vector_store import VectorStoreService


POLICIES_DIR = Path(__file__).resolve().parent.parent / "data" / "policies"

# 12 diverse employee policy questions mapped to expected document & page number
POLICY_RETRIEVAL_CASES = [
    (
        "How many days of earned annual leave do employees get per year?",
        "TechNova_Leave_Policy.pdf",
        1,
    ),
    (
        "How many weeks of paid parental leave does TechNova provide to primary caregivers?",
        "TechNova_Leave_Policy.pdf",
        2,
    ),
    (
        "When do I need a doctor's medical certificate for sick leave?",
        "TechNova_Leave_Policy.pdf",
        2,
    ),
    (
        "What happens if a company holiday falls on a Saturday or Sunday?",
        "TechNova_Holiday_Policy.pdf",
        1,
    ),
    (
        "How many floating holidays do full-time employees receive each year?",
        "TechNova_Holiday_Policy.pdf",
        2,
    ),
    (
        "Which days of the week are mandatory in-office anchor days under the hybrid 3-2 schedule?",
        "TechNova_Work_From_Home_Policy.pdf",
        1,
    ),
    (
        "How much is the monthly internet reimbursement and home office ergonomics stipend?",
        "TechNova_Work_From_Home_Policy.pdf",
        2,
    ),
    (
        "How many days do new hires have to complete mandatory compliance training?",
        "TechNova_Onboarding_Policy.pdf",
        2,
    ),
    (
        "How quickly must I report a lost or stolen company laptop or YubiKey?",
        "TechNova_IT_Equipment_Policy.pdf",
        2,
    ),
    (
        "What is the morning grace period for late arrivals and what happens after 3 late arrivals?",
        "TechNova_Attendance_Policy.pdf",
        1,
    ),
    (
        "What is the overtime pay rate for non-exempt hourly employees?",
        "TechNova_Attendance_Policy.pdf",
        2,
    ),
    (
        "How must remote employees return their laptop and equipment upon resignation?",
        "TechNova_IT_Equipment_Policy.pdf",
        2,
    ),
]


def _make_isolated_app(base_dir: Path, monkeypatch):
    temp_data = base_dir / "data"
    temp_policies = temp_data / "policies"
    temp_policies.mkdir(parents=True, exist_ok=True)
    for pdf in POLICIES_DIR.glob("*.pdf"):
        (temp_policies / pdf.name).write_bytes(pdf.read_bytes())

    test_settings = Settings(
        DATA_DIR=temp_data,
        CHROMA_PERSIST_DIR=base_dir / "chroma_db",
        ADMIN_PASSCODE="stage5-vector-admin",
    )
    monkeypatch.setattr("app.main.get_settings", lambda: test_settings)
    return create_app(), test_settings


@pytest.fixture(scope="module")
def shared_search_client(tmp_path_factory):
    """Module-scoped FastAPI client with all 29 TechNova chunks indexed once."""
    base_dir = tmp_path_factory.mktemp("vector_search_suite")
    mp = pytest.MonkeyPatch()
    app, _ = _make_isolated_app(base_dir, mp)
    with TestClient(app) as client:
        yield client
    mp.undo()


def test_embeddings_persisted_and_no_duplicate_indexing(tmp_path: Path, monkeypatch):
    """All 29 chunks are embedded into ChromaDB once and survive app restarts without duplicates."""
    app1, test_settings = _make_isolated_app(tmp_path, monkeypatch)
    with TestClient(app1) as client1:
        health = client1.get("/api/health").json()
        assert health["document_count"] == 6
        assert health["chunk_count"] == 29
        assert health["vector_count"] == 29
        assert health["embedding_model"] == "sentence-transformers/all-MiniLM-L6-v2"

    # Restart app pointing to the exact same persistent ChromaDB directory
    app2 = create_app()
    with TestClient(app2) as client2:
        health2 = client2.get("/api/health").json()
        assert health2["document_count"] == 6
        assert health2["chunk_count"] == 29
        assert health2["vector_count"] == 29, "Restart must not duplicate vectors in ChromaDB"

    # Direct PersistentClient check
    vs = VectorStoreService(
        persist_dir=test_settings.CHROMA_PERSIST_DIR,
        collection_name=test_settings.CHROMA_COLLECTION_NAME,
        embedding_model_name=test_settings.EMBEDDING_MODEL,
    )
    assert vs.count(workspace_id="ws-technova-default") == 29
    sample_vec = vs.embed_texts(["test"])[0]
    assert len(sample_vec) == 384


def test_upload_duplicate_rejection_and_delete_synchronization(tmp_path: Path, monkeypatch):
    """Uploads and deletions must stay synchronized with ChromaDB, and duplicate filenames are rejected."""
    app, _ = _make_isolated_app(tmp_path, monkeypatch)
    sample_bytes = (POLICIES_DIR / "TechNova_Leave_Policy.pdf").read_bytes()

    with TestClient(app) as client:
        login_resp = client.post("/api/auth/login", json={"passcode": "stage5-vector-admin"})
        assert login_resp.status_code == 200
        auth_headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

        # Duplicate filename should be rejected with 409 Conflict
        dup_resp = client.post(
            "/api/documents/upload",
            files={"file": ("TechNova_Leave_Policy.pdf", sample_bytes, "application/pdf")},
            headers=auth_headers,
        )
        assert dup_resp.status_code == 409
        assert client.get("/api/health").json()["vector_count"] == 29

        # Upload under a new policy filename -> vector count increases
        up_resp = client.post(
            "/api/documents/upload",
            files={"file": ("TechNova_Leave_Policy_Copy.pdf", sample_bytes, "application/pdf")},
            headers=auth_headers,
        )
        assert up_resp.status_code == 201
        new_doc_id = up_resp.json()["document"]["doc_id"]
        assert client.get("/api/health").json()["vector_count"] == 35

        # Filtered search on new doc returns only that doc's chunks
        filtered_search = client.post(
            "/api/search",
            json={"query": "parental leave", "top_k": 3, "doc_id": new_doc_id},
        )
        assert filtered_search.status_code == 200
        assert all(r["doc_id"] == new_doc_id for r in filtered_search.json()["results"])

        # Delete uploaded doc -> vector count returns to 29 and filtered search returns 0
        del_resp = client.delete(f"/api/documents/{new_doc_id}", headers=auth_headers)
        assert del_resp.status_code == 200
        assert client.get("/api/health").json()["vector_count"] == 29

        after_del_search = client.post(
            "/api/search",
            json={"query": "parental leave", "top_k": 3, "doc_id": new_doc_id},
        )
        # Stage 6A.4 enforces workspace-scoped doc_id ownership (deleted/unknown/cross-workspace -> 404)
        assert after_del_search.status_code == 404


@pytest.mark.parametrize(
    "question,expected_doc,expected_page",
    POLICY_RETRIEVAL_CASES,
)
def test_semantic_search_retrieves_correct_document_and_page(
    shared_search_client: TestClient,
    question: str,
    expected_doc: str,
    expected_page: int,
):
    """Every policy question should retrieve the expected document and page within Top-3 results."""
    resp = shared_search_client.post(
        "/api/search",
        json={"query": question, "top_k": 3},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_results"] == 3

    retrieved_pairs = [(r["document_name"], r["page_number"]) for r in data["results"]]
    assert (expected_doc, expected_page) in retrieved_pairs, (
        f"Expected ({expected_doc}, p.{expected_page}) in Top-3 for '{question}', got {retrieved_pairs}"
    )
    assert data["results"][0]["similarity_score"] > 0.30
