"""FastAPI entrypoint for PolicyLens AI (Stage 5)."""

from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.auth import router as auth_router
from app.api.chat import router as chat_router
from app.api.documents import router as documents_router
from app.api.evaluation import router as evaluation_router
from app.api.health import router as health_router
from app.api.search import router as search_router
from app.api.workspaces import router as workspaces_router
from app.config import get_settings
from app.services.auth_service import AdminAuthService
from app.services.document_store import DocumentStore
from app.services.evaluation_service import EvaluationService
from app.services.rag_service import RAGService
from app.services.rate_limiter import SlidingWindowRateLimiter
from app.services.robustness_service import RobustnessService
from app.services.workspace_store import WorkspaceStore


logger = logging.getLogger("policylens")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize auth, workspaces, rate limiting, document store, ChromaDB vector store, and Gemini RAG service."""
    settings = get_settings()
    for warning in settings.production_config_warnings():
        logger.warning("%s", warning)
    app.state.settings = settings
    app.state.auth_service = AdminAuthService(settings)
    ws_store = WorkspaceStore(settings)
    app.state.workspace_store = ws_store
    app.state.rate_limiter = SlidingWindowRateLimiter()
    store = DocumentStore(settings)
    store.bootstrap_sample_policies(workspace_store=ws_store)
    app.state.document_store = store
    rag = RAGService(settings=settings, vector_store=store.vector_store)
    app.state.rag_service = rag
    app.state.evaluation_service = EvaluationService(
        settings=settings,
        vector_store=store.vector_store,
        rag_service=rag,
    )
    app.state.robustness_service = RobustnessService(
        settings=settings,
        vector_store=store.vector_store,
        rag_service=rag,
    )
    yield


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()

    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description="Stage 6A.4 Multi-Workspace Hardened Backend for PolicyLens AI — Guarded RAG Query Engine powered by ChromaDB & Gemini.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception):
        logger.exception("Unhandled backend exception: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "An internal server error occurred. Please try again."},
        )

    app.include_router(health_router)
    app.include_router(auth_router)
    app.include_router(workspaces_router)
    app.include_router(documents_router)
    app.include_router(search_router)
    app.include_router(chat_router)
    app.include_router(evaluation_router)

    @app.get("/", tags=["Root"])
    def root() -> dict[str, str]:
        return {
            "service": settings.APP_NAME,
            "docs": "/docs",
            "health": "/api/health",
            "auth": "/api/auth/status",
            "workspaces": "/api/workspaces",
            "search": "/api/search",
            "chat": "/api/chat",
            "evaluation": "/api/evaluation/overview",
        }

    return app


app = create_app()
