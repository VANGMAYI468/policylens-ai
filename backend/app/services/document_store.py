"""Document & chunk registry synchronized with persistent ChromaDB vectors."""

from datetime import datetime, timezone
import json
from pathlib import Path
import uuid

from app.config import Settings
from app.schemas import (
    DocumentChunk,
    DocumentSummary,
    DocumentUploadResponse,
)
from app.services.pdf_processor import (
    process_pdf,
    sanitize_pdf_filename,
    validate_pdf_bytes,
)
from app.services.vector_store import VectorStoreService
from app.services.workspace_store import (
    DEFAULT_WORKSPACE_ID,
    DEMO_NEXACORE_WORKSPACE_DESCRIPTION,
    DEMO_NEXACORE_WORKSPACE_ID,
    DEMO_NEXACORE_WORKSPACE_NAME,
    WorkspaceStore,
)


class DocumentNotFoundError(KeyError):
    """Raised when a requested doc_id does not exist in the registry (or active workspace)."""


class InvalidDocumentIdError(ValueError):
    """Raised when a doc_id is not a valid UUID."""


class DuplicateDocumentError(ValueError):
    """Raised when attempting to upload a policy document that is already indexed in the workspace."""


class DocumentStore:
    """Manages workspace-isolated policy PDFs, chunk records, and ChromaDB vector synchronization."""

    def __init__(
        self,
        settings: Settings,
        vector_store: VectorStoreService | None = None,
    ) -> None:
        self.settings = settings
        self.settings.policies_dir.mkdir(parents=True, exist_ok=True)
        self.settings.uploads_dir.mkdir(parents=True, exist_ok=True)
        self.settings.processed_dir.mkdir(parents=True, exist_ok=True)
        self.registry_path = self.settings.processed_dir / "registry.json"
        self.bootstrap_state_path = self.settings.processed_dir / "bootstrap_state.json"
        self.vector_store = vector_store or VectorStoreService(
            persist_dir=self.settings.CHROMA_PERSIST_DIR,
            collection_name=self.settings.CHROMA_COLLECTION_NAME,
            embedding_model_name=self.settings.EMBEDDING_MODEL,
        )

    @staticmethod
    def _validate_doc_id(doc_id: str) -> str:
        try:
            parsed = uuid.UUID(doc_id)
        except ValueError as exc:
            raise InvalidDocumentIdError(f"Invalid document ID format: {doc_id}") from exc
        return str(parsed)

    @staticmethod
    def _safe_child_path(base_dir: Path, filename: str) -> Path:
        base_resolved = base_dir.resolve()
        candidate = (base_resolved / filename).resolve()
        if not candidate.is_relative_to(base_resolved):
            raise ValueError("Resolved path escapes base directory.")
        return candidate

    def _load_registry(self) -> dict[str, dict]:
        if not self.registry_path.exists():
            return {}
        raw = self.registry_path.read_text(encoding="utf-8")
        if not raw.strip():
            return {}
        return json.loads(raw)

    def _save_registry(self, registry: dict[str, dict]) -> None:
        self.registry_path.write_text(
            json.dumps(registry, indent=2, default=str),
            encoding="utf-8",
        )

    def _save_chunks(self, doc_id: str, chunks: list[DocumentChunk]) -> None:
        chunk_file = self._safe_child_path(self.settings.processed_dir, f"{doc_id}.json")
        payload = [chunk.model_dump(mode="json") for chunk in chunks]
        chunk_file.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    def _load_bootstrap_state(self) -> dict:
        if not self.bootstrap_state_path.exists():
            return {"deleted_demo_docs": [], "deleted_demo_workspaces": [], "seeded_nexacore_workspace_id": None}
        try:
            raw = json.loads(self.bootstrap_state_path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                return {
                    "deleted_demo_docs": list(raw.get("deleted_demo_docs") or []),
                    "deleted_demo_workspaces": list(raw.get("deleted_demo_workspaces") or []),
                    "seeded_nexacore_workspace_id": raw.get("seeded_nexacore_workspace_id"),
                }
        except Exception:
            pass
        return {"deleted_demo_docs": [], "deleted_demo_workspaces": [], "seeded_nexacore_workspace_id": None}

    def _save_bootstrap_state(self, state: dict) -> None:
        self.bootstrap_state_path.write_text(json.dumps(state, indent=2), encoding="utf-8")

    def mark_demo_workspace_deleted(self, workspace_id: str) -> None:
        """Record intentional deletion of a seeded demo workspace so restarts never recreate it."""
        state = self._load_bootstrap_state()
        seeded_nc = state.get("seeded_nexacore_workspace_id")
        if workspace_id == DEMO_NEXACORE_WORKSPACE_ID or (seeded_nc and workspace_id == seeded_nc):
            deleted = set(state.get("deleted_demo_workspaces") or [])
            deleted.add("nexacore_demo")
            state["deleted_demo_workspaces"] = sorted(deleted)
            self._save_bootstrap_state(state)

    def migrate_legacy_records(self) -> dict[str, str]:
        """
        Idempotently tag legacy registry entries, chunk JSON files, and ChromaDB
        vectors with DEFAULT_WORKSPACE_ID without modifying document IDs or losing data.
        """
        registry = self._load_registry()
        changed = False
        doc_ws_map: dict[str, str] = {}
        for doc_id, item in registry.items():
            ws_id = item.get("workspace_id")
            if not isinstance(ws_id, str) or not ws_id.strip():
                item["workspace_id"] = DEFAULT_WORKSPACE_ID
                ws_id = DEFAULT_WORKSPACE_ID
                changed = True
            doc_ws_map[doc_id] = ws_id

            chunk_file = self._safe_child_path(self.settings.processed_dir, f"{doc_id}.json")
            if chunk_file.exists():
                raw_chunks = json.loads(chunk_file.read_text(encoding="utf-8"))
                chunk_changed = False
                for c in raw_chunks:
                    if c.get("workspace_id") != ws_id:
                        c["workspace_id"] = ws_id
                        chunk_changed = True
                if chunk_changed:
                    chunk_file.write_text(json.dumps(raw_chunks, indent=2), encoding="utf-8")

        if changed:
            self._save_registry(registry)

        self.vector_store.migrate_legacy_workspace(
            doc_workspace_map=doc_ws_map,
            default_workspace_id=DEFAULT_WORKSPACE_ID,
        )
        return doc_ws_map

    def list_documents(self, workspace_id: str | None = None) -> list[DocumentSummary]:
        registry = self._load_registry()
        docs: list[DocumentSummary] = []
        for item in registry.values():
            doc_ws = item.get("workspace_id") or DEFAULT_WORKSPACE_ID
            if workspace_id is not None and doc_ws != workspace_id:
                continue
            item_with_ws = dict(item)
            item_with_ws["workspace_id"] = doc_ws
            docs.append(DocumentSummary(**item_with_ws))
        docs.sort(key=lambda d: d.document_name.lower())
        return docs

    def document_belongs_to_workspace(self, doc_id: str, workspace_id: str) -> bool:
        """Verify strictly that doc_id exists AND belongs to workspace_id."""
        clean_id = self._validate_doc_id(doc_id)
        registry = self._load_registry()
        record = registry.get(clean_id)
        if record is None:
            return False
        return (record.get("workspace_id") or DEFAULT_WORKSPACE_ID) == workspace_id

    def get_total_counts(self, workspace_id: str | None = None) -> tuple[int, int]:
        docs = self.list_documents(workspace_id=workspace_id)
        return len(docs), sum(d.chunk_count for d in docs)

    def get_vector_count(self, workspace_id: str | None = None) -> int:
        return self.vector_store.count(workspace_id=workspace_id)

    def get_document_chunks(
        self,
        doc_id: str,
        workspace_id: str | None = None,
    ) -> tuple[DocumentSummary, list[DocumentChunk]]:
        clean_id = self._validate_doc_id(doc_id)
        registry = self._load_registry()
        if clean_id not in registry:
            raise DocumentNotFoundError(f"Document '{clean_id}' not found.")

        item = dict(registry[clean_id])
        item_ws = item.get("workspace_id") or DEFAULT_WORKSPACE_ID
        if workspace_id is not None and item_ws != workspace_id:
            # Never disclose whether doc_id exists in another workspace
            raise DocumentNotFoundError(f"Document '{clean_id}' not found.")
        item["workspace_id"] = item_ws

        summary = DocumentSummary(**item)
        chunk_file = self._safe_child_path(self.settings.processed_dir, f"{clean_id}.json")
        if not chunk_file.exists():
            return summary, []

        raw_chunks = json.loads(chunk_file.read_text(encoding="utf-8"))
        chunks = [
            DocumentChunk(**({**c, "workspace_id": c.get("workspace_id") or item_ws}))
            for c in raw_chunks
        ]
        return summary, chunks

    def ingest_pdf_file(
        self,
        pdf_path: Path,
        document_name: str,
        doc_id: str,
        source_type: str = "sample",
        workspace_id: str = DEFAULT_WORKSPACE_ID,
    ) -> tuple[DocumentSummary, list[DocumentChunk]]:
        result = process_pdf(
            pdf_path=pdf_path,
            doc_id=doc_id,
            document_name=document_name,
            chunk_size=self.settings.CHUNK_SIZE,
            chunk_overlap=self.settings.CHUNK_OVERLAP,
            max_pages=self.settings.MAX_PDF_PAGES,
        )
        tagged_chunks = [
            chunk.model_copy(update={"workspace_id": workspace_id})
            for chunk in result.chunks
        ]

        summary = DocumentSummary(
            doc_id=doc_id,
            workspace_id=workspace_id,
            document_name=document_name,
            page_count=result.page_count,
            chunk_count=len(tagged_chunks),
            file_size_bytes=pdf_path.stat().st_size,
            uploaded_at=datetime.now(timezone.utc),
            source_type="sample" if source_type == "sample" else "upload",
        )

        # Index into ChromaDB before finalizing registry so both stores stay synchronized
        self.vector_store.index_chunks(tagged_chunks, replace_existing=True)

        registry = self._load_registry()
        registry[doc_id] = summary.model_dump(mode="json")
        self._save_chunks(doc_id, tagged_chunks)
        self._save_registry(registry)
        return summary, tagged_chunks

    def ingest_uploaded_pdf(
        self,
        filename: str,
        content: bytes,
        workspace_id: str = DEFAULT_WORKSPACE_ID,
    ) -> DocumentUploadResponse:
        safe_name = sanitize_pdf_filename(filename)
        validate_pdf_bytes(content, self.settings.max_upload_size_bytes)

        # Duplicate filename detection is strictly scoped per workspace
        existing_names = {
            doc.document_name.lower()
            for doc in self.list_documents(workspace_id=workspace_id)
        }
        if safe_name.lower() in existing_names:
            raise DuplicateDocumentError(
                f"Policy document '{safe_name}' is already indexed in this workspace. Delete the existing copy before re-uploading."
            )

        doc_id = str(uuid.uuid4())
        stored_pdf_path = self._safe_child_path(
            self.settings.uploads_dir, f"{doc_id}_{safe_name}"
        )
        stored_pdf_path.write_bytes(content)

        try:
            summary, chunks = self.ingest_pdf_file(
                pdf_path=stored_pdf_path,
                document_name=safe_name,
                doc_id=doc_id,
                source_type="upload",
                workspace_id=workspace_id,
            )
        except Exception:
            self.vector_store.delete_document(doc_id, workspace_id=workspace_id)
            if stored_pdf_path.exists():
                stored_pdf_path.unlink()
            raise

        return DocumentUploadResponse(
            message=f"Successfully extracted {summary.page_count} page(s) into {summary.chunk_count} chunk(s) and indexed vectors.",
            workspace_id=workspace_id,
            document=summary,
            sample_chunks=chunks[:3],
        )

    def delete_document(
        self,
        doc_id: str,
        workspace_id: str | None = None,
    ) -> DocumentSummary:
        clean_id = self._validate_doc_id(doc_id)
        registry = self._load_registry()
        if clean_id not in registry:
            raise DocumentNotFoundError(f"Document '{clean_id}' not found.")

        record = dict(registry[clean_id])
        record_ws = record.get("workspace_id") or DEFAULT_WORKSPACE_ID
        if workspace_id is not None and record_ws != workspace_id:
            # Never disclose or delete a document owned by another workspace
            raise DocumentNotFoundError(f"Document '{clean_id}' not found.")
        record["workspace_id"] = record_ws

        summary = DocumentSummary(**registry.pop(clean_id) | {"workspace_id": record_ws})
        self.vector_store.delete_document(clean_id, workspace_id=record_ws)
        self._save_registry(registry)

        chunk_file = self._safe_child_path(self.settings.processed_dir, f"{clean_id}.json")
        if chunk_file.exists():
            chunk_file.unlink()

        if summary.source_type == "upload":
            upload_file = self._safe_child_path(
                self.settings.uploads_dir, f"{clean_id}_{summary.document_name}"
            )
            if upload_file.exists():
                upload_file.unlink()

        if summary.source_type == "sample":
            state = self._load_bootstrap_state()
            deleted_docs = set(state.get("deleted_demo_docs") or [])
            deleted_docs.add(f"{record_ws}:{summary.document_name.lower()}")
            deleted_docs.add(clean_id)
            state["deleted_demo_docs"] = sorted(deleted_docs)
            self._save_bootstrap_state(state)

        return summary

    def delete_workspace_data(self, workspace_id: str) -> tuple[int, int]:
        """Delete all documents, chunk files, uploads, and vectors owned by workspace_id."""
        docs = self.list_documents(workspace_id=workspace_id)
        deleted_docs = 0
        deleted_vectors = 0
        for doc in docs:
            try:
                deleted_vectors += len(
                    self.vector_store.get_document_chunk_ids(doc.doc_id, workspace_id=workspace_id)
                )
                self.delete_document(doc.doc_id, workspace_id=workspace_id)
                deleted_docs += 1
            except DocumentNotFoundError:
                continue
        deleted_vectors += self.vector_store.delete_workspace(workspace_id)
        return deleted_docs, deleted_vectors

    def _bootstrap_fixture_dir(
        self,
        *,
        fixtures_dir: Path,
        workspace_id: str,
        id_prefix: str,
        state: dict,
    ) -> int:
        if not fixtures_dir.is_dir():
            return 0
        registry = self._load_registry()
        deleted_docs = set(state.get("deleted_demo_docs") or [])
        existing_names_in_ws = {
            str(item.get("document_name", "")).lower()
            for item in registry.values()
            if (item.get("workspace_id") or DEFAULT_WORKSPACE_ID) == workspace_id
        }
        newly_indexed = 0

        for pdf_path in sorted(fixtures_dir.glob("*.pdf")):
            doc_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{id_prefix}-{pdf_path.name}"))
            tombstone_key = f"{workspace_id}:{pdf_path.name.lower()}"
            if doc_id in deleted_docs or tombstone_key in deleted_docs:
                continue

            chunk_file = self._safe_child_path(self.settings.processed_dir, f"{doc_id}.json")
            if doc_id in registry and chunk_file.exists():
                _, existing_chunks = self.get_document_chunks(doc_id)
                written = self.vector_store.index_chunks(existing_chunks, replace_existing=False)
                if written > 0:
                    newly_indexed += 1
            elif pdf_path.name.lower() in existing_names_in_ws:
                # Workspace already has this fixture uploaded under a runtime UUID — avoid duplicates
                continue
            else:
                self.ingest_pdf_file(
                    pdf_path=pdf_path,
                    document_name=pdf_path.name,
                    doc_id=doc_id,
                    source_type="sample",
                    workspace_id=workspace_id,
                )
                newly_indexed += 1
        return newly_indexed

    def bootstrap_sample_policies(
        self,
        workspace_store: WorkspaceStore | None = None,
    ) -> int:
        """
        Idempotently initialize both fictional demo workspaces (TechNova Solutions +
        NexaCore Technologies = 12 PDFs / 54 vectors) while respecting intentional
        document and workspace deletions tracked in bootstrap_state.json.
        """
        self.migrate_legacy_records()
        state = self._load_bootstrap_state()
        newly_indexed_docs = 0

        # 1. Default TechNova Solutions demo workspace
        newly_indexed_docs += self._bootstrap_fixture_dir(
            fixtures_dir=self.settings.policies_dir,
            workspace_id=DEFAULT_WORKSPACE_ID,
            id_prefix="technova-policy",
            state=state,
        )

        # 2. Second fictional NexaCore Technologies demo workspace (unless intentionally deleted)
        ws_store = workspace_store or WorkspaceStore(self.settings)
        deleted_ws = set(state.get("deleted_demo_workspaces") or [])
        if "nexacore_demo" not in deleted_ws and self.settings.nexacore_fixtures_dir.is_dir():
            nc_ws = ws_store.ensure_demo_workspace(
                workspace_id=DEMO_NEXACORE_WORKSPACE_ID,
                name=DEMO_NEXACORE_WORKSPACE_NAME,
                description=DEMO_NEXACORE_WORKSPACE_DESCRIPTION,
            )
            nc_ws_id = nc_ws["workspace_id"]
            if state.get("seeded_nexacore_workspace_id") != nc_ws_id:
                state["seeded_nexacore_workspace_id"] = nc_ws_id
                self._save_bootstrap_state(state)
            newly_indexed_docs += self._bootstrap_fixture_dir(
                fixtures_dir=self.settings.nexacore_fixtures_dir,
                workspace_id=nc_ws_id,
                id_prefix="nexacore-demo-policy",
                state=state,
            )

        # 3. Sync any previously uploaded documents if missing from ChromaDB
        registry = self._load_registry()
        for doc_id in list(registry.keys()):
            _, existing_chunks = self.get_document_chunks(doc_id)
            if existing_chunks:
                self.vector_store.index_chunks(existing_chunks, replace_existing=False)

        self.migrate_legacy_records()
        return newly_indexed_docs


# Backwards-compatible alias for Stage 1 imports
Stage1DocumentStore = DocumentStore
