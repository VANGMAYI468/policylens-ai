"""Document upload, listing, chunk inspection, and deletion endpoints."""

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, Request, UploadFile, status

from app.config import get_settings
from app.schemas import (
    DeleteDocumentResponse,
    DocumentChunksResponse,
    DocumentListResponse,
    DocumentUploadResponse,
)
from app.services.auth_service import require_admin, resolve_authorized_workspace
from app.services.document_store import (
    DocumentNotFoundError,
    DocumentStore,
    DuplicateDocumentError,
    InvalidDocumentIdError,
)
from app.services.pdf_processor import PDFExtractionError, PDFValidationError
from app.services.rate_limiter import enforce_rate_limit


router = APIRouter(prefix="/api/documents", tags=["Documents"])

_UPLOAD_CHUNK_BYTES = 1024 * 1024


async def _read_bounded_upload(file: UploadFile, max_bytes: int) -> bytes:
    """Read an UploadFile in bounded chunks so oversized uploads fail fast without exhausting RAM."""
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(_UPLOAD_CHUNK_BYTES)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            max_mb = max(1, max_bytes // (1024 * 1024))
            raise PDFValidationError(f"PDF exceeds maximum allowed size of {max_mb} MB.")
        chunks.append(chunk)
    return b"".join(chunks)


@router.get("", response_model=DocumentListResponse)
def list_documents(
    request: Request,
    workspace_id: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
) -> DocumentListResponse:
    """List indexed policy documents strictly within the authorized workspace."""
    ws = resolve_authorized_workspace(request, workspace_id, authorization)
    ws_id = ws["workspace_id"]
    store: DocumentStore = request.app.state.document_store
    documents = store.list_documents(workspace_id=ws_id)
    return DocumentListResponse(
        workspace_id=ws_id,
        documents=documents,
        total_documents=len(documents),
        total_chunks=sum(doc.chunk_count for doc in documents),
    )


@router.post(
    "/upload",
    response_model=DocumentUploadResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_admin)],
)
async def upload_document(
    request: Request,
    file: UploadFile = File(..., description="Company policy PDF file"),
    workspace_id_form: str | None = Form(default=None, alias="workspace_id"),
    workspace_id_query: str | None = Query(default=None, alias="workspace_id"),
    authorization: str | None = Header(default=None),
) -> DocumentUploadResponse:
    """Upload a PDF, extract text, chunk, embed, and store in ChromaDB scoped to workspace_id (admin auth required)."""
    settings = getattr(request.app.state, "settings", None) or get_settings()
    enforce_rate_limit(
        request,
        bucket="document management",
        limit=settings.RATE_LIMIT_ADMIN_PER_MIN,
        window_seconds=60,
    )

    requested_ws = workspace_id_form or workspace_id_query
    ws = resolve_authorized_workspace(request, requested_ws, authorization, require_write=True)
    ws_id = ws["workspace_id"]

    content_type = (file.content_type or "").lower()
    if content_type and content_type not in {"application/pdf", "application/x-pdf", "application/octet-stream"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid MIME content type. Only application/pdf files are allowed.",
        )

    store: DocumentStore = request.app.state.document_store
    rag_service = getattr(request.app.state, "rag_service", None)
    try:
        content = await _read_bounded_upload(file, settings.max_upload_size_bytes)
        resp = store.ingest_uploaded_pdf(
            filename=file.filename or "",
            content=content,
            workspace_id=ws_id,
        )
        if rag_service is not None and hasattr(rag_service, "invalidate_workspace_vocab"):
            rag_service.invalidate_workspace_vocab(ws_id)
        return resp
    except DuplicateDocumentError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except PDFValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except PDFExtractionError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc


@router.get("/{doc_id}/chunks", response_model=DocumentChunksResponse)
def get_document_chunks(
    doc_id: str,
    request: Request,
    workspace_id: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
) -> DocumentChunksResponse:
    """Inspect all extracted chunks and citation metadata for a document in the authorized workspace."""
    ws = resolve_authorized_workspace(request, workspace_id, authorization)
    ws_id = ws["workspace_id"]
    store: DocumentStore = request.app.state.document_store
    try:
        summary, chunks = store.get_document_chunks(doc_id, workspace_id=ws_id)
    except InvalidDocumentIdError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except DocumentNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    return DocumentChunksResponse(
        workspace_id=ws_id,
        doc_id=summary.doc_id,
        document_name=summary.document_name,
        total_chunks=len(chunks),
        chunks=chunks,
    )


@router.delete(
    "/{doc_id}",
    response_model=DeleteDocumentResponse,
    dependencies=[Depends(require_admin)],
)
def delete_document(
    doc_id: str,
    request: Request,
    workspace_id: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
) -> DeleteDocumentResponse:
    """Remove a document and its vectors strictly within the authorized workspace (admin auth required)."""
    settings = getattr(request.app.state, "settings", None) or get_settings()
    enforce_rate_limit(
        request,
        bucket="document management",
        limit=settings.RATE_LIMIT_ADMIN_PER_MIN,
        window_seconds=60,
    )
    ws = resolve_authorized_workspace(request, workspace_id, authorization, require_write=True)
    ws_id = ws["workspace_id"]
    store: DocumentStore = request.app.state.document_store
    rag_service = getattr(request.app.state, "rag_service", None)
    try:
        deleted = store.delete_document(doc_id, workspace_id=ws_id)
        if rag_service is not None and hasattr(rag_service, "invalidate_workspace_vocab"):
            rag_service.invalidate_workspace_vocab(ws_id)
    except InvalidDocumentIdError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except DocumentNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    return DeleteDocumentResponse(
        status="deleted",
        workspace_id=ws_id,
        doc_id=deleted.doc_id,
        document_name=deleted.document_name,
    )
