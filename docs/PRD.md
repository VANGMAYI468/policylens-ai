# Product Requirements Document (PRD)

**Project Name:** PolicyLens AI — AI Company Policy Assistant using RAG  
**Version:** 2.1 (Release-Readiness Hardened)  
**Status:** Release-Readiness Corrections Complete — Awaiting Final Approval Before GitHub Push / Deployment  
**Last Updated:** 2026-12-24  

---

## 1. Project Overview

**PolicyLens AI** is an enterprise-ready internal knowledge assistant powered by **Retrieval-Augmented Generation (RAG)**. It enables employees to ask natural-language questions about company policies (such as HR handbooks, PTO/leave rules, remote work guidelines, expense reimbursement, and IT security procedures) and receive accurate, plain-language answers backed by verifiable source citations.

Unlike generic AI chatbots that rely on broad pre-trained knowledge and risk inventing answers, PolicyLens AI retrieves relevant passages directly from the organization's uploaded PDF policy documents, cites the exact document name and page number, and explicitly declines to answer when the requested information is not present in the approved policy library.

---

## 2. Problem Statement

### The Employee & HR Pain Point
In growing and mid-to-large organizations, company policies are typically scattered across lengthy PDF handbooks, compliance manuals, and departmental memos. This creates three major friction points:

1. **Slow Information Discovery:** Employees waste time skimming 50+ page PDFs or using brittle keyword search (`Ctrl+F`) that fails when they don't know the exact terminology (e.g., searching "WFH" when the document says "Hybrid Work Arrangement").
2. **Repeated Interruptions for HR & Ops:** HR, Legal, and IT teams spend hours answering repetitive policy questions that are already documented.
3. **Trust & Hallucination Risk with Generic AI:** Pasting company questions into general-purpose AI tools is unsafe because generic LLMs have no knowledge of internal rules and may confidently fabricate ("hallucinate") policy details, creating compliance and legal risks.

### The Solution
PolicyLens AI bridges this gap with a grounded RAG workflow:
- **Semantic Search:** Understands employee intent, not just exact keywords.
- **Strict Grounding:** Answers are synthesized strictly from retrieved company PDF chunks.
- **Transparent Citations:** Every answer displays the supporting document(s), page numbers, and verbatim excerpts so employees can verify the policy themselves.
- **Safe Refusal:** If the policy documents do not cover a question, the assistant clearly states that the information is unavailable rather than guessing.

---

## 3. Objectives & Success Metrics

### Primary Objectives
1. **Accurate, Grounded Q&A:** Answer employee questions exclusively using uploaded company policy PDFs.
2. **Auditability via Citations:** Attach document name, page number, and source snippet to every policy response.
3. **Zero Unsupported Claims:** Enforce strict retrieval thresholds and prompt guardrails so out-of-scope or unsupported questions receive a clear fallback response.
4. **Enterprise-Grade User Experience:** Deliver a clean, responsive, intuitive web interface suitable for both everyday employee queries and policy document administration.
5. **Maintainable, Resume-Worthy Engineering:** Follow clean modular architecture, typed API contracts, automated tests, and thorough stage-by-stage documentation.

### Key Success Metrics (Targets)
| Metric | Target | How It Is Verified |
| :--- | :--- | :--- |
| **Citation Completeness** | 100% of grounded answers include >= 1 valid source citation | Automated API tests & manual QA |
| **Hallucination Avoidance** | 0 fabricated policy claims on out-of-scope test queries | Adversarial test suite (questions outside uploaded PDFs) |
| **PDF Ingestion Reliability** | Clean text & page metadata extraction for multi-page policy PDFs | Ingestion pipeline tests with sample handbooks |
| **Query Response Time** | < 3–4 seconds typical end-to-end latency | Backend timing logs & UI responsiveness checks |

---

## 4. Target Users & Personas

### Persona 1: Employee (Primary End User)
- **Example:** Software Engineer, Sales Manager, or New Hire.
- **Goal:** Get an immediate, trustworthy answer to a question like *"How many days of parental leave do full-time employees get?"* or *"What is the meal allowance for domestic business travel?"*
- **Needs:** Fast search, plain-English summary, clickable/expandable proof from the official PDF, and confidence that the answer is up to date.

### Persona 2: Policy Administrator (HR / Operations)
- **Example:** HR Manager or Compliance Lead.
- **Goal:** Keep the AI assistant's knowledge base accurate by uploading new policy PDFs and removing outdated ones.
- **Needs:** Simple drag-and-drop PDF upload, visibility into indexed documents (page count, chunk count, upload date), and easy deletion/replacement of superseded policies.

---

## 5. Functional Requirements

Requirements are grouped by priority (`P0` = Must-Have for Core MVP, `P1` = High-Value Polish, `P2` = Future Enhancement).

### 5.1 Document Ingestion & Knowledge Base Management
- **[P0] Upload Policy PDFs:** Users/admins can upload one or more `.pdf` files via the web UI.
- **[P0] PDF Parsing & Metadata Extraction:** Extract text page by page using PyPDF while preserving `document_name` and `page_number` metadata for citations.
- **[P0] Chunking & Vector Indexing:** Split extracted text into overlapping semantic chunks, generate vector embeddings via Sentence Transformers, and persist them in ChromaDB.
- **[P0] View Indexed Documents:** Display a list of currently indexed policy documents with status and metadata (e.g., filename, page count, chunk count).
- **[P0] Delete Documents:** Allow removing a policy document so all associated vector chunks are purged from ChromaDB.
- **[P1] Duplicate / Validation Handling:** Reject non-PDF files, empty/unreadable PDFs (e.g., image-only scans without text), and overly large files with clear error messages.

### 5.2 Grounded Question Answering (RAG)
- **[P0] Natural Language Policy Chat:** Employees can ask single-turn policy questions in a clean Q&A workspace (`localStorage` retains browser session logs for reference without multi-turn LLM conversational memory).
- **[P0] Semantic Retrieval (`Top-8` Default):** Embed the user's question and retrieve the top-$K$ (`DEFAULT_TOP_K=8`, `RELEVANCE_THRESHOLD=0.42`) most relevant chunks from ChromaDB.
- **[P0] Grounded Answer Generation & Claim Verification:** Use LangChain + Gemini API (`gemini-3.5-flash-lite`) to synthesize structured output validated for claim-level grounding and inline `[Document.pdf, p. N]` + `chunk_id` citations.
- **[P0] Source Citations:** Return structured citation objects (`document_name`, `page_number`, `supporting_text`, `similarity_score`) and display expandable citation cards plus a right-side Citation Inspector.
- **[P0] Anti-Hallucination & Ambiguous Clarification Fallback:** Short-circuit low-similarity or prompt-injection queries cleanly, and handle ambiguous multi-policy questions (`EVAL-35`) with grounded summaries and clickable clarifying follow-up questions instead of unnecessary refusals.
- **[P1] Zero-Cost Conversational Greetings:** Handle standalone greetings/thanks/farewells (`Hi`, `Hello`, `Thank you`) deterministically (`< 5 ms`, zero ChromaDB or Gemini API calls) with clickable suggested policy prompts.
- **[P1] Suggested Starter Questions:** Provide curated example prompts on the empty chat welcome screen so first-time users can immediately test the assistant.
- **[P1] Document Scope Filter:** Allow filtering a query to a specific policy document or searching across all uploaded policies.
- **[P1] Citation Evidence Inspector:** Right-side desktop inspector panel (and mobile slide-over drawer) displaying exact retrieved chunk text, `chunk_id`, `doc_id`, `page_number`, and cosine similarity score.

### 5.3 Enterprise UI, Themes & Accessibility
- **[P0] Clean Enterprise Layout:** Responsive multi-page workspace (Overview, AI Assistant, Policy Library, Evaluation, Settings) styled with Tailwind CSS v4.
- **[P0] Clear Status Feedback & Honest Disconnected States:** Loading indicators during PDF indexing and answer generation, actionable error states, and explicit `Unavailable` status displays across Overview, Policy Library, Evaluation, and Settings whenever the backend is unreachable (never displaying misleading `0` counts or offline mock data).
- **[P1] Light, Dark & System Themes:** Persistent `localStorage` theme switcher (`Light`, `Dark`, `System`) synced before first paint (no flash of unstyled content) and accessible via both the top bar and Settings.
- **[P1] Functional Workspace Settings:** Persistent Top-K retrieval control (`3`/`5`/`8`/`10` passed to `POST /api/chat`), citation auto-expand & similarity score visibility toggles, local chat history management, and live backend config inspection—with zero browser API key inputs.
- **[P1] Accessibility & Responsive Polish:** Skip-to-main-content link, high-contrast focus rings, `Escape` key dismissal on modals/drawers, accessible hover/focus tooltips, keyboard shortcuts (`Enter` send, `Shift+Enter` newline), and verified desktop/tablet/mobile layouts.

### 5.4 RAG Evaluation & Performance Analysis (Stage 4 — Implemented)
- **[P0] Independent 56-Question Benchmark Dataset:** Ground-truth evaluation set (`backend/data/evaluation/eval_dataset_56.json`) covering `44` answerable questions (`Direct`, `Rephrased`, `Cross-Document`, `Ambiguous`, `Misleading`) and `12` negative queries (`Out-of-Scope`, `Prompt-Injection`) with expected answers and source document/page references.
- **[P0] Multi-Dimensional Evaluation Metrics:** Measures real Answer Correctness, Retrieval Accuracy, Citation Accuracy, Numeric Faithfulness, Safe Refusal Accuracy, and End-to-End/LLM Latency across runs (`POST /api/evaluation/run`).
- **[P0] Zero-Cost Top-K & Threshold Analysis:** Deterministically compares `Top-K` (`3`, `5`, `8`, `10`) and sweeps candidate cosine similarity thresholds (`0.30`–`0.50`) around the `0.42` baseline at zero Gemini API cost (`POST /api/evaluation/retrieval-analysis`).
- **[P0] Live vs. Mocked Distinction & API Cost Control:** Clearly distinguishes verified Live Gemini runs (`is_live_llm=true`) from deterministic mocked baseline runs (`is_live_llm=false`), supports a stratified 14-question quick sample (`~10` Gemini calls) vs. 56-question full suite, and requires explicit UI and backend confirmation (`confirmed=true`) before invoking external Gemini API evaluations.
- **[P1] Audit Inspector & Report Export:** Filterable per-question pass/fail audit table with failure reason breakdown, citation inspector modal, and downloadable `CSV`/`JSON` reports (`/api/evaluation/runs/{run_id}/export`).
- **[P1] Real-World Question Robustness & Semantic Consistency (Stage 6A.1):** Evaluates `180` paraphrase queries (`30` core × `6` real-world phrasing styles across all 6 PDFs), `12` edge cases (`Ambiguous`, `Misleading`, `Unrelated`), and `60` fresh unseen validation variations with interactive Before vs. After vs. Unseen comparison and failed-case inspection in `/evaluation`.
- **[P0] Multi-Company Workspaces & Data Isolation (Stage 6A.4):** Persistent company workspaces with unique IDs, `private` default visibility (`public_demo` reserved for the two fictional demo workspaces: TechNova `6/29` and NexaCore `6/25`), header workspace selector, admin-controlled create/edit/delete management (preserving `ws-technova-default` as default demo and respecting intentional deletion on restart), strict server-side workspace isolation across documents, chunks, vectors, search, chat, citations, and evaluations (`18/18` isolation checks passed, `0` cross-workspace leaks), and explicit `shared_fictional_benchmark` labeling for shared benchmark reports.

---

## 6. Non-Functional Requirements

| Category | Requirement |
| :--- | :--- |
| **Security & Secrets** | Keep `GEMINI_API_KEY`, `ADMIN_PASSCODE`, and `SESSION_SECRET` strictly server-side. Protect PDF upload/deletion and evaluation run mutations with HMAC-SHA256 Bearer authentication (`ADMIN_PASSCODE` env or first-run setup), in-memory browser session tokens only, active-content PDF validation, sliding-window rate limits, explicit CORS origin allowlists, and `nosniff`/`no-store` headers. |
| **Accuracy & Safety** | Low LLM temperature (`0.0`–`0.2`), XML delimiter escaping, claim-level grounding checks, and fail-closed citation validation. |
| **Performance** | Cached SentenceTransformer embedding model and LangChain/Gemini structured chain; `< 5 ms` greeting short-circuit. |
| **Persistence** | ChromaDB stored on disk (`persist_directory`) so indexed policies and evaluation runs survive server restarts. |
| **Portability & Setup** | Standalone Windows + VS Code support (`.vscode/tasks.json`, `.vscode/launch.json`, port `8000` locally), hosted port `8001` isolation in `server.ts`, clear `.env.example`, pinned `requirements.txt` and `package.json`. |

---

## 7. Out of Scope (Initial Release)

To keep the project focused, reliable, and well-scoped, the following items are intentionally excluded from v1.0:
- Enterprise SSO / OAuth2, multi-user member accounts, member login/password storage, and member invitation/revocation workflows (the current release enforces admin passcode login via `/api/auth/login` alongside server-side verification for scoped `role: "member"` Bearer tokens, without user-account or invite management).
- OCR (Optical Character Recognition) for scanned image-based PDFs (v1 supports text-selectable PDFs via PyPDF).
- Connectors for external tools (Notion, Confluence, Google Drive, SharePoint).
- Multi-format uploads beyond PDF (e.g., `.docx`, `.xlsx`).

---

## 8. Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **LLM Hallucination** | Assistant gives wrong HR/compliance advice | Multi-layer guardrails: similarity threshold gate, strict grounding prompt, low temperature, and mandatory citation rendering. |
| **Chunk Boundary Loss** | Relevant policy rule split across two chunks | Use `RecursiveCharacterTextSplitter` with sensible chunk size (~800–1000 chars) and overlap (~150–200 chars). |
| **Scanned / Image PDFs** | PyPDF extracts empty text | Detect zero-text PDFs during upload and return a clear user-friendly validation message explaining text-based PDFs are required. |
| **Slow First Startup** | Downloading Sentence Transformers model on first run | Document initial model download in setup guide and load embedding model during FastAPI lifespan startup. |
