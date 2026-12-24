"""RAG question-answering endpoint powered by ChromaDB and Gemini."""

from fastapi import APIRouter, Header, HTTPException, Request, status

from app.config import get_settings
from app.schemas import ChatRequest, ChatResponse
from app.services.auth_service import resolve_authorized_workspace
from app.services.document_store import DocumentStore, InvalidDocumentIdError
from app.services.rag_service import (
    LLMAuthenticationError,
    LLMRateLimitError,
    LLMTimeoutError,
    LLMUpstreamError,
    MissingAPIKeyError,
    RAGService,
)
from app.services.rate_limiter import enforce_rate_limit


router = APIRouter(prefix="/api", tags=["Chat"])


@router.post("/chat", response_model=ChatResponse)
def chat_with_policies(
    payload: ChatRequest,
    request: Request,
    authorization: str | None = Header(default=None),
) -> ChatResponse:
    """
    Answer an employee policy question using workspace-isolated top-K ChromaDB retrieval
    and Gemini, returning verified source citations or a safe fallback response.
    """
    settings = getattr(request.app.state, "settings", None) or get_settings()
    enforce_rate_limit(
        request,
        bucket="chat queries",
        limit=settings.RATE_LIMIT_CHAT_PER_MIN,
        window_seconds=60,
    )

    ws = resolve_authorized_workspace(request, payload.workspace_id, authorization)
    ws_id = ws["workspace_id"]
    ws_name = ws.get("name", "the company")

    store: DocumentStore = request.app.state.document_store
    rag_service: RAGService = request.app.state.rag_service

    if payload.doc_id is not None:
        try:
            belongs = store.document_belongs_to_workspace(payload.doc_id, ws_id)
        except InvalidDocumentIdError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid document ID format: {payload.doc_id}",
            ) from exc
        if not belongs:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Document '{payload.doc_id}' not found.",
            )

    try:
        return rag_service.answer_question(
            question=payload.question,
            top_k=payload.top_k,
            doc_id=payload.doc_id,
            workspace_id=ws_id,
            company_name=ws_name,
        )
    except MissingAPIKeyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except LLMAuthenticationError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc
    except LLMRateLimitError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        ) from exc
    except LLMTimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=str(exc),
        ) from exc
    except LLMUpstreamError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc
