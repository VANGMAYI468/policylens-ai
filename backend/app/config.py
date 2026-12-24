"""Application configuration loaded from environment variables."""

from functools import lru_cache
import os
from pathlib import Path
import secrets
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parent.parent


def _ephemeral_session_secret() -> str:
    return secrets.token_hex(32)


class Settings(BaseSettings):
    """Centralized configuration for the PolicyLens AI backend."""

    APP_NAME: str = "PolicyLens AI API"
    APP_VERSION: str = "0.5.0"
    ENVIRONMENT: str = "development"

    ALLOWED_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173"

    # Stage 1 & 5: PDF Ingestion, Chunking & Upload Safety
    MAX_UPLOAD_SIZE_MB: int = 20
    MAX_PDF_PAGES: int = 150
    CHUNK_SIZE: int = 900
    CHUNK_OVERLAP: int = 150

    # Stage 2A & 5: Embeddings & Vector Database (Top-8 provisional default)
    EMBEDDING_MODEL: str = "sentence-transformers/all-MiniLM-L6-v2"
    CHROMA_COLLECTION_NAME: str = "technova_policies"
    DEFAULT_TOP_K: int = 8

    # Stage 2B & 5: Gemini RAG & Anti-Hallucination Guardrails (retain 0.42 threshold)
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    GEMINI_TIMEOUT_SECONDS: float = 20.0
    GEMINI_MAX_RETRIES: int = 2
    RELEVANCE_THRESHOLD: float = 0.42
    CHUNK_MIN_SIMILARITY: float = 0.24

    # Stage 5: Admin Authentication & Rate Limiting
    ADMIN_PASSCODE: str = ""
    SESSION_SECRET: str = ""
    ADMIN_TOKEN_TTL_SECONDS: int = 43200
    RATE_LIMIT_CHAT_PER_MIN: int = 30
    RATE_LIMIT_ADMIN_PER_MIN: int = 15
    RATE_LIMIT_AUTH_PER_5MIN: int = 10

    DATA_DIR: Path = BACKEND_ROOT / "data"
    CHROMA_PERSIST_DIR: Path = BACKEND_ROOT / "chroma_db"

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def policies_dir(self) -> Path:
        return self.DATA_DIR / "policies"

    @property
    def nexacore_fixtures_dir(self) -> Path:
        return self.DATA_DIR / "test_fixtures" / "nexacore"

    @property
    def uploads_dir(self) -> Path:
        return self.DATA_DIR / "uploads"

    @property
    def processed_dir(self) -> Path:
        return self.DATA_DIR / "processed"

    @property
    def auth_state_path(self) -> Path:
        return self.DATA_DIR / ".auth_admin.json"

    @property
    def workspaces_path(self) -> Path:
        return self.DATA_DIR / "workspaces.json"

    @property
    def max_upload_size_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @property
    def allowed_origins_list(self) -> list[str]:
        origins = [origin.strip() for origin in self.ALLOWED_ORIGINS.split(",") if origin.strip() and origin.strip() != "*"]
        app_url = os.getenv("APP_URL", "").strip().rstrip("/")
        if app_url and app_url not in origins and (app_url.startswith("https://") or app_url.startswith("http://localhost")):
            origins.append(app_url)
        return origins

    @property
    def has_valid_gemini_key(self) -> bool:
        key = self.GEMINI_API_KEY.strip()
        return bool(key) and key not in {"YOUR_GEMINI_API_KEY", "MY_GEMINI_API_KEY"}

    @property
    def has_env_admin_passcode(self) -> bool:
        return bool(self.ADMIN_PASSCODE.strip())

    @property
    def has_env_session_secret(self) -> bool:
        return self.SESSION_SECRET.strip() not in {"", _PROCESS_EPHEMERAL_SECRET}

    def production_config_warnings(self) -> list[str]:
        """Return non-sensitive startup warnings when ENVIRONMENT=production lacks persistent secrets."""
        if self.ENVIRONMENT.strip().lower() != "production":
            return []
        warnings: list[str] = []
        if not self.has_env_admin_passcode:
            warnings.append(
                "ENVIRONMENT=production without ADMIN_PASSCODE set; configure ADMIN_PASSCODE before exposing the server."
            )
        if not self.has_env_session_secret:
            warnings.append(
                "ENVIRONMENT=production without SESSION_SECRET set; an ephemeral in-memory secret is active and tokens will invalidate on restart."
            )
        return warnings


_PROCESS_EPHEMERAL_SECRET = _ephemeral_session_secret()


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance with an in-memory session secret fallback."""
    settings = Settings()
    if not settings.SESSION_SECRET.strip():
        object.__setattr__(settings, "SESSION_SECRET", _PROCESS_EPHEMERAL_SECRET)
    return settings
