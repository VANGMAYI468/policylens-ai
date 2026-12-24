"""Semantic search endpoint powered by Sentence Transformers and ChromaDB."""

from fastapi import APIRouter, Header, HTTPException, Request, status

from app.config import get_settings
from app.schemas import SearchRequest, SearchResponse
from app.services.auth_service import resolve_authorized_workspace
from app.services.document_store import DocumentStore, InvalidDocumentIdError
from app.services.rate_limiter import enforce_rate_limit


router = APIRouter(prefix="/api", tags=["Search"])


@router.post("/search", response_model=SearchResponse)
def semantic_search(
    payload: SearchRequest,
    request: Request,
    authorization: str | None = Header(default=None),
) -> SearchResponse:
    """Retrieve the top-K most semantically relevant policy chunks strictly inside the authorized workspace."""
    settings = getattr(request.app.state, "settings", None) or get_settings()
    enforce_rate_limit(
        request,
        bucket="semantic search",
        limit=settings.RATE_LIMIT_CHAT_PER_MIN,
        window_seconds=60,
    )
    ws = resolve_authorized_workspace(request, payload.workspace_id, authorization)
    ws_id = ws["workspace_id"]
    store: DocumentStore = request.app.state.document_store

    if payload.doc_id is not None:
        try:
            belongs = store.document_belongs_to_workspace(payload.doc_id, ws_id)
        except InvalidDocumentIdError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid document ID format: {payload.doc_id}",
            ) from exc
        if not belongs:
            # Never disclose whether doc_id exists in another workspace
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Document '{payload.doc_id}' not found.",
            )

    results = store.vector_store.search(
        query=payload.query,
        top_k=payload.top_k,
        doc_id=payload.doc_id,
        workspace_id=ws_id,
    )

    return SearchResponse(
        workspace_id=ws_id,
        query=payload.query.strip(),
        total_results=len(results),
        embedding_model=settings.EMBEDDING_MODEL,
        results=results,
    )
