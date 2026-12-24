"""Persistent multi-company workspace registry and server-side access checks."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import secrets
from typing import Literal

from app.config import Settings


DEFAULT_WORKSPACE_ID = "ws-technova-default"
DEFAULT_WORKSPACE_NAME = "TechNova Solutions"
DEFAULT_WORKSPACE_DESCRIPTION = (
    "Default demo workspace containing the 6 fictional TechNova Solutions policy PDFs."
)

DEMO_NEXACORE_WORKSPACE_ID = "ws-nexacore-demo"
DEMO_NEXACORE_WORKSPACE_NAME = "NexaCore Technologies"
DEMO_NEXACORE_WORKSPACE_DESCRIPTION = (
    "Second fictional demo workspace containing the 6 NexaCore Technologies policy PDFs for multi-company isolation testing."
)

WorkspaceVisibility = Literal["public_demo", "private"]

_WORKSPACE_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{2,63}$")


class WorkspaceNotFoundError(KeyError):
    """Raised when a requested workspace_id does not exist."""


class InvalidWorkspaceIdError(ValueError):
    """Raised when a workspace_id fails format validation."""


class WorkspaceProtectedError(ValueError):
    """Raised when attempting to delete the protected default demo workspace."""


class DuplicateWorkspaceError(ValueError):
    """Raised when attempting to create a workspace with a duplicate company name."""


class WorkspaceStore:
    """Manages persistent company workspaces stored in backend/data/workspaces.json."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.workspaces_path: Path = settings.DATA_DIR / "workspaces.json"
        self.workspaces_path.parent.mkdir(parents=True, exist_ok=True)
        self.ensure_default_workspace()

    @staticmethod
    def validate_workspace_id(workspace_id: str | None) -> str:
        """Validate workspace_id strictly; reject path characters or malformed IDs."""
        if workspace_id is None:
            return DEFAULT_WORKSPACE_ID
        cleaned = workspace_id.strip().lower()
        if not cleaned or not _WORKSPACE_ID_RE.match(cleaned):
            raise InvalidWorkspaceIdError(f"Invalid workspace ID format: {workspace_id}")
        return cleaned

    @staticmethod
    def _slugify(name: str) -> str:
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        return (slug[:28].strip("-") or "company")

    def _load(self) -> dict[str, dict]:
        if not self.workspaces_path.exists():
            return {}
        raw = self.workspaces_path.read_text(encoding="utf-8").strip()
        if not raw:
            return {}
        data = json.loads(raw)
        if not isinstance(data, dict):
            return {}
        return data

    def _save(self, records: dict[str, dict]) -> None:
        tmp = self.workspaces_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(records, indent=2, default=str), encoding="utf-8")
        os.replace(tmp, self.workspaces_path)

    def ensure_default_workspace(self) -> dict:
        """Guarantee the default TechNova Solutions workspace exists without overwriting user edits."""
        records = self._load()
        if DEFAULT_WORKSPACE_ID not in records:
            now = datetime.now(timezone.utc).isoformat()
            records[DEFAULT_WORKSPACE_ID] = {
                "workspace_id": DEFAULT_WORKSPACE_ID,
                "name": DEFAULT_WORKSPACE_NAME,
                "description": DEFAULT_WORKSPACE_DESCRIPTION,
                "visibility": "public_demo",
                "is_default": True,
                "created_at": now,
                "updated_at": now,
            }
            self._save(records)
        return records[DEFAULT_WORKSPACE_ID]

    def get_workspace(self, workspace_id: str) -> dict:
        clean_id = self.validate_workspace_id(workspace_id)
        records = self._load()
        ws = records.get(clean_id)
        if ws is None:
            raise WorkspaceNotFoundError(f"Workspace '{clean_id}' not found.")
        return dict(ws)

    def find_workspace_by_name(self, name: str) -> dict | None:
        target = " ".join(name.strip().split()).lower()
        for ws in self._load().values():
            if str(ws.get("name", "")).strip().lower() == target:
                return dict(ws)
        return None

    def ensure_demo_workspace(
        self,
        *,
        workspace_id: str,
        name: str,
        description: str,
    ) -> dict:
        """
        Return an existing demo workspace matching workspace_id or name, or create it
        explicitly as public_demo. Used only by reproducible sample fixture bootstrap.
        """
        records = self._load()
        if workspace_id in records:
            return dict(records[workspace_id])
        existing_by_name = self.find_workspace_by_name(name)
        if existing_by_name is not None:
            return existing_by_name
        now = datetime.now(timezone.utc).isoformat()
        record = {
            "workspace_id": workspace_id,
            "name": name,
            "description": description,
            "visibility": "public_demo",
            "is_default": False,
            "created_at": now,
            "updated_at": now,
        }
        records[workspace_id] = record
        self._save(records)
        return dict(record)

    def list_workspaces(self, *, include_private: bool = False) -> list[dict]:
        records = self._load()
        items = []
        for ws in records.values():
            if not include_private and ws.get("visibility", "private") != "public_demo":
                continue
            items.append(dict(ws))
        items.sort(key=lambda w: (not bool(w.get("is_default")), str(w.get("name", "")).lower()))
        return items

    def create_workspace(
        self,
        *,
        name: str,
        description: str = "",
        visibility: WorkspaceVisibility = "private",
    ) -> dict:
        clean_name = " ".join(name.strip().split())
        if len(clean_name) < 2 or len(clean_name) > 80:
            raise ValueError("Workspace company name must be between 2 and 80 characters.")
        clean_desc = " ".join(description.strip().split())[:300]
        if visibility not in {"public_demo", "private"}:
            raise ValueError("Workspace visibility must be 'public_demo' or 'private'.")

        records = self._load()
        if any(str(w.get("name", "")).strip().lower() == clean_name.lower() for w in records.values()):
            raise DuplicateWorkspaceError(f"A workspace named '{clean_name}' already exists.")

        workspace_id = f"ws-{self._slugify(clean_name)}-{secrets.token_hex(3)}"
        now = datetime.now(timezone.utc).isoformat()
        record = {
            "workspace_id": workspace_id,
            "name": clean_name,
            "description": clean_desc,
            "visibility": visibility,
            "is_default": False,
            "created_at": now,
            "updated_at": now,
        }
        records[workspace_id] = record
        self._save(records)
        return dict(record)

    def update_workspace(
        self,
        workspace_id: str,
        *,
        name: str | None = None,
        description: str | None = None,
        visibility: WorkspaceVisibility | None = None,
    ) -> dict:
        clean_id = self.validate_workspace_id(workspace_id)
        records = self._load()
        if clean_id not in records:
            raise WorkspaceNotFoundError(f"Workspace '{clean_id}' not found.")

        record = dict(records[clean_id])
        if name is not None:
            clean_name = " ".join(name.strip().split())
            if len(clean_name) < 2 or len(clean_name) > 80:
                raise ValueError("Workspace company name must be between 2 and 80 characters.")
            for other_id, other in records.items():
                if other_id != clean_id and str(other.get("name", "")).strip().lower() == clean_name.lower():
                    raise DuplicateWorkspaceError(f"A workspace named '{clean_name}' already exists.")
            record["name"] = clean_name

        if description is not None:
            record["description"] = " ".join(description.strip().split())[:300]

        if visibility is not None:
            if visibility not in {"public_demo", "private"}:
                raise ValueError("Workspace visibility must be 'public_demo' or 'private'.")
            if record.get("is_default") and visibility == "private":
                # Allow admin to lock default workspace if desired
                record["visibility"] = visibility
            else:
                record["visibility"] = visibility

        record["updated_at"] = datetime.now(timezone.utc).isoformat()
        records[clean_id] = record
        self._save(records)
        return dict(record)

    def delete_workspace(self, workspace_id: str) -> dict:
        clean_id = self.validate_workspace_id(workspace_id)
        records = self._load()
        if clean_id not in records:
            raise WorkspaceNotFoundError(f"Workspace '{clean_id}' not found.")
        if records[clean_id].get("is_default"):
            raise WorkspaceProtectedError(
                "The default TechNova Solutions workspace cannot be deleted."
            )
        removed = records.pop(clean_id)
        self._save(records)
        return dict(removed)
