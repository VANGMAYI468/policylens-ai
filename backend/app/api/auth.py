"""Admin authentication status, first-run setup, and login endpoints."""

from fastapi import APIRouter, Header, HTTPException, Request, Response, status

from app.config import get_settings
from app.schemas import AuthPasscodeRequest, AuthStatusResponse, AuthTokenResponse
from app.services.auth_service import (
    AdminAuthService,
    AuthInvalidCredentialsError,
    AuthNotConfiguredError,
    AuthSetupLockedError,
)
from app.services.rate_limiter import enforce_rate_limit


router = APIRouter(prefix="/api/auth", tags=["Auth"])


@router.get("/status", response_model=AuthStatusResponse)
def get_auth_status(
    request: Request,
    response: Response,
    authorization: str | None = Header(default=None),
) -> AuthStatusResponse:
    """Return whether admin authentication is set up and whether the caller holds a valid token."""
    response.headers["Cache-Control"] = "no-store"
    auth_service: AdminAuthService = request.app.state.auth_service
    return AuthStatusResponse(
        authenticated=auth_service.verify_bearer_token(authorization),
        setup_required=auth_service.is_setup_required(),
        auth_source=auth_service.get_auth_source(),
    )


@router.post("/setup", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def setup_admin_passcode(
    payload: AuthPasscodeRequest,
    request: Request,
    response: Response,
) -> AuthTokenResponse:
    """Claim the first-run admin passcode when ADMIN_PASSCODE is unset in server env."""
    response.headers["Cache-Control"] = "no-store"
    settings = getattr(request.app.state, "settings", None) or get_settings()
    enforce_rate_limit(
        request,
        bucket="admin authentication setup",
        limit=settings.RATE_LIMIT_AUTH_PER_5MIN,
        window_seconds=300,
    )
    auth_service: AdminAuthService = request.app.state.auth_service

    try:
        token = auth_service.setup_first_run_passcode(payload.passcode)
    except AuthSetupLockedError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return AuthTokenResponse(
        access_token=token,
        expires_in_seconds=settings.ADMIN_TOKEN_TTL_SECONDS,
        auth_source="local_claim",
    )


@router.post("/login", response_model=AuthTokenResponse)
def login_admin(
    payload: AuthPasscodeRequest,
    request: Request,
    response: Response,
) -> AuthTokenResponse:
    """Verify admin passcode server-side and return an in-memory Bearer token."""
    response.headers["Cache-Control"] = "no-store"
    settings = getattr(request.app.state, "settings", None) or get_settings()
    enforce_rate_limit(
        request,
        bucket="admin login",
        limit=settings.RATE_LIMIT_AUTH_PER_5MIN,
        window_seconds=300,
    )
    auth_service: AdminAuthService = request.app.state.auth_service

    try:
        token, source = auth_service.verify_passcode_and_issue_token(payload.passcode)
    except AuthNotConfiguredError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except AuthInvalidCredentialsError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc

    return AuthTokenResponse(
        access_token=token,
        expires_in_seconds=settings.ADMIN_TOKEN_TTL_SECONDS,
        auth_source=source,
    )
