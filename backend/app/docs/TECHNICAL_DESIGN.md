# Technical Design Document (TDD)

**Project Name:** PolicyLens AI — AI Company Policy Assistant using RAG  
**Version:** 2.4 (Stage 6A.4 Multi-Company Workspaces, Isolation & Generalization Verified)  
**Status:** Stage 6A.4 Complete — Server-Side Workspace Isolation (`18/18`, `0` Leaks) & NexaCore Retests Verified  
**Last Updated:** 2026-12-21  

---

## 1. Architecture Overview

PolicyLens AI uses a **decoupled client-server architecture** built around a **Retrieval-Augmented Generation (RAG)** pipeline.

### What is RAG? (Beginner-Friendly Summary)
Large Language Models (like Gemini) are great at reading and summarizing text, but they do not know your company's private policies—and if asked directly, they might guess. **RAG** solves this in two steps:
1. **Retrieve:** When an employee asks a question, we search our private company policy database (ChromaDB) for the top few paragraphs that are semantically closest to the question.
2. **Generate:** We hand *only* those retrieved paragraphs to Gemini and instruct it: *"Answer the question using only these paragraphs, cite the document and page number, and if the answer isn't here, say so."*

### High-Level System Architecture

```text
+-------------------------------------------------------------------+
|                     FRONTEND (React + Tailwind CSS)               |
|  - Policy Library Sidebar (Upload / List / Delete PDFs)           |
|  - Q&A Workspace (Chat, Starter Prompts, Citation Badges)         |
|  - Source Evidence Inspector (View retrieved excerpt & page #)    |
+---------------------------------+---------------------------------+
                                  | HTTP / REST JSON (fetch)
                                  v
+-------------------------------------------------------------------+
|                     BACKEND (Python + FastAPI)                    |
|  - REST Endpoints: /api/health, /api/documents/*, /api/chat       |
|  - Pydantic Request/Response Validation & Error Handling          |
+----------------+----------------------------------+---------------+
                 |                                  |
     [Ingestion Pipeline]                    [Query Pipeline]
                 |                                  |
                 v                                  v
+---------------------------------+  +------------------------------+
| 1. PyPDF: Extract text + page # |  | 1. Embed query (MiniLM)      |
| 2. LangChain: Split into chunks |  | 2. Search ChromaDB (Top-K)   |
| 3. Sentence Transformers: Embed |  | 3. Relevance Threshold Gate  |
| 4. ChromaDB: Store vectors +    |  | 4. LangChain Prompt +        |
|    metadata (doc, page, chunk)  |  |    Gemini API Synthesis      |
+----------------+----------------+  +--------------+---------------+
                 |                                  |
                 +----------------+-----------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|               PERSISTENT VECTOR STORE (ChromaDB)                  |
|         Local disk storage with vector embeddings & metadata      |
+-------------------------------------------------------------------+
```

---

## 2. Technology Stack & Rationale

| Layer | Technology | Why It Was Chosen |
| :--- | :--- | :--- |
| **Frontend** | **React 19 + Vite + TypeScript + Tailwind CSS v4 + React Router** | Component-driven SPA with utility-first enterprise styling, client-side routing (`/` Overview, `/library` Policy Library), and Vite `/api` dev/preview proxy to FastAPI. |
| **Icons** | **Lucide React** | Clean, consistent SVG iconography suited for enterprise SaaS interfaces. |
| **Backend API** | **Python + FastAPI** | High-performance Python web framework with automatic OpenAPI/Swagger docs, async support, and strict Pydantic data validation. |
| **RAG Framework** | **LangChain** | Standardized abstractions for text splitting (`RecursiveCharacterTextSplitter`), prompt templates, and connecting vector stores to LLMs. |
| **LLM** | **Google Gemini API** (`gemini-3.5-flash-lite`) | Fast, low-latency supported Gemini model (`langchain-google-genai` + `google-genai`) with native Pydantic structured output; replaced `gemini-2.5-flash` which returned `404 NOT_FOUND` for new keys. |
| **Embeddings** | **Sentence Transformers** (`all-MiniLM-L6-v2`) | Lightweight, fast, open-source embedding model that runs locally on CPU—zero external embedding API cost and fast semantic indexing. |
| **Vector Database** | **ChromaDB** | Developer-friendly, persistent vector database with rich metadata filtering (by `doc_id`, `filename`, `page`), ideal for local & mid-scale RAG. |
| **PDF Processing** | **PyPDF** (`pypdf`) | Reliable, pure-Python library for extracting text page by page while preserving exact page numbers for citations. |

---

## 3. Core Data Flows

### 3.1 Flow A: Document Ingestion Pipeline (`POST /api/documents/upload`)

1. **Upload & Validation:** The React UI sends a `multipart/form-data` request containing a `.pdf` file. FastAPI validates the file extension, MIME type, and maximum file size (e.g., 20 MB).
2. **File Storage & ID Assignment:** A unique `doc_id` (UUID) is generated, and the PDF metadata record is initialized.
3. **Page-by-Page Extraction (PyPDF):** `PdfReader` iterates through every page (`1..N`), extracting text and discarding blank pages. If zero readable text is found across all pages, FastAPI returns a `400 Bad Request` warning that scanned/image-only PDFs are unsupported.
4. **Text Chunking (LangChain):** Each page's text is split using `RecursiveCharacterTextSplitter`:
   - `chunk_size`: `900` characters
   - `chunk_overlap`: `150` characters
   - Each chunk preserves metadata: `chunk_id` (`{doc_id}_p{page_number}_c{chunk_index}`), `doc_id`, `document_name`, `page_number`, `chunk_index`, `global_chunk_index`, and `char_count`.
5. **Embedding & Vector Persistence (Stage 2A — Implemented):**
   - `VectorStoreService` (`vector_store.py`) loads `sentence-transformers/all-MiniLM-L6-v2` once (via `@lru_cache`) and encodes chunk texts with `normalize_embeddings=True` (384-dimensional unit vectors).
   - Vectors, raw chunk text, and citation metadata are stored in persistent ChromaDB (`backend/chroma_db`, collection `technova_policies`) configured with `hnsw:space="cosine"`.
   - **Duplicate Prevention & Sync:** `index_chunks()` checks existing `chunk_id`s per `doc_id` before embedding so restarts never create duplicates; `POST /api/documents/upload` rejects duplicate filenames with `409 Conflict`; `DELETE /api/documents/{doc_id}` deletes matching vectors from ChromaDB atomically alongside local registry/chunk files.
6. **Response:** FastAPI returns the document summary (`doc_id`, `document_name`, `page_count`, `chunk_count`, `uploaded_at`) plus sample chunks.

### 3.2 Flow B: Question Answering Pipeline (`POST /api/chat`)

1. **Greeting Short-Circuit & Injection Validation:** FastAPI validates `{ "question": "...", "top_k": 8, "doc_id": optional_filter }`. Standalone greetings/thanks/farewells (`detect_greeting()`) return immediately in `< 5 ms` (`refusal_reason="conversational_greeting"`) with zero ChromaDB or Gemini calls. Overt instruction-override, prompt-exfiltration, or XML delimiter-spoofing attempts are blocked (`refusal_reason="prompt_injection_blocked"`).
2. **Empty Index Check:** If ChromaDB has 0 indexed chunks, immediately return a clear fallback (`refusal_reason="empty_knowledge_base"`).
3. **Semantic Retrieval (`k=8` Provisional Default) & General Normalization:** `normalize_query_for_retrieval()` repairs genuine spelling typos against the live indexed PDF vocabulary (avoiding drift on ordinary English words) and expands general English shorthand/synonyms (`wfh`, `pto`, `rollover`, `doctor note`, etc.). `retrieve_for_query()` executes dual-query semantic search (`original` + `normalized`) over ChromaDB (`candidate_k=max(top_k*3, 24)`) with a capped discriminative lexical reranking bonus (`<= +0.12`).
4. **Empirically Calibrated Relevance Gate (`RELEVANCE_THRESHOLD = 0.42`) & Sentence-Level Max-Sim:**
   - When chunk-level Top-1 cosine similarity falls in `[0.28, 0.42)` due to multi-rule chunk dilution, `evaluate_relevance()` computes authentic MiniLM cosine similarity against individual unwrapped sentences/clauses inside the top-5 retrieved chunks (keeping `0.42` unchanged). Out-of-scope queries remain `< 0.42` and short-circuit (`refusal_reason="below_relevance_threshold"`).
   - Secondary chunks below `CHUNK_MIN_SIMILARITY = 0.24` are trimmed from prompt context.
5. **Grounded Synthesis & Ambiguity Handling (Cached LangChain + Gemini Chain):**
   - Retrieved chunks are sanitized (`escape_xml_delimiters`) inside `<policy_chunk>` XML tags alongside `<employee_question>`.
   - A cached `ChatGoogleGenerativeAI` structured chain (`gemini-3.5-flash-lite`, `timeout=20.0s`, `max_retries=2`) returns `LLMRAGOutput` (`answered`, `answer`, `cited_chunk_ids`, `clarification_needed`, `clarifying_questions`), summarizing multi-policy options and offering clickable follow-ups for underspecified questions (`EVAL-35`).
6. **Post-Generation Citation & Claim Verification:**
   - Every ID in `cited_chunk_ids` and inline `[Document.pdf, p. N]` marker is verified against retrieved ChromaDB chunks (`validate_citations` + inline verification). Unverified claims or hallucinated IDs fail closed (`grounded=false`, `citations=[]`).

---

## 4. API Design (REST Contract)

### 4.1 `GET /api/health`
Checks backend readiness, ChromaDB connectivity, and whether `GEMINI_API_KEY` is configured.
```json
{
  "status": "ok",
  "vector_store": "connected",
  "document_count": 3,
  "chunk_count": 142
}
```

### 4.2 `GET /api/documents`
Lists all indexed policy documents.
```json
{
  "documents": [
    {
      "doc_id": "a1b2c3d4-...",
      "filename": "Employee_Handbook_2026.pdf",
      "page_count": 24,
      "chunk_count": 68,
      "uploaded_at": "2026-12-16T10:15:00Z"
    }
  ]
}
```

### 4.3 `POST /api/documents/upload`
Accepts `multipart/form-data` with field `file` (PDF). Validates `.pdf` extension, `%PDF-` header, and max size, then returns the newly indexed document record and sample chunks (`201 Created`).

### 4.3b `GET /api/documents/{doc_id}/chunks`
Returns all extracted chunks and preserved citation metadata (`chunk_id`, `doc_id`, `document_name`, `page_number`, `chunk_index`, `global_chunk_index`, `char_count`, `text`) for inspection and debugging.

### 4.4 `DELETE /api/documents/{doc_id}`
Deletes all vector chunks matching `doc_id` from ChromaDB and removes the document's registry and chunk files.
```json
{
  "status": "deleted",
  "doc_id": "a1b2c3d4-...",
  "document_name": "Custom_Policy.pdf"
}
```

### 4.4b `POST /api/search` (Stage 2A — Implemented)
Performs semantic search over ChromaDB using cosine similarity (`similarity = 1.0 - distance`), with optional `doc_id` filtering.
```json
{
  "query": "How many floating holidays do full-time employees receive each year?",
  "top_k": 3,
  "doc_id": null
}
```
*Design Note from Stage 2A Verification:* Across 12 benchmark policy questions, `11/12` retrieved the exact target document and page at Top-1 (cosine similarity `0.50`–`0.81`) and `12/12` retrieved it within Top-3 (`top_k=5` in production RAG ensures cross-policy questions such as remote equipment return always include the authoritative policy chunk).

### 4.5 `POST /api/chat` (Stage 2B — Implemented)
Processes an employee policy question through the guarded RAG pipeline.

**Request:**
```json
{
  "question": "How many weeks of paid parental leave are offered?",
  "top_k": 5,
  "doc_id": null
}
```

**Response (Grounded Answer):**
```json
{
  "question": "How many weeks of paid parental leave are offered?",
  "answer": "TechNova Solutions provides 16 weeks of 100% paid Parental Leave for primary caregivers and 8 weeks for secondary caregivers [TechNova_Leave_Policy.pdf, p. 2].",
  "grounded": true,
  "refusal_reason": null,
  "model": "gemini-3.5-flash-lite",
  "top_similarity": 0.7763,
  "relevance_threshold": 0.42,
  "response_time_ms": 1480,
  "retrieved_chunks_count": 5,
  "citations": [
    {
      "chunk_id": "aed389fa-1b61-5bd5-89ff-9a533ce0bb4b_p2_c1",
      "doc_id": "aed389fa-1b61-5bd5-89ff-9a533ce0bb4b",
      "document_name": "TechNova_Leave_Policy.pdf",
      "page_number": 2,
      "supporting_text": "5. Parental, Adoption, and Bereavement Leave...",
      "similarity_score": 0.7763
    }
  ]
}
```

**Response (Unsupported / Out-of-Scope Question):**
```json
{
  "question": "What is TechNova Solutions' stock ticker symbol?",
  "answer": "I could not find sufficient information in the uploaded company policy documents to answer that question. Please verify with People Operations / HR or upload the relevant policy PDF.",
  "grounded": false,
  "refusal_reason": "below_relevance_threshold",
  "model": "gemini-3.5-flash-lite",
  "top_similarity": 0.4009,
  "relevance_threshold": 0.42,
  "response_time_ms": 26,
  "retrieved_chunks_count": 5,
  "citations": []
}
```

---

## 5. Anti-Hallucination Strategy (Defense in Depth)

To satisfy the requirement *"avoid generating unsupported answers"*, PolicyLens AI enforces five protective layers:

1. **Prompt Injection Guardrail:** Blocks instruction-override and system-prompt-exfiltration patterns before retrieval; isolates chunks and questions inside XML delimiters.
2. **Empirically Calibrated Relevance Threshold (`0.42`):** Short-circuits unrelated queries before invoking Gemini, while `CHUNK_MIN_SIMILARITY = 0.30` strips noisy tail chunks.
3. **Strict Grounding System Prompt:** Instructs Gemini to answer solely from `<retrieved_policy_context>`, correct false premises with exact policy numbers when the topic is covered, and set `answered=false` when insufficient context exists.
4. **Structured Citation Verification:** Every returned `chunk_id` is verified against the actual retrieved ChromaDB chunks; hallucinated IDs are discarded and answers without valid citations fail closed.
5. **Graceful Error Boundaries:** Missing API keys (`503`), auth failures (`502`), rate limits (`429`), and timeouts (`504`) return clear JSON errors without exposing secrets.

---

## 6. Planned Project Directory Structure

```text
policylens-ai/
├── docs/
│   ├── PRD.md                    # Product Requirements Document
│   ├── TECHNICAL_DESIGN.md       # System Architecture & API Contract
│   └── DEVELOPMENT_PLAN.md       # Stage-by-stage roadmap & progress tracker
├── backend/
│   ├── app/
│   │   ├── main.py                # FastAPI app entrypoint, CORS & lifespan
│   │   ├── config.py              # Environment settings via pydantic-settings
│   │   ├── schemas.py             # Pydantic request/response models
│   │   ├── api/
│   │   │   ├── auth.py            # /api/auth/status, /setup, /login (admin Bearer tokens)
│   │   │   ├── health.py          # /api/health route (vector count, default_top_k, config booleans)
│   │   │   ├── documents.py       # /api/documents routes (admin-protected upload/delete, list, chunks)
│   │   │   ├── search.py          # /api/search route (rate-limited cosine search)
│   │   │   ├── chat.py            # /api/chat route (greetings, clarifying Qs, guarded RAG)
│   │   │   └── evaluation.py      # /api/evaluation/* routes (admin-protected runs/sweeps, export)
│   │   └── services/
│   │       ├── auth_service.py    # Passcode hashing, HMAC-SHA256 Bearer tokens, first-run setup
│   │       ├── rate_limiter.py    # Sliding-window IP rate limiter (429 + Retry-After)
│   │       ├── pdf_processor.py   # Security header/active-tag validation, PyPDF extraction & chunking
│   │       ├── document_store.py  # Registry, chunk store & ChromaDB sync
│   │       ├── vector_store.py    # Sentence Transformers + ChromaDB manager
│   │       ├── rag_service.py     # Greetings, injection defense, cached Gemini chain, claim citations
│   │       └── evaluation_service.py # 56-question evaluator, Top-K/threshold sweep, mocked vs live runner, CSV/JSON export
│   ├── chroma_db/                 # Persistent ChromaDB vector store (gitignored)
│   ├── data/
│   │   ├── policies/              # 6 TechNova Solutions sample policy PDFs
│   │   ├── evaluation/            # eval_dataset_56.json + saved runs/ artifacts (latest_live, latest_mocked, latest_retrieval_study)
│   │   ├── processed/             # Extracted chunk JSONs (gitignored)
│   │   └── uploads/               # User-uploaded PDFs (gitignored)
│   ├── scripts/
│   │   ├── generate_sample_pdfs.py # Generates the 6 TechNova Solutions PDFs
│   │   ├── verify_retrieval.py     # Verifies 12-question ChromaDB retrieval
│   │   ├── evaluate_rag_live.py    # Evaluates 22 questions on live Gemini API (Stage 2B)
│   │   └── run_stage4_evaluation.py # Stage 4/5 CLI runner (--live quick_14|full_56|none, --top-k 8)
│   ├── tests/                     # Pytest suite (39 unit, security & integration tests passing)
│   ├── requirements.txt           # Pinned Python dependencies
│   └── .env.example               # Backend environment template (.env stays gitignored)
├── .vscode/                       # Standalone Windows/macOS/Linux tasks, launch debugger & Python settings
├── src/                          # Root Vite + React + TypeScript frontend (Stages 3A–5)
│   ├── context/
│   │   ├── AuthContext.tsx       # Strictly in-memory admin Bearer session state (zero storage persistence)
│   │   ├── ThemeContext.tsx      # Persistent Light/Dark/System theme state & prefers-color-scheme sync
│   │   └── SettingsContext.tsx   # Persistent Top-K (Top-8 default), autoExpandCitations, showSimilarityScores
│   ├── components/
│   │   ├── auth/                 # AdminAccessBar, AdminUnlockModal
│   │   ├── assistant/            # ChatWelcome, ChatTurnCard (greetings & follow-ups), CitationCard, CitationInspectorPanel, LocalHistoryPanel
│   │   ├── evaluation/           # EvalCharts (Top-K, Threshold Sweep, Category), LiveEvalConfirmModal, EvalCaseDetailModal
│   │   ├── layout/               # AppLayout.tsx (skip link, theme switcher), Sidebar.tsx (collapsible + mobile drawer)
│   │   ├── library/              # PdfUploadZone.tsx, DocumentDetailsDrawer.tsx
│   │   └── ui/                   # Button, Card, AlertBanner, EmptyState, ConfirmModal, Skeleton, Tooltip
│   ├── pages/
│   │   ├── OverviewPage.tsx      # Real backend KPIs, system health & policy summary
│   │   ├── AssistantPage.tsx     # Single-turn RAG Q&A (live Top-K), localStorage history & Citation Inspector
│   │   ├── PolicyLibraryPage.tsx # Upload, search, filter, inspect chunks & delete PDFs
│   │   ├── EvaluationPage.tsx    # Stage 4 Evaluation Dashboard (Live vs Mocked, Top-K & 0.42 sweep, CSV/JSON export)
│   │   └── SettingsPage.tsx      # Theme selector, RAG/citation preferences, local storage clear & backend runtime
│   ├── services/api.ts           # Centralized REST client (/api/health, /api/documents, /api/chat, /api/evaluation/*)
│   ├── types/
│   │   ├── api.ts                # TypeScript interfaces matching FastAPI Pydantic schemas
│   │   └── chat.ts               # Local single-turn session & error types
│   ├── utils/
│   │   ├── chatStorage.ts        # Safe localStorage session storage + clearLocalChatSessions()
│   │   └── format.ts             # Byte & UTC date formatting helpers
│   ├── App.tsx                   # ThemeProvider + SettingsProvider + React Router routes
│   └── index.css                 # Tailwind v4 (@custom-variant dark), Inter / JetBrains Mono & reduced-motion rules
├── index.html                    # Pre-paint theme bootstrap script, title, meta tags & Google Fonts
├── package.json                  # React 19, Express, tsx, Vite, Tailwind v4 (dev/start -> server.ts)
├── server.ts                     # Express + Vite middleware (:3000), FastAPI (:8001) supervisor & /api proxy
├── vite.config.ts                # Vite /api proxy -> :8001 (AI Studio hosted) or :8000 (local Windows)
└── README.md                     # Project overview, Windows PowerShell setup & Stage 4 benchmark summary
```

---

## 7. Stage 3A–3C UI & Dual-Theme Design Decisions

- **Palette, Dual-Theme & Zero-FOUC:** Light mode uses crisp slate-50/white surfaces; dark mode uses calibrated slate-950/slate-900 surfaces paired via Tailwind v4 `@custom-variant dark (&:where(.dark, .dark *));` without CSS color-inversion hacks. An inline `<script>` in `index.html` applies the `.dark` class from `policylens.theme.v1` before React mounts to prevent flash of unstyled content.
- **Anti-Clutter Enterprise Rules:** Avoided decorative gradients, pulsing status dots, thick left accent borders, oversized hero cards, and pill spam for static metadata.
- **Functional Settings (Zero Fake Controls):**
  - **Appearance (`ThemeContext`):** `Light` / `Dark` / `System` selector in `SettingsPage` plus a compact cycle toggle in the top bar.
  - **RAG & Citation Preferences (`SettingsContext`):** `Top-K` selector (`3`, `5`, `8`, `10`) is sent live to `POST /api/chat`; `Auto-expand citation excerpts` controls initial expansion on `CitationCard`; `Show cosine similarity scores` toggles match percentages and raw scores across citation cards and `CitationInspectorPanel`; **Reset Defaults** restores defaults atomically.
  - **Local Browser Storage & Backend Runtime:** Displays live local chat session count with a `ConfirmModal`-backed **Clear Chat History** action alongside read-only backend runtime values (`embedding_model`, `gemini_model`, `relevance_threshold`, server-side `GEMINI_API_KEY` status).
- **Accessibility & Responsive Polish:** Added a keyboard skip-to-content link, `Escape` dismissal across modals/drawers/mobile sidebar, accessible `Tooltip` component (`top`, `bottom`, `left`, `right`, `top-end`, `bottom-end`) with viewport-safe alignment, `prefers-reduced-motion` CSS rules, and crisp `focus-visible` indigo rings.
- **Local Chat History vs. Single-Turn Memory:** Browser `localStorage` (`policylens.stage3b.local_chat_history.v1`) stores past questions and answers for reference across reloads, while the UI explicitly informs users that `POST /api/chat` runs in **Single-Turn Mode**.

---

## 8. Stage 4 Evaluation Architecture, Empirical Results & Limitations

### 8.1 Stage 4 Evaluation API & Cost-Control Design
- **`GET /api/evaluation/overview`** & **`GET /api/evaluation/dataset`**: Loads dataset metadata, category counts, and saved `latest_live`, `latest_mocked`, `latest_retrieval_study`, and `run_history`.
- **`POST /api/evaluation/retrieval-analysis`**: Deterministically measures ChromaDB `Top-K` (`3, 5, 8, 10`) and sweeps cosine similarity thresholds (`0.30`–`0.50`) across all `56` questions at zero LLM cost.
- **`POST /api/evaluation/run`**: Runs `mode="mocked"` (`_deterministic_mock_llm`, `is_live_llm=false`) or `mode="live_gemini"` (`is_live_llm=true`) across `quick_14` or `full_56`. Requires explicit `confirmed=true` (enforced with HTTP `400` in FastAPI and gated behind `LiveEvalConfirmModal` in React). Includes 3-attempt transient backoff (`1.5s`, `3.0s`) and `0.5s` pacing between live Gemini calls.
- **`GET /api/evaluation/runs/{run_id}`** & **`GET /api/evaluation/runs/{run_id}/export?format=csv|json`**: Retrieves saved run history entries and exports structured audit spreadsheets/JSON.

### 8.2 Actual Empirical Results (2026-12-16)
1. **Top-K Retrieval Comparison (All 56 Questions — 44 Answerable / 8 Cross-Document):**
   - `Top-3`: Exact Doc+Page Hit `100.0%` · Cross-Doc Full Recall `6/8 (75.0%)` · MRR `0.966` · Avg `27.2 ms`
   - `Top-5`: Exact Doc+Page Hit `100.0%` · Cross-Doc Full Recall `6/8 (75.0%)` · MRR `0.966` · Avg `29.6 ms`
   - **`Top-8` (Optimal Recall)**: Exact Doc+Page Hit `100.0%` · Cross-Doc Full Recall **`8/8 (100.0%)`** · MRR `0.966` · Avg `30.0 ms`
   - `Top-10`: Exact Doc+Page Hit `100.0%` · Cross-Doc Full Recall `8/8 (100.0%)` · MRR `0.966` · Avg `38.8 ms`
   - *Key Finding:* Single-document retrieval reaches `100%` by `Top-3`, whereas queries spanning two PDFs require `Top-8` (`100%` cross-doc recall) so chunks from PDF A do not crowd out PDF B.

2. **Re-Evaluation of `RELEVANCE_THRESHOLD = 0.42` (All 56 Questions):**
   - `0.30`: TPR `100.0%` (FN=`0`), TNR `25.0%` (FP=`9`), BalAcc `62.5%`, F1 `0.907`
   - `0.38`: TPR `97.7%` (FN=`1`), TNR `41.7%` (FP=`7`), BalAcc `69.7%`, F1 `0.915`
   - **`0.42` (Configured Peak F1)**: TPR `97.7%` (FN=`1`), TNR `66.7%` (FP=`4`), BalAcc `82.2%`, **F1 `0.945`**
   - `0.46` (Max Gate-Only BalAcc): TPR `90.9%` (FN=`4`), TNR `75.0%` (FP=`3`), BalAcc `83.0%`, F1 `0.919`
   - *Key Finding:* Keeping `0.42` remains optimal in the two-layer pipeline: it achieves peak gate F1 (`0.945`) with only 1 borderline false rejection (`EVAL-23` at `0.3114`), while the 4 HR-adjacent negative queries (`0.4494`–`0.5684`) are safely rejected by Gemini's Layer-2 grounding guardrail (**100.0% end-to-end Refusal Accuracy** in live runs).

3. **Live Gemini (`quick_14`) vs. Mocked Baseline (`full_56`) — Stage 4 vs. Stage 5 Comparison:**
   - **Stage 4 Mocked Baseline (`mock_01a9d9d4`, `56q`, `Top-8`):** Overall `48.2%` · Answer `48.2%` · Citation `97.7%` · Refusal `66.7%` · Avg `29 ms`.
   - **Stage 5 Mocked Baseline (`mock_d01c867b`, `56q`, `Top-8`):** Overall `48.2%` · Answer `48.2%` · Citation `97.7%` · Refusal `66.7%` · Avg `27 ms`.
   - **Stage 4 Live Gemini (`live_c199e5b9`, `quick_14`, `Top-8`, `gemini-3.5-flash-lite`):** Overall `92.9%` (`13/14`) · Answer `92.9%` · Retrieval `100.0%` · Citation `90.0%` · Faithfulness `100.0%` · Refusal `100.0%` · Avg `2821 ms` (LLM calls `3941 ms`). Failed case: `EVAL-35` (*"What is the notice period?"* refused via `insufficient_context`).
   - **Stage 5 Live Gemini (`live_a6f8f289`, `quick_14`, `Top-8`, `gemini-3.5-flash-lite`):** **Overall `100.0%` (`14/14`)** · **Answer `100.0%`** · **Retrieval `100.0%`** · **Citation `100.0%`** · **Faithfulness `100.0%`** · **Refusal `100.0%`** · **Avg `2525 ms` (LLM calls `3526 ms`, `-10.5%` latency)**. `EVAL-35` now passes cleanly with verified multi-policy citations and clickable clarifying follow-ups.

4. **Automated & Browser Verification (2026-12-19):**
   - **Backend (`pytest`):** `51 passed` (includes Stage 5 security tests, Stage 6A.1 robustness tests, and 11 new Stage 6A.2 independent audit regression tests in `test_audit_stage6a2.py`).
   - **Stage 6A.1 Robustness Suite (`rob_baseline_2f26c7` -> `rob_improved_8acc60` -> `rob_unseen_669a24`, preserved as `stage6a1_*.json`):**
     - `180q` Retrieval Hit Rate: `96.7%` (`35` false-refusal risks) -> **`100.0%` (`0` risks)**
     - `60q` Live Answer Correctness: `83.3%` (`50/60`) -> **`100.0%` (`60/60`)** · Unseen `60q`: **`100.0%` (`60/60`, `1908 ms` avg)**
     - Paraphrase Group Consistency: `10.0%` (`1/10`) -> **`100.0%` (`10/10`)** · Unseen `60q`: **`100.0%` (`12/12`)**
     - Citation Accuracy: `85.0%` -> **`100.0%`** · Live False Refusals: `9/60 -> 0/60` · Hallucinations: `1/60 -> 0/60` · Edge Cases: `7/12 -> 12/12`
   - **Stage 6A.2 Hardened Retest (`rob_improved_725039` / `rob_unseen_b64111`, pure verifier overhead `7.04 ms/answer`):**
     - `180q` Retrieval Sweep: **`100.0%` (`180/180`, `0` risks)**
     - `60q` Live (`rob_improved_725039`): Answer `96.7%` (`58/60`), Group `90.0%` (`9/10`, Mean Agree `96.7%`), Citation `98.3%`, Hallucinations **`0/60`**, Edge `10/12`, Avg **`1343 ms`** (2 verifier FPs — `"16 days ago"` and `"workdays"` — fixed and re-verified live `grounded=True`).
     - `60q` Unseen (`rob_unseen_b64111`): Answer **`98.3%` (`59/60`)**, Group **`91.7%` (`11/12`, Mean Agree `98.3%`)**, Citation **`98.3%`**, Hallucinations **`0/60`**, Avg **`1305 ms`**.
   - **Stage 6A.3 Unseen Document Generalization (`NexaCore Technologies`, `gen_nc_20261219_115542`):**
     - Frozen `60q` baseline (`12` docs / `54` vectors, untouched RAG): **`44/60` (`73.3%`)** automated / **`48/60` (`80.0%`)** manual exact (**`50/60`**, `83.3%` incl. 2 partial omissions), **`98.2%`** retrieval, **`81.5%`** citation, **`100.0%` (`6/6`)** OOS refusal, **`4/4` (`100.0%`)** paraphrase groups, **`0` hallucinations**, **`1` cross-company citation leak** (`NC-MIS-01`), **`1110.8 ms`** avg latency.
     - Conflict/scoping (`10` live): company-named `2/2` clean, `doc_id`-scoped `2/4` clean (parental leave `%` bug affected both companies), unscoped ambiguous `1` compared both / `1` silent single-company (`2 hrs` vs `1 hr`) / `2` refused.
     - Lifecycle verified (`401` unauth upload/delete, `409` dup, cold restart `12/54`, single-doc delete `11/49` -> live `/api/chat` refused Sabbatical, restored cleanly to `6` TechNova docs / `29` chunks / `29` vectors). Post-baseline fixed 3 general `claim_verifier.py` regex bugs (`%`, `.0x`, nearest `working`/`calendar` modifier); added `GET /api/evaluation/generalization`, `UnseenGeneralizationSection.tsx`, and `test_generalization_stage6a3.py` (`55/55` pytest).
   - **Stage 6A.4 Multi-Company Workspaces & Isolation (`ws-technova-default` + NexaCore):**
      - Persistent `workspace_store.py` (`backend/data/workspaces.json`) + `/api/workspaces` CRUD (`GET`, `POST`, `PATCH`, `DELETE`, `PATCH` enabled in CORS), `visibility` (`public_demo` vs `private`), workspace-scoped RBAC Bearer tokens, `401`/`403`/`400`/`404` server-side enforcement across every endpoint (never trusting frontend selection alone), default-workspace deletion protection, and cascading document/vector cleanup.
      - Generalization fixes: explicit adjacent chunk-boundary promotion (`rag_service.py`), safe deterministic arithmetic (`claim_verifier.py` — clock deltas, date intervals, `%` of user amounts, scenario deltas, `_NUMBER_TOKEN_RE` sentence-ending period fix, zero `eval()`), and evaluator word-boundary + negated forbidden-phrase matching (`run_generalization_eval.py`).
      - **Isolation Suite (`isolation_verification.json`):** **`18/18` passed, `0` cross-workspace leaks** (`ISO-01`..`10` offline auth/RBAC/validation/doc-scope; `ISO-11`..`18` live conflicting-policy chat & vector search).
      - **Retests:** Frozen `60q` (`gen_nc_6a4_60q_20261221_131023`): **`55/60` (`91.7%`)** auto / **`57/60` (`95.0%`)** manual exact (**`59/60`** incl. 2 partial), **`98.2%`** retrieval, **`98.2%`** citation, **`100.0%`** OOS refusal, **`4/4`** paraphrase groups, **`1`** false refusal (`NC-TYP-05`), **`0`** hallucinations, **`0`** leaks, `3104.5 ms` avg. Fresh unseen `20q` (`gen_nc_6a4_unseen20_20261221_131245`): **`18/20` (`90.0%`)**, **`100.0%`** retrieval, **`94.4%`** citation, **`100.0%`** OOS refusal, **`1`** false refusal (`NC-U-07`), **`0`** leaks, `2943.9 ms` avg.
      - **Backend (`pytest`):** **`60 passed, 0 failed`** (`test_workspaces_stage6a4.py` + all regressions).
    - **Frontend & Server Bundle:** `tsc --noEmit` + `vite build` + `esbuild dist/server.mjs` (`0` errors; HTTP/basePath/header proxy and protocol rejection verified).

### Known RAG & Runtime Limitations
1. **Single-Turn Conversations Only:** `POST /api/chat` evaluates each query independently without sending prior turns to Gemini. Browser `localStorage` chat history is strictly a client-side archive, not conversational memory.
2. **In-Memory Sliding-Window Rate Limiter:** Rate-limit buckets are stored per Python process memory (`rate_limiter.py`); multi-worker deployments should share counters via Redis.
3. **Rule-Based Answer & Faithfulness Checks:** `evaluation_service.py` grades answers deterministically via required fact groups, forbidden phrases, expected sources, and Stage 6A.2 `claim_verifier.py` claim checks. Stage 5 live regression used `quick_14` (`14/14`) and Stage 6A.1/6A.2 used the representative `60q` subset + `60q` unseen validation set + `12` edge cases (`full_56` live runs remain confirmation-gated).
4. **Text-Selectable PDFs Only:** PyPDF requires embedded text layers; scanned image-only PDFs return `422 Unprocessable Entity` until OCR support is added.
5. **Hosted Sandbox Port `8000` Reservation & Memory Ceiling:** In AI Studio's 4 GB Linux container, `/app/control-plane-api/control-plane-api` permanently owns port `8000`, so FastAPI runs on port `8001` behind `server.ts`. Running `pytest` or offline evaluation CLI scripts should stop background `uvicorn` sequentially so two ~1 GB PyTorch/SentenceTransformer processes do not overlap in RAM.
6. **External Corpus Vocabulary Drift & Strict Fail-Closed Boundaries:** Corpus-driven fuzzy typo repair only knows words present in indexed PDFs, and removing uncited same-page fallbacks intentionally refuses answers when a sentence splits across PDF chunk boundaries without citing the continuation chunk or when the LLM performs unstated clock-time subtraction (e.g., `9:22 - 9:00 = 22 min`).

---

## 9. Security & Configuration

- **Environment Variables:** All secrets and runtime knobs live in `backend/.env` (gitignored) or runtime server env vars, documented in `backend/.env.example`:
  - `GEMINI_API_KEY`: Server-side Google Gemini API key.
  - `ADMIN_PASSCODE` & `SESSION_SECRET`: Server-side admin passcode and HMAC signing secret (first-run setup claim supported when `ADMIN_PASSCODE` is unset).
  - `GEMINI_MODEL` (`gemini-3.5-flash-lite`), `GEMINI_TIMEOUT_SECONDS` (`20.0`), `GEMINI_MAX_RETRIES` (`2`).
  - `EMBEDDING_MODEL` (`sentence-transformers/all-MiniLM-L6-v2`), `CHROMA_PERSIST_DIR` (`./chroma_db`).
  - `DEFAULT_TOP_K` (`8`), `RELEVANCE_THRESHOLD` (`0.42`), `CHUNK_MIN_SIMILARITY` (`0.30`).
  - `ALLOWED_ORIGINS`: Explicit CORS allowlist (`http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173` + runtime `APP_URL`, disallowing `*`).
  - `RATE_LIMIT_CHAT_PER_MIN` (`30`), `RATE_LIMIT_ADMIN_PER_MIN` (`15`), `RATE_LIMIT_AUTH_PER_5MIN` (`10`).
- **Admin Auth & Client Isolation:** Protected routes (`POST /api/documents/upload`, `DELETE /api/documents/{doc_id}`, `POST /api/evaluation/retrieval-analysis`, `POST /api/evaluation/run`) require `Authorization: Bearer <token>`. React keeps the Bearer token strictly in memory (`AuthContext.tsx`) with zero `localStorage`/`sessionStorage` persistence, and `/api/auth/*` responses send `Cache-Control: no-store`.
- **Upload Safety & Headers:** Enforce `.pdf` extension, `%PDF-` header, trailer `%%EOF`, bounded 20 MB stream reading, rejection of encrypted PDFs and active-content markers (`/JavaScript`, `/JS`, `/OpenAction`, `/Launch`, `/EmbeddedFile`, `/RichMedia`), filename sanitization, and `X-Content-Type-Options: nosniff` + `Referrer-Policy` headers on all API responses.
