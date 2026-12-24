"""Embeddings (Sentence Transformers) and persistent vector store (ChromaDB)."""

from functools import lru_cache
from pathlib import Path
import uuid
import chromadb
from sentence_transformers import SentenceTransformer

from app.schemas import DocumentChunk, SearchResultItem

DEFAULT_WORKSPACE_ID = "ws-technova-default"


@lru_cache(maxsize=2)
def _load_embedding_model(model_name: str) -> SentenceTransformer:
    """Load and cache the SentenceTransformer model in memory."""
    return SentenceTransformer(model_name)


class VectorStoreService:
    """Manages embeddings and workspace-isolated cosine-similarity search in persistent ChromaDB."""

    def __init__(
        self,
        persist_dir: Path,
        collection_name: str = "technova_policies",
        embedding_model_name: str = "sentence-transformers/all-MiniLM-L6-v2",
    ) -> None:
        self.persist_dir = Path(persist_dir)
        self.persist_dir.mkdir(parents=True, exist_ok=True)
        self.collection_name = collection_name
        self.embedding_model_name = embedding_model_name

        self.model = _load_embedding_model(embedding_model_name)
        self.client = chromadb.PersistentClient(path=str(self.persist_dir))
        self.collection = self.client.get_or_create_collection(
            name=self.collection_name,
            metadata={"hnsw:space": "cosine"},
        )

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        """Generate normalized 384-dimensional embeddings for a list of strings."""
        if not texts:
            return []
        vectors = self.model.encode(
            texts,
            normalize_embeddings=True,
            show_progress_bar=False,
        )
        return vectors.tolist()

    def migrate_legacy_workspace(
        self,
        doc_workspace_map: dict[str, str] | None = None,
        default_workspace_id: str = DEFAULT_WORKSPACE_ID,
    ) -> int:
        """
        Idempotently backfill workspace_id metadata on any existing ChromaDB vectors
        without re-embedding or losing data.
        """
        raw = self.collection.get(include=["metadatas"])
        ids = raw.get("ids") or []
        metas = raw.get("metadatas") or []
        update_ids: list[str] = []
        update_metas: list[dict] = []

        for cid, meta in zip(ids, metas):
            if not isinstance(meta, dict):
                continue
            current_ws = meta.get("workspace_id")
            if isinstance(current_ws, str) and current_ws.strip():
                continue
            doc_id = str(meta.get("doc_id", ""))
            target_ws = (doc_workspace_map or {}).get(doc_id, default_workspace_id)
            patched = dict(meta)
            patched["workspace_id"] = target_ws
            update_ids.append(cid)
            update_metas.append(patched)

        if update_ids:
            self.collection.update(ids=update_ids, metadatas=update_metas)
        return len(update_ids)

    def count(self, workspace_id: str | None = None) -> int:
        """Return total vector count (globally or strictly scoped to workspace_id)."""
        if workspace_id is None:
            return self.collection.count()
        existing = self.collection.get(where={"workspace_id": workspace_id}, include=[])
        return len(existing.get("ids") or [])

    def get_document_chunk_ids(
        self,
        doc_id: str,
        workspace_id: str | None = None,
    ) -> set[str]:
        """Return all chunk IDs currently stored in ChromaDB for a given doc_id (optionally workspace-scoped)."""
        if workspace_id is not None:
            where_filter: dict = {"$and": [{"doc_id": doc_id}, {"workspace_id": workspace_id}]}
        else:
            where_filter = {"doc_id": doc_id}
        existing = self.collection.get(where=where_filter, include=[])
        return set(existing.get("ids") or [])

    def index_chunks(
        self,
        chunks: list[DocumentChunk],
        replace_existing: bool = False,
    ) -> int:
        """
        Embed and store document chunks in ChromaDB while preserving workspace_id
        and preventing duplicate indexing.
        """
        if not chunks:
            return 0

        doc_id = chunks[0].doc_id
        workspace_id = chunks[0].workspace_id or DEFAULT_WORKSPACE_ID
        target_ids = {c.chunk_id for c in chunks}
        existing_ids = self.get_document_chunk_ids(doc_id, workspace_id=None)

        if not replace_existing and existing_ids == target_ids:
            # Ensure metadata workspace_id is synced if legacy vector lacked it
            raw = self.collection.get(ids=list(existing_ids), include=["metadatas"])
            metas = raw.get("metadatas") or []
            if metas and all(isinstance(m, dict) and m.get("workspace_id") == workspace_id for m in metas):
                return 0

        if existing_ids:
            self.collection.delete(where={"doc_id": doc_id})

        ids = [c.chunk_id for c in chunks]
        documents = [c.text for c in chunks]
        metadatas = [
            {
                "chunk_id": c.chunk_id,
                "doc_id": c.doc_id,
                "workspace_id": c.workspace_id or DEFAULT_WORKSPACE_ID,
                "document_name": c.document_name,
                "page_number": c.page_number,
                "chunk_index": c.chunk_index,
                "global_chunk_index": c.global_chunk_index,
                "char_count": c.char_count,
            }
            for c in chunks
        ]
        embeddings = self.embed_texts(documents)

        self.collection.upsert(
            ids=ids,
            embeddings=embeddings,
            documents=documents,
            metadatas=metadatas,
        )
        return len(chunks)

    def delete_document(self, doc_id: str, workspace_id: str | None = None) -> int:
        """Delete all vectors belonging to doc_id (strictly scoped to workspace_id when given)."""
        existing_ids = self.get_document_chunk_ids(doc_id, workspace_id=workspace_id)
        if not existing_ids:
            return 0
        if workspace_id is not None:
            self.collection.delete(where={"$and": [{"doc_id": doc_id}, {"workspace_id": workspace_id}]})
        else:
            self.collection.delete(where={"doc_id": doc_id})
        return len(existing_ids)

    def delete_workspace(self, workspace_id: str) -> int:
        """Delete all vectors belonging to a workspace_id from ChromaDB."""
        existing = self.collection.get(where={"workspace_id": workspace_id}, include=[])
        ids = existing.get("ids") or []
        if not ids:
            return 0
        self.collection.delete(where={"workspace_id": workspace_id})
        return len(ids)

    def get_adjacent_chunks(
        self,
        chunk: SearchResultItem,
        *,
        workspace_id: str,
        direction: int = 1,
    ) -> list[SearchResultItem]:
        """Fetch immediately adjacent same-document, same-workspace chunk by global_chunk_index."""
        target_idx = chunk.global_chunk_index + direction
        if target_idx < 0:
            return []
        where_filter = {
            "$and": [
                {"workspace_id": workspace_id},
                {"doc_id": chunk.doc_id},
                {"global_chunk_index": target_idx},
            ]
        }
        raw = self.collection.get(where=where_filter, include=["documents", "metadatas"])
        ids = raw.get("ids") or []
        docs = raw.get("documents") or []
        metas = raw.get("metadatas") or []
        results: list[SearchResultItem] = []
        for cid, text, meta in zip(ids, docs, metas):
            if str(meta.get("workspace_id", "")) != workspace_id:
                continue
            results.append(
                SearchResultItem(
                    chunk_id=str(meta.get("chunk_id", cid)),
                    doc_id=str(meta["doc_id"]),
                    workspace_id=str(meta["workspace_id"]),
                    document_name=str(meta["document_name"]),
                    page_number=int(meta["page_number"]),
                    chunk_index=int(meta["chunk_index"]),
                    global_chunk_index=int(meta["global_chunk_index"]),
                    similarity_score=chunk.similarity_score,
                    distance=chunk.distance,
                    text=text,
                )
            )
        return results

    def search(
        self,
        query: str,
        top_k: int = 8,
        doc_id: str | None = None,
        workspace_id: str | None = None,
    ) -> list[SearchResultItem]:
        """
        Perform workspace-isolated cosine-similarity semantic search over stored policy chunks.

        ChromaDB returns cosine distance (0 = identical, 2 = opposite), which we convert
        to cosine similarity via: similarity = 1.0 - distance.
        """
        cleaned_query = query.strip()
        if not cleaned_query:
            return []

        clauses: list[dict] = []
        if workspace_id is not None:
            clauses.append({"workspace_id": workspace_id})
        if doc_id is not None:
            clean_doc_id = str(uuid.UUID(doc_id))
            clauses.append({"doc_id": clean_doc_id})

        if len(clauses) == 2:
            where_filter: dict | None = {"$and": clauses}
            matching = self.collection.get(where=where_filter, include=[])
            avail = len(matching.get("ids") or [])
            if avail == 0:
                return []
            n_results = min(top_k, avail)
        elif len(clauses) == 1:
            where_filter = clauses[0]
            matching = self.collection.get(where=where_filter, include=[])
            avail = len(matching.get("ids") or [])
            if avail == 0:
                return []
            n_results = min(top_k, avail)
        else:
            where_filter = None
            total = self.count()
            if total == 0:
                return []
            n_results = min(top_k, total)

        query_embedding = self.embed_texts([cleaned_query])
        raw = self.collection.query(
            query_embeddings=query_embedding,
            n_results=n_results,
            where=where_filter,
            include=["documents", "metadatas", "distances"],
        )

        ids = (raw.get("ids") or [[]])[0]
        docs = (raw.get("documents") or [[]])[0]
        metas = (raw.get("metadatas") or [[]])[0]
        distances = (raw.get("distances") or [[]])[0]

        results: list[SearchResultItem] = []
        for chunk_id, text, meta, dist in zip(ids, docs, metas, distances):
            meta_ws = str(meta.get("workspace_id") or DEFAULT_WORKSPACE_ID)
            # Defense-in-depth post-filter: never leak a chunk from another workspace
            if workspace_id is not None and meta_ws != workspace_id:
                continue
            distance_val = round(float(dist), 4)
            similarity_val = round(max(-1.0, min(1.0, 1.0 - float(dist))), 4)
            results.append(
                SearchResultItem(
                    chunk_id=str(meta.get("chunk_id", chunk_id)),
                    doc_id=str(meta["doc_id"]),
                    workspace_id=meta_ws,
                    document_name=str(meta["document_name"]),
                    page_number=int(meta["page_number"]),
                    chunk_index=int(meta["chunk_index"]),
                    global_chunk_index=int(meta["global_chunk_index"]),
                    similarity_score=similarity_val,
                    distance=distance_val,
                    text=text,
                )
            )

        return results
