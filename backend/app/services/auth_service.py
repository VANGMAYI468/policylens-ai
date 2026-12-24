"""Server-side admin authentication & HMAC Bearer token service."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Literal

from fastapi import Depends, Header, HTTPException, Request, status

from app.config import Settings


class AuthSetupLockedError(ValueError):
    """Raised when attempting first-run setup after an admin passcode is already configured."""


class AuthInvalidCredentialsError(ValueError):
    """Raised when a submitted passcode is incorrect."""


class AuthNotConfiguredError(RuntimeError):
    """Raised when login is attempted before any admin passcode is set up."""


class AdminAuthService:
    """Handles env-backed or first-run claimed admin passcodes and Bearer session tokens."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.state_path = settings.auth_state_path
        self.state_path.parent.mkdir(parents=True, exist_ok=True)

    @property
    def _signing_key(self) -> bytes:
        return self.settings.SESSION_SECRET.encode("utf-8")

    def _read_claimed_record(self) -> dict | None:
        if not self.state_path.exists():
            return None
        try:
            raw = self.state_path.read_text(encoding="utf-8").strip()
            if not raw:
                return None
            data = json.loads(raw)
            if isinstance(data, dict) and data.get("salt") and data.get("hash"):
                return data
        except Exception:
            return None
        return None

    def get_auth_source(self) -> Literal["env", "local_claim", "unclaimed"]:
        if self.settings.has_env_admin_passcode:
            return "env"
        if self._read_claimed_record() is not None:
            return "local_claim"
        return "unclaimed"

    def is_setup_required(self) -> bool:
        return self.get_auth_source() == "unclaimed"

    @staticmethod
    def _hash_passcode(passcode: str, salt: bytes) -> str:
        derived = hashlib.scrypt(
            passcode.encode("utf-8"),
            salt=salt,
            n=16384,
            r=8,
            p=1,
            dklen=32,
        )
        return base64.urlsafe_b64encode(derived).decode("ascii")

    def setup_first_run_passcode(self, passcode: str) -> str:
        clean = passcode.strip()
        if len(clean) < 6:
            raise ValueError("Admin passcode must be at least 6 characters.")
        if self.settings.has_env_admin_passcode:
            raise AuthSetupLockedError(
                "ADMIN_PASSCODE is already configured in the server environment."
            )
        if self._read_claimed_record() is not None:
            raise AuthSetupLockedError(
                "An admin passcode has already been claimed. Sign in instead."
            )

        salt = secrets.token_bytes(16)
        digest = self._hash_passcode(clean, salt)
        record = {
            "algorithm": "scrypt",
            "salt": base64.urlsafe_b64encode(salt).decode("ascii"),
            "hash": digest,
        }
        flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL
        fd = os.open(str(self.state_path), flags, 0o600)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(record, handle, indent=2)
        except Exception:
            if self.state_path.exists():
                self.state_path.unlink(missing_ok=True)
            raise

        return self.issue_token()

    def verify_passcode_and_issue_token(self, passcode: str) -> tuple[str, Literal["env", "local_claim"]]:
        clean = passcode.strip()
        if self.settings.has_env_admin_passcode:
            expected = self.settings.ADMIN_PASSCODE.strip()
            if not hmac.compare_digest(clean.encode("utf-8"), expected.encode("utf-8")):
                raise AuthInvalidCredentialsError("Incorrect admin passcode.")
            return self.issue_token(), "env"

        record = self._read_claimed_record()
        if record is None:
            raise AuthNotConfiguredError(
                "Admin passcode has not been set up yet. Complete first-run admin setup."
            )

        try:
            salt = base64.urlsafe_b64decode(record["salt"].encode("ascii"))
            expected_hash = str(record["hash"])
        except Exception as exc:
            raise AuthNotConfiguredError("Stored admin credential record is invalid.") from exc

        actual_hash = self._hash_passcode(clean, salt)
        if not hmac.compare_digest(actual_hash.encode("ascii"), expected_hash.encode("ascii")):
            raise AuthInvalidCredentialsError("Incorrect admin passcode.")

        return self.issue_token(), "local_claim"

    def issue_token(
        self,
        *,
        role: Literal["admin", "member"] = "admin",
        workspace_ids: list[str] | None = None,
    ) -> str:
        now = int(time.time())
        payload: dict = {
            "sub": "admin" if role == "admin" else "member",
            "role": role,
            "workspace_ids": ["*"] if role == "admin" else list(workspace_ids or []),
            "iat": now,
            "exp": now + self.settings.ADMIN_TOKEN_TTL_SECONDS,
            "jti": secrets.token_hex(8),
        }
        payload_bytes = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        payload_b64 = base64.urlsafe_b64encode(payload_bytes).decode("ascii").rstrip("=")
        sig = hmac.new(self._signing_key, payload_b64.encode("ascii"), hashlib.sha256).digest()
        sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
        return f"{payload_b64}.{sig_b64}"

    def verify_token_payload(self, authorization: str | None) -> dict | None:
        """Verify HMAC signature and expiry; return decoded payload dict or None."""
        if not authorization:
            return None
        parts = authorization.split(" ", 1)
        if len(parts) != 2 or parts[0].lower() != "bearer":
            return None
        token = parts[1].strip()
        if "." not in token:
            return None

        payload_b64, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(
            self._signing_key, payload_b64.encode("ascii"), hashlib.sha256
        ).digest()
        expected_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
        if not hmac.compare_digest(sig_b64.encode("ascii"), expected_b64.encode("ascii")):
            return None

        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        try:
            payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        except Exception:
            return None

        exp = payload.get("exp")
        if not isinstance(exp, int) or exp < int(time.time()):
            return None
        return payload

    def verify_bearer_token(self, authorization: str | None) -> bool:
        payload = self.verify_token_payload(authorization)
        if payload is None:
            return False
        return payload.get("sub") == "admin" and payload.get("role", "admin") == "admin"

    def can_read_workspace(self, workspace: dict, authorization: str | None) -> bool:
        """Server-side read access check for a workspace record."""
        payload = self.verify_token_payload(authorization)
        if payload is not None:
            if payload.get("sub") == "admin" and payload.get("role", "admin") == "admin":
                return True
            allowed = payload.get("workspace_ids") or []
            if "*" in allowed or workspace.get("workspace_id") in allowed:
                return True
        return workspace.get("visibility", "private") == "public_demo"


def resolve_authorized_workspace(
    request: Request,
    workspace_id: str | None,
    authorization: str | None = None,
    *,
    require_write: bool = False,
) -> dict:
    """
    Validate workspace_id server-side and enforce authentication & workspace membership.
    Never falls back silently to the default workspace on invalid or unauthorized IDs.
    """
    from app.services.workspace_store import (
        DEFAULT_WORKSPACE_ID,
        InvalidWorkspaceIdError,
        WorkspaceNotFoundError,
        WorkspaceStore,
    )

    auth_service: AdminAuthService = request.app.state.auth_service
    ws_store: WorkspaceStore = request.app.state.workspace_store

    if require_write and not auth_service.verify_bearer_token(authorization):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Admin authentication required to modify workspace resources.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    effective_id = workspace_id if workspace_id is not None and workspace_id.strip() != "" else DEFAULT_WORKSPACE_ID
    try:
        ws = ws_store.get_workspace(effective_id)
    except InvalidWorkspaceIdError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except WorkspaceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    if not require_write and not auth_service.can_read_workspace(ws, authorization):
        payload = auth_service.verify_token_payload(authorization)
        if payload is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required to access this private workspace.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this workspace.",
        )

    return ws


def require_admin(
    request: Request,
    authorization: str | None = Header(default=None),
) -> None:
    """FastAPI dependency enforcing valid admin Bearer auth on protected mutations."""
    auth_service: AdminAuthService = request.app.state.auth_service
    if auth_service.verify_bearer_token(authorization):
        return

    if auth_service.is_setup_required():
        detail = "Admin authentication required. Claim an initial admin passcode before managing policies or running evaluations."
    else:
        detail = "Admin authentication required. Sign in with the admin passcode to perform this operation."

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )

