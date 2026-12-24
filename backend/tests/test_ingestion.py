"""Tests for Stage 1: TechNova PDF generation, PyPDF extraction, LangChain chunking, and FastAPI routes."""

from pathlib import Path
from fastapi.testclient import TestClient
import pytest

from app.config import Settings
from app.main import create_app
from app.services.pdf_processor import (
    PDFExtractionError,
    PDFValidationError,
    process_pdf,
    sanitize_pdf_filename,
    validate_pdf_bytes,
)


POLICIES_DIR = Path(__file__).resolve().parent.parent / "data" / "policies"

EXPECTED_POLICIES = [
    "TechNova_Attendance_Policy.pdf",
    "TechNova_Holiday_Policy.pdf",
    "TechNova_IT_Equipment_Policy.pdf",
    "TechNova_Leave_Policy.pdf",
    "TechNova_Onboarding_Policy.pdf",
    "TechNova_Work_From_Home_Policy.pdf",
]


def test_six_technova_policy_pdfs_exist():
    """All six TechNova Solutions policy PDFs should exist in backend/data/policies/."""
    existing = sorted(p.name for p in POLICIES_DIR.glob("*.pdf"))
    assert existing == EXPECTED_POLICIES


@pytest.mark.parametrize("filename", EXPECTED_POLICIES)
def test_pypdf_extraction_and_langchain_chunking_preserves_metadata(filename: str):
    """Every policy PDF should extract >= 2 pages and preserve document_name, page_number, and unique chunk_ids."""
    pdf_path = POLICIES_DIR / filename
    doc_id = "11111111-1111-4111-8111-111111111111"

    result = process_pdf(
        pdf_path=pdf_path,
        doc_id=doc_id,
        document_name=filename,
        chunk_size=900,
        chunk_overlap=150,
    )

    assert result.page_count >= 2
    assert len(result.chunks) >= 3

    chunk_ids = [c.chunk_id for c in result.chunks]
    assert len(chunk_ids) == len(set(chunk_ids)), "Chunk IDs must be unique"

    pages_seen = {c.page_number for c in result.chunks}
    assert pages_seen == set(range(1, result.page_count + 1))

    for idx, chunk in enumerate(result.chunks):
        assert chunk.doc_id == doc_id
        assert chunk.document_name == filename
        assert 1 <= chunk.page_number <= result.page_count
        assert chunk.global_chunk_index == idx
        assert chunk.char_count == len(chunk.text)
        assert chunk.char_count <= 900
        assert len(chunk.text.strip()) > 0


def test_filename_and_bytes_validation():
    """Unsafe filenames and invalid PDF bytes should raise PDFValidationError."""
    assert sanitize_pdf_filename("../../evil/My Policy.pdf") == "My_Policy.pdf"

    with pytest.raises(PDFValidationError):
        sanitize_pdf_filename("notes.txt")

    with pytest.raises(PDFValidationError):
        validate_pdf_bytes(b"not a pdf", max_size_bytes=1024 * 1024)

    with pytest.raises(PDFValidationError):
        validate_pdf_bytes(b"%PDF-1.4 sample\n%%EOF", max_size_bytes=5)


def test_fastapi_endpoints_end_to_end(tmp_path: Path, monkeypatch):
    """Verify /api/health, /api/documents, chunk inspection, admin-gated upload, and delete endpoints."""
    # Isolate processed/uploads directories in tmp_path while reusing the 6 sample PDFs
    temp_data = tmp_path / "data"
    temp_policies = temp_data / "policies"
    temp_policies.mkdir(parents=True, exist_ok=True)
    for pdf_name in EXPECTED_POLICIES:
        (temp_policies / pdf_name).write_bytes((POLICIES_DIR / pdf_name).read_bytes())

    test_settings = Settings(
        DATA_DIR=temp_data,
        CHROMA_PERSIST_DIR=tmp_path / "chroma_db",
        ADMIN_PASSCODE="stage5-test-admin",
    )
    monkeypatch.setattr("app.main.get_settings", lambda: test_settings)

    app = create_app()
    with TestClient(app) as client:
        # 1. Health endpoint
        health_resp = client.get("/api/health")
        assert health_resp.status_code == 200
        health_data = health_resp.json()
        assert health_data["status"] == "ok"
        assert health_data["document_count"] == 6
        assert health_data["chunk_count"] >= 18
        assert health_data["default_top_k"] == 8
        assert health_data["admin_auth_configured"] is True

        # 2. List documents endpoint
        list_resp = client.get("/api/documents")
        assert list_resp.status_code == 200
        list_data = list_resp.json()
        assert list_data["total_documents"] == 6
        names = [d["document_name"] for d in list_data["documents"]]
        assert names == EXPECTED_POLICIES

        # 3. Inspect chunks for Leave Policy
        leave_doc = next(d for d in list_data["documents"] if d["document_name"] == "TechNova_Leave_Policy.pdf")
        chunks_resp = client.get(f"/api/documents/{leave_doc['doc_id']}/chunks")
        assert chunks_resp.status_code == 200
        chunks_data = chunks_resp.json()
        assert chunks_data["total_chunks"] == leave_doc["chunk_count"]
        assert any("Parental Leave" in c["text"] for c in chunks_data["chunks"])
        assert all(c["document_name"] == "TechNova_Leave_Policy.pdf" for c in chunks_data["chunks"])

        # 3b. Unauthenticated upload/delete must be rejected with HTTP 401
        sample_pdf_bytes = (POLICIES_DIR / "TechNova_Attendance_Policy.pdf").read_bytes()
        unauth_upload = client.post(
            "/api/documents/upload",
            files={"file": ("Custom_Test_Policy.pdf", sample_pdf_bytes, "application/pdf")},
        )
        assert unauth_upload.status_code == 401

        login_resp = client.post("/api/auth/login", json={"passcode": "stage5-test-admin"})
        assert login_resp.status_code == 200
        auth_headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

        # 4. Upload a new PDF via multipart form-data with admin Bearer auth
        upload_resp = client.post(
            "/api/documents/upload",
            files={"file": ("Custom_Test_Policy.pdf", sample_pdf_bytes, "application/pdf")},
            headers=auth_headers,
        )
        assert upload_resp.status_code == 201
        upload_data = upload_resp.json()
        uploaded_id = upload_data["document"]["doc_id"]
        assert upload_data["document"]["document_name"] == "Custom_Test_Policy.pdf"
        assert len(upload_data["sample_chunks"]) >= 1

        # 5. Reject invalid non-PDF upload
        bad_upload = client.post(
            "/api/documents/upload",
            files={"file": ("hack.txt", b"plain text", "text/plain")},
            headers=auth_headers,
        )
        assert bad_upload.status_code == 400

        # 6. Reject malformed doc_id
        bad_id_resp = client.get("/api/documents/../../etc/passwd/chunks")
        assert bad_id_resp.status_code in (400, 404)

        # 7. Delete uploaded document (unauthenticated blocked -> authenticated succeeds)
        assert client.delete(f"/api/documents/{uploaded_id}").status_code == 401
        del_resp = client.delete(f"/api/documents/{uploaded_id}", headers=auth_headers)
        assert del_resp.status_code == 200
        assert del_resp.json()["status"] == "deleted"

        # Confirm back to 6 documents
        after_del = client.get("/api/documents").json()
        assert after_del["total_documents"] == 6


def test_corrupt_pdf_raises_extraction_error(tmp_path: Path):
    """A corrupt PDF file should raise PDFExtractionError cleanly."""
    bad_pdf = tmp_path / "corrupt.pdf"
    bad_pdf.write_bytes(b"%PDF-1.4\ncorrupted-binary-garbage")
    with pytest.raises(PDFExtractionError):
        process_pdf(bad_pdf, doc_id="22222222-2222-4222-8222-222222222222", document_name="corrupt.pdf")
