"""Company workspace CRUD endpoints with server-side auth & isolation."""

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status

from app.config import get_settings
from app.schemas import (
    WorkspaceCreateRequest,
    WorkspaceDeleteResponse,
    WorkspaceListResponse,
    WorkspaceSummary,
    WorkspaceUpdateRequest,
)
from app.services.auth_service import AdminAuthService, require_admin
from app.services.document_store import DocumentStore
from app.services.rate_limiter import enforce_rate_limit
from app.services.workspace_store import (
    DEFAULT_WORKSPACE_ID,
    DuplicateWorkspaceError,
    InvalidWorkspaceIdError,
    WorkspaceNotFoundError,
    WorkspaceProtectedError,
    WorkspaceStore,
)


router = APIRouter(prefix="/api/workspaces", tags=["Workspaces"])


def _to_summary(ws: dict, store: DocumentStore) -> WorkspaceSummary:
    ws_id = ws["workspace_id"]
    doc_count, chunk_count = store.get_total_counts(workspace_id=ws_id)
    vector_count = store.get_vector_count(workspace_id=ws_id)
    return WorkspaceSummary(
        workspace_id=ws_id,
        name=ws["name"],
        description=ws.get("description", ""),
        visibility=ws.get("visibility", "private"),
        is_default=bool(ws.get("is_default", False)),
        document_count=doc_count,
        chunk_count=chunk_count,
        vector_count=vector_count,
        created_at=ws["created_at"],
        updated_at=ws["updated_at"],
    )


@router.get("", response_model=WorkspaceListResponse)
def list_workspaces(
    request: Request,
    authorization: str | None = Header(default=None),
) -> WorkspaceListResponse:
    """List workspaces visible to the caller (unauthenticated sees public_demo only)."""
    ws_store: WorkspaceStore = request.app.state.workspace_store
    auth_service: AdminAuthService = request.app.state.auth_service
    store: DocumentStore = request.app.state.document_store
    is_admin = auth_service.verify_bearer_token(authorization)
    raw = ws_store.list_workspaces(include_private=is_admin)
    # Also include any private workspace explicitly granted to a member token
    if not is_admin:
        payload = auth_service.verify_token_payload(authorization)
        if payload:
            allowed = set(payload.get("workspace_ids") or [])
            seen = {w["workspace_id"] for w in raw}
            for w in ws_store.list_workspaces(include_private=True):
                if w["workspace_id"] not in seen and ("*" in allowed or w["workspace_id"] in allowed):
                    raw.append(w)

    summaries = [_to_summary(w, store) for w in raw]
    return WorkspaceListResponse(
        default_workspace_id=DEFAULT_WORKSPACE_ID,
        total_workspaces=len(summaries),
        workspaces=summaries,
    )


@router.post(
    "",
    response_model=WorkspaceSummary,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_admin)],
)
def create_workspace(
    payload: WorkspaceCreateRequest,
    request: Request,
) -> WorkspaceSummary:
    """Create a new isolated company workspace (admin auth required)."""
    settings = getattr(request.app.state, "settings", None) or get_settings()
    enforce_rate_limit(
        request,
        bucket="workspace management",
        limit=settings.RATE_LIMIT_ADMIN_PER_MIN,
        window_seconds=60,
    )
    ws_store: WorkspaceStore = request.app.state.workspace_store
    store: DocumentStore = request.app.state.document_store
    try:
        ws = ws_store.create_workspace(
            name=payload.name,
            description=payload.description,
            visibility=payload.visibility,
        )
    except DuplicateWorkspaceError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return _to_summary(ws, store)


@router.patch(
    "/{workspace_id}",
    response_model=WorkspaceSummary,
    dependencies=[Depends(require_admin)],
)
def update_workspace(
    workspace_id: str,
    payload: WorkspaceUpdateRequest,
    request: Request,
) -> WorkspaceSummary:
    """Update a workspace's name, description, or visibility (admin auth required)."""
    settings = getattr(request.app.state, "settings", None) or get_settings()
    enforce_rate_limit(
        request,
        bucket="workspace management",
        limit=settings.RATE_LIMIT_ADMIN_PER_MIN,
        window_seconds=60,
    )
    ws_store: WorkspaceStore = request.app.state.workspace_store
    store: DocumentStore = request.app.state.document_store
    try:
        ws = ws_store.update_workspace(
            workspace_id,
            name=payload.name,
            description=payload.description,
            visibility=payload.visibility,
        )
    except InvalidWorkspaceIdError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except WorkspaceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except DuplicateWorkspaceError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return _to_summary(ws, store)


@router.delete(
    "/{workspace_id}",
    response_model=WorkspaceDeleteResponse,
    dependencies=[Depends(require_admin)],
)
def delete_workspace(
    workspace_id: str,
    request: Request,
) -> WorkspaceDeleteResponse:
    """Atomically delete a non-default workspace and all of its documents and vectors (admin auth required)."""
    settings = getattr(request.app.state, "settings", None) or get_settings()
    enforce_rate_limit(
        request,
        bucket="workspace management",
        limit=settings.RATE_LIMIT_ADMIN_PER_MIN,
        window_seconds=60,
    )
    ws_store: WorkspaceStore = request.app.state.workspace_store
    store: DocumentStore = request.app.state.document_store
    rag_service = request.app.state.rag_service
    try:
        removed = ws_store.delete_workspace(workspace_id)
    except InvalidWorkspaceIdError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except WorkspaceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except WorkspaceProtectedError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc

    deleted_docs, deleted_vectors = store.delete_workspace_data(removed["workspace_id"])
    store.mark_demo_workspace_deleted(removed["workspace_id"])
    if hasattr(rag_service, "invalidate_workspace_vocab"):
        rag_service.invalidate_workspace_vocab(removed["workspace_id"])

    return WorkspaceDeleteResponse(
        status="deleted",
        workspace_id=removed["workspace_id"],
        name=removed["name"],
        deleted_documents=deleted_docs,
        deleted_vectors=deleted_vectors,
    )
