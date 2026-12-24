"""Health check endpoint."""

from fastapi import APIRouter, Header, Query, Request

from app.config import get_settings
from app.schemas import HealthResponse
from app.services.auth_service import AdminAuthService, resolve_authorized_workspace
from app.services.document_store import DocumentStore
from app.services.workspace_store import WorkspaceStore


router = APIRouter(prefix="/api", tags=["Health"])


@router.get("/health", response_model=HealthResponse)
def health_check(
    request: Request,
    workspace_id: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
) -> HealthResponse:
    """Return backend service status, active workspace vector counts, and Gemini readiness."""
    settings = getattr(request.app.state, "settings", None) or get_settings()
    store: DocumentStore = request.app.state.document_store
    auth_service: AdminAuthService = request.app.state.auth_service
    ws_store: WorkspaceStore = request.app.state.workspace_store

    ws = resolve_authorized_workspace(request, workspace_id, authorization)
    ws_id = ws["workspace_id"]
    doc_count, chunk_count = store.get_total_counts(workspace_id=ws_id)
    vector_count = store.get_vector_count(workspace_id=ws_id)

    is_admin = auth_service.verify_bearer_token(authorization)
    visible_workspaces = ws_store.list_workspaces(include_private=is_admin)
    visible_ws_ids = {w["workspace_id"] for w in visible_workspaces}
    # Only include counts from workspaces the caller is authorized to see
    total_docs = 0
    total_vecs = 0
    for vid in visible_ws_ids:
        d_c, _ = store.get_total_counts(workspace_id=vid)
        total_docs += d_c
        total_vecs += store.get_vector_count(workspace_id=vid)

    return HealthResponse(
        status="ok",
        app_name=settings.APP_NAME,
        version=settings.APP_VERSION,
        stage="Stage 6A.4 - Multi-Company Workspaces, Isolation & Generalization",
        document_count=doc_count,
        chunk_count=chunk_count,
        vector_count=vector_count,
        embedding_model=settings.EMBEDDING_MODEL,
        gemini_configured=settings.has_valid_gemini_key,
        gemini_model=settings.GEMINI_MODEL,
        default_top_k=settings.DEFAULT_TOP_K,
        relevance_threshold=settings.RELEVANCE_THRESHOLD,
        admin_auth_configured=not auth_service.is_setup_required(),
        active_workspace_id=ws_id,
        workspace_count=len(visible_workspaces),
        total_document_count=total_docs,
        total_vector_count=total_vecs,
    )
