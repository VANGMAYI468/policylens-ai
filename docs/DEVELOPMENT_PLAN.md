# Development Plan & Progress Tracker

**Project Name:** PolicyLens AI — AI Company Policy Assistant using RAG  
**Last Updated:** 2026-12-24  
**Current Stage:** Release-Readiness Corrections Complete — Awaiting Final Approval Before GitHub Push / Deployment

---

## 1. Stage Overview & Progress Tracker

| Stage | Title | Status | Key Deliverables |
| :---: | :--- | :---: | :--- |
| **0** | **Project Planning & Documentation** | **Completed** | `docs/PRD.md`, `docs/TECHNICAL_DESIGN.md`, `docs/DEVELOPMENT_PLAN.md` |
| **1** | **Backend Foundation & PDF Ingestion** | **Completed** | FastAPI app, `requirements.txt`, `.env.example`, `.gitignore`, 6 TechNova PDFs, PyPDF extractor, LangChain chunker, citation metadata preservation, `pytest` suite (10/10 passing) |
| **2A** | **Embeddings & ChromaDB Vector Search** | **Completed** | `all-MiniLM-L6-v2` embeddings (384-d), persistent ChromaDB (`cosine`), duplicate prevention, upload/delete sync, `POST /api/search`, 12 retrieval cases verified, `pytest` suite (24/24 passing) |
| **2B** | **RAG Query Engine & Gemini Guardrails** | **Completed** | `gemini-3.5-flash-lite` via `langchain-google-genai`, calibrated `0.42` threshold, prompt-injection & citation validation, `POST /api/chat`, error handling (`503`/`502`/`429`/`504`), 28/28 unit tests + 22 live Gemini eval questions |
| **3A** | **Enterprise Frontend Shell & Policy Library UI** | **Completed** | React + Vite + Tailwind v4 + React Router + Lucide layout, collapsible sidebar, Overview dashboard, Policy Library (upload, search, source filter, chunk inspector drawer, delete modal), Settings/Evaluation markers, Vite `/api` proxy |
| **3B** | **Interactive AI Assistant UI & Citation Inspector** | **Completed** | Welcome prompts, multiline composer + doc filter, `POST /api/chat` integration, `localStorage` single-turn history, copy/retry, loading states, expandable citations, right-side Citation Inspector, error/refusal handling |
| **3C** | **Professional UI Refinement & Functional Settings** | **Completed** | Light/Dark/System themes (`ThemeContext` + pre-paint script), functional `SettingsPage` (`Top-K`, citation toggles, reset, local history clear), `Tooltip` component, skip link, keyboard `Escape` support, dual-theme/responsive QA |
| **4** | **RAG Evaluation Dashboard & Performance Analysis** | **Completed** | 56-question dataset, Top-K (`3,5,8,10`) & `0.42` threshold sweep, live vs mocked runners + confirmation gate, SVG charts, case inspector modal, CSV/JSON export, `server.ts` port `8001` supervision, `Unavailable` metric states, `README.md`, `32/32` pytest |
| **5** | **Final Testing, Security & Optimization** | **Completed** | Ambiguous clarification (`EVAL-35`), Top-8 provisional default (`0.42` threshold retained), `<5 ms` greetings, claim/inline citation checks, injection & PDF safety hardening, `ADMIN_PASSCODE` Bearer auth + rate limiting, cached Gemini chain (`-10.5%` avg latency), `.vscode/` Windows setup, `100%` (`14/14`) Stage 5 live eval (`live_a6f8f289`), `39/39` pytest, 5-page desktop & mobile QA |
| **6A** | **GitHub Repository & Export Preparation** | **Completed** | `.gitignore` hardening, `.env.example`, pinned `requirements.txt`, `README.md`, `docs/screenshots/`, Windows VS Code export guide |
| **6A.1** | **Question Robustness & Semantic Consistency** | **Completed** | `180q` paraphrase + `12` edge + `60q` unseen datasets, corpus typo repair, synonym/shorthand normalization, dual-query + lexical reranking, sentence-level max-sim rescue (`0.42` preserved), `QuestionRobustnessSection` UI, `100%` (`60/60`) improved & unseen live validation, `40/40` pytest |
| **6A.2** | **Independent Audit Corrections** | **Completed** | `claim_verifier.py`, uncited fallback removal, `html.escape` metadata+text, `dist/server.mjs` (`Node >=20`), `node:https` SNI proxy, `51/51` pytest |
| **6A.3** | **Unseen Document Generalization** | **Completed** | `6` NexaCore PDFs, frozen `60q` baseline (`44/60` auto, `48/60` exact / `50/60` incl. partial manual), `10` conflict tests, delete/cleanup + TechNova restore, `3` general `claim_verifier` regex fixes, `UnseenGeneralizationSection` UI, `55/55` pytest |
| **6A.4** | **Multi-Company Workspaces & Isolation** | **Completed** | Persistent workspaces (`ws-technova-default` + NexaCore), `/api/workspaces` CRUD & RBAC, UI selector/modal, adjacent chunk promotion, safe deterministic arithmetic, evaluator boundary/negation fixes, `18/18` isolation (`0` leaks), `55/60` (`91.7%` auto / `95.0%` manual exact), `18/20` (`90.0%`) unseen, `60/60` pytest |
| **6A.5** | **Final Release Readiness Corrections** | **Completed** | Idempotent dual-demo bootstrap (`12` PDFs / `54` vectors) with deletion tombstones, `private` workspace default, shared vs private eval isolation + per-workspace history cap, production config warnings, `esbuild@^0.28.0` + `package-lock.json` (`npm ci`, `0` dev-omitted vulns), honest admin-only auth limitation, `62/62` pytest |
| **6B** | **GitHub Publication & Production Deployment** | Pending | Publish repo & deploy after user approval |

---

## 2. Detailed Stage Breakdown

### Stage 0: Project Planning & Documentation (Completed)
**Goal:** Establish clear product requirements, system architecture, API contracts, and a structured roadmap before writing code.
- [x] Define problem statement, user personas, objectives, and functional/non-functional requirements in `docs/PRD.md`.
- [x] Design decoupled React + FastAPI + LangChain + Gemini + Sentence Transformers + ChromaDB + PyPDF architecture in `docs/TECHNICAL_DESIGN.md`.
- [x] Create step-by-step roadmap and progress tracking template in `docs/DEVELOPMENT_PLAN.md`.
- [x] **Gate:** User reviewed and approved Stage 0 documentation before moving to Stage 1.

---

### Stage 1: Backend Foundation & PDF Ingestion Pipeline (Completed)
**Goal:** Build the FastAPI server, create six realistic TechNova Solutions policy PDFs, extract text with PyPDF, split into chunks with LangChain, and preserve full citation metadata (`document_name`, `page_number`, `chunk_id`). *(Embeddings, ChromaDB, and Gemini API are intentionally deferred to Stage 2.)*
- [x] Create `backend/` modular directory structure, `requirements.txt`, `.env.example`, and `.gitignore`.
- [x] Implement `config.py` and Pydantic schemas (`schemas.py`).
- [x] Create 6 multi-page TechNova Solutions policy PDFs (`backend/scripts/generate_sample_pdfs.py` -> `backend/data/policies/`).
- [x] Implement `pdf_processor.py` using `pypdf` for page-level text extraction and `RecursiveCharacterTextSplitter` for chunking (`chunk_size=900`, `chunk_overlap=150`) with `doc_id`, `document_name`, `page_number`, `chunk_index`, and `chunk_id`.
- [x] Implement Stage 1 local file/JSON store (`document_store.py`) and endpoints: `GET /api/health`, `GET /api/documents`, `POST /api/documents/upload`, `GET /api/documents/{doc_id}/chunks`, and `DELETE /api/documents/{doc_id}`.
- [x] Verify all 6 PDFs, extraction, chunking metadata, and FastAPI routes with `pytest` (`10 passed`).
- [x] Update `docs/DEVELOPMENT_PLAN.md` and `docs/TECHNICAL_DESIGN.md` with Stage 1 details.

---

### Stage 2A: Embeddings & Vector Database (Completed)
**Goal:** Generate 384-dimensional Sentence Transformer embeddings for all 29 chunks, store them in persistent ChromaDB with cosine similarity, prevent duplicates, synchronize uploads/deletions, and verify semantic retrieval. *(Gemini LLM integration and frontend remain deferred.)*
- [x] Integrate `sentence-transformers/all-MiniLM-L6-v2` with normalized embeddings (`normalize_embeddings=True`) and singleton caching in `vector_store.py`.
- [x] Configure persistent ChromaDB (`backend/chroma_db`, collection `technova_policies`) with `hnsw:space="cosine"`.
- [x] Embed and persist all 29 chunks from the 6 TechNova Solutions PDFs with full citation metadata (`chunk_id`, `doc_id`, `document_name`, `page_number`, `chunk_index`, `global_chunk_index`, `char_count`).
- [x] Prevent duplicate indexing (`doc_id` / `chunk_id` idempotency in ChromaDB + `409 Conflict` on duplicate filename upload) and synchronize `POST /api/documents/upload` and `DELETE /api/documents/{doc_id}` with ChromaDB.
- [x] Expose `POST /api/search` and update `GET /api/health` with `vector_count` and `embedding_model`.
- [x] Test retrieval across 12 employee policy questions (`11/12` Top-1 exact document+page hits, `12/12` Top-3 hits; `24/24` pytest cases passing).
- [x] Update `docs/DEVELOPMENT_PLAN.md` and `docs/TECHNICAL_DESIGN.md` with Stage 2A details.

---

### Stage 2B: RAG Query Engine & Anti-Hallucination Guardrails (Completed)
**Goal:** Connect ChromaDB retrieval to the Gemini API via LangChain with empirically calibrated thresholds, strict anti-hallucination guardrails, prompt injection protection, and verified source citations.
- [x] Empirically test 12 relevant (`0.4290`–`0.6651`) vs. 10 unrelated/out-of-scope (`0.0292`–`0.4102`) questions and calibrate `RELEVANCE_THRESHOLD=0.42`.
- [x] Implement `rag_service.py` using `langchain-google-genai` (`gemini-3.5-flash-lite`) with XML context delimiters, prompt-injection detection, structured Pydantic output, and fail-closed citation validation against ChromaDB chunks.
- [x] Expose `POST /api/chat` and update `GET /api/health` with graceful error handling (`503` missing key, `502` auth/upstream, `429` rate limit, `504` timeout).
- [x] Verify deterministic mocked tests (`test_rag_unit.py`, `28/28` total pytest tests passing) and live Gemini API evaluation (`evaluate_rag_live.py`, `22` questions: `95.5%` overall, `100%` refusal accuracy, `94.4%` grounded/citation accuracy).
- [x] Update `docs/DEVELOPMENT_PLAN.md` and `docs/TECHNICAL_DESIGN.md` with Stage 2B results.

---

### Stage 3A: Enterprise Frontend Foundation & Policy Library UI (Completed)
**Goal:** Build a minimal, responsive enterprise SaaS workspace with React, Vite, Tailwind CSS, React Router, and Lucide React, connected to live FastAPI health and document endpoints. *(The AI chat interface is intentionally deferred to Stage 3B.)*
- [x] Define TypeScript API types (`src/types/api.ts`) and centralized REST client (`src/services/api.ts`) with Vite `/api` proxy (`vite.config.ts`).
- [x] Build reusable UI primitives (`Button`, `Card`, `AlertBanner`, `EmptyState`, `ConfirmModal`, `Skeleton`) and `AppLayout` with collapsible desktop sidebar, mobile drawer, and 3-zone header.
- [x] Build `OverviewPage` displaying live backend document count, chunk count, ChromaDB vector count, system health, and indexed policies table.
- [x] Build `PolicyLibraryPage` with drag-and-drop `PdfUploadZone`, filename/ID search, source filter (`All`, `Sample`, `Uploaded`), `DocumentDetailsDrawer` chunk inspection, and `ConfirmModal` delete flow.
- [x] Build honest unfinished/read-only views for `AssistantPlaceholderPage` (Stage 3B), `EvaluationPlaceholderPage` (Stage 4), and `SettingsPage` (live read-only config, zero client API key inputs).
- [x] Verify TypeScript check (`tsc --noEmit`), Vite production build (`npm run build`), and backend test suite (`28 passed`).
- [x] Update project documentation (`docs/DEVELOPMENT_PLAN.md`, `docs/TECHNICAL_DESIGN.md`, `docs/PRD.md`) with UI design decisions and RAG limitations.

---

### Stage 3B: Interactive Q&A Workspace & Citation Inspector (Completed)
**Goal:** Deliver the interactive employee Q&A workspace connected to `POST /api/chat` with expandable citation cards, a right-side Citation Inspector, local browser history, and robust error/refusal handling.
- [x] Build `ChatWelcome` with 6 suggested TechNova policy questions and an explicit single-turn vs. local-history notice.
- [x] Build `AssistantPage` with multiline composer (`Enter` send, `Shift+Enter` newline), optional document scope filter, **New Chat**, and `localStorage` persistence (`chatStorage.ts`).
- [x] Build `ChatTurnCard` with clean user/AI bubbles, loading skeleton, **Copy** answer, **Retry** on both completed and errored turns, and clear refusal UI (`Unsupported / Refused`).
- [x] Build expandable `CitationCard` items (document name, page number, match percentage, supporting text) synced with a right-side `CitationInspectorPanel` on desktop and slide-over drawer on mobile/tablet.
- [x] Handle missing API keys (`503`), rate limits (`429`), upstream auth errors (`502`), client/gateway timeouts (`504`), and offline backend errors (`0`) gracefully.
- [x] Verify both Python backend (`28/28` pytest tests) and live frontend+backend workflow via `playwright-cli` at desktop (`1440x900`) and mobile (`390x844`) with 0 console errors.
- [x] Update `docs/PRD.md`, `docs/TECHNICAL_DESIGN.md`, and `docs/DEVELOPMENT_PLAN.md` after Stage 3B completion.

---

### Stage 3C: Professional UI Refinement & Functional Settings (Completed)
**Goal:** Elevate visual polish, dual-theme fidelity, responsive behavior, accessibility, and interactive Settings without breaking any Stage 1–3B functionality.
- [x] Implement `ThemeContext` (`Light`, `Dark`, `System`) with Tailwind v4 `@custom-variant dark`, `prefers-color-scheme` sync, `index.html` pre-paint script (zero FOUC), and consistent `dark:*` styling across every component and page.
- [x] Implement `SettingsContext` (`topK` live-wired to `POST /api/chat`, `autoExpandCitations`, `showSimilarityScores`) persisted in `localStorage`.
- [x] Upgrade `SettingsPage` with interactive Theme selector, Top-K selector (`3`/`5`/`8`/`10`), accessible `role="switch"` citation toggles, **Reset Defaults**, `ConfirmModal`-backed **Clear Chat History**, and live backend runtime refresh (zero browser API key inputs).
- [x] Add accessible `Tooltip` component (including edge-safe `bottom-end`/`top-end` alignment), skip-to-main-content link, `Escape` key dismissal on drawers/menus, `prefers-reduced-motion` support, and responsive mobile/tablet refinements.
- [x] Verify `tsc --noEmit`, `vite build`, `28/28` Python `pytest` tests, and live dual-theme Playwright QA across desktop (`1440x900`), tablet (`768x1024`), and mobile (`390x844`) with 0 console errors and 0 horizontal overflow.
- [x] Update `docs/PRD.md`, `docs/TECHNICAL_DESIGN.md`, and `docs/DEVELOPMENT_PLAN.md`.

---

### Stage 4: RAG Evaluation Dashboard & Performance Analysis (Completed)
**Goal:** Build an independent 56-question RAG benchmark, compare Top-K (`3, 5, 8, 10`), re-evaluate the `0.42` threshold, enforce API cost confirmation, and deliver a real Evaluation Dashboard cleanly separating live Gemini runs from mocked baseline runs.
- [x] Author independent 56-question benchmark dataset (`backend/data/evaluation/eval_dataset_56.json`: 44 answerable across `Direct`, `Rephrased`, `Cross-Document`, `Ambiguous`, `Misleading`; 12 negative across `Out-of-Scope`, `Prompt-Injection`).
- [x] Implement `evaluation_service.py` and `/api/evaluation/*` endpoints supporting zero-cost Top-K (`3, 5, 8, 10`) & `0.30`–`0.50` threshold sweeps, mocked baseline execution, confirmed-only live Gemini runs, and CSV/JSON export.
- [x] Collect real benchmarks: `Top-8` lifted cross-document multi-PDF recall from `75%` (`Top-5`) to `100%` (`8/8`); `0.42` achieved peak F1 (`0.945`) with `100%` live refusal accuracy; live `quick_14` scored `92.9%` overall (`100%` retrieval & `90%` citation at `Top-8`, `100%` faithfulness & refusal).
- [x] Build `EvaluationPage.tsx`, `EvalCharts.tsx`, `LiveEvalConfirmModal.tsx`, and `EvalCaseDetailModal.tsx` with clear live vs mocked provenance banners, category/status filters, run history switcher, and dataset explorer.
- [x] Resolve hosted preview `HTTP 401` by permanently reserving port `8000` for AI Studio `control-plane-api`, supervising FastAPI on port `8001` in `server.ts` with automatic `/opt/policylens-venv` CPU PyTorch restoration, replacing misleading `0` fallback counts with `Unavailable`, and publishing root `README.md` with Windows PowerShell setup steps.
- [x] Verify `32/32` backend pytest tests, `tsc --noEmit`, `vite build`, and live 5-page hosted preview verification (`Overview`, `AI Assistant`, `Policy Library`, `Evaluation`, `Settings`).
- [x] Update `docs/PRD.md`, `docs/TECHNICAL_DESIGN.md`, `docs/DEVELOPMENT_PLAN.md`, and `README.md`.

---

### Stage 5: Final Testing, Security & Optimization (Completed)
**Goal:** Harden RAG accuracy, latency, security, authentication, standalone Windows VS Code support, and end-to-end verification before deployment.
- [x] Improve ambiguous-question handling (`EVAL-35` and `AssistantPage`) by returning grounded multi-policy summaries with clickable clarifying follow-up questions instead of unnecessary refusals.
- [x] Set `Top-8` (`DEFAULT_TOP_K=8`) as the provisional default retrieval setting while retaining `RELEVANCE_THRESHOLD=0.42`.
- [x] Strengthen claim-level grounding, inline `[Document.pdf, p. N]` citation verification, XML delimiter escaping, and prompt-injection blocking.
- [x] Handle standalone greetings/thanks/farewells deterministically (`< 5 ms`, zero ChromaDB or Gemini API calls) with quick suggested prompts.
- [x] Harden backend security: server-side `ADMIN_PASSCODE` / first-run setup Bearer auth on upload, delete, and evaluation mutations (in-memory token only in React), PDF active-content & corruption checks, bounded upload streaming, sliding-window rate limiting (`429`), strict CORS allowlist, and security headers.
- [x] Optimize response time via cached LangChain/Gemini structured chain (`2821 ms` -> `2525 ms` avg across `quick_14`) and preserve port `8001` isolation in AI Studio.
- [x] Add standalone Windows/macOS/Linux VS Code configs (`.vscode/tasks.json`, `.vscode/launch.json`, `.vscode/settings.json`).
- [x] Verify `39/39` pytest tests, `tsc --noEmit` + `vite build`, Stage 5 `quick_14 @ Top-8` benchmark (`live_a6f8f289`: `100.0%` overall vs Stage 4 `live_c199e5b9` `92.9%`), 5-page desktop & mobile Playwright QA (`0` errors, `0` horizontal overflow), and update `README.md` and `docs/*.md`.

---

### Stage 6A: GitHub Repository & Project Export Preparation (Completed)
**Goal:** Prepare PolicyLens AI for a clean, reproducible, secret-free public GitHub repository and effortless Windows/VS Code local setup.
- [x] Organize complete project directory tree, pin Python dependencies (`pydantic==2.14.4` in `backend/requirements.txt`), set `package.json` metadata (`policylens-ai` v`0.5.0`), and preserve `backend/data/uploads/.gitkeep`.
- [x] Harden `.gitignore` to exclude secrets, `.env*`, `.auth_admin.json`, virtual environments, `node_modules`, build/test caches, uploaded PDFs, generated ChromaDB binaries, and `.aistudio/` metadata while keeping the 6 fictional TechNova PDFs and Stage 4/5 evaluation runs tracked.
- [x] Export verified Stage 5 screenshots to `docs/screenshots/` and polish `README.md` with architecture, reproducible vector DB setup, distinct `14q` live vs. `56q` benchmark results, limitations, and beginner ZIP/VS Code/GitHub instructions.

---

### Stage 6A.1: Real-World Question Robustness & Semantic Consistency Testing (Completed)
**Goal:** Verify that differently phrased employee questions yield factually accurate, consistent, cited answers without overfitting or lowering the `0.42` relevance threshold.
- [x] Authored PDF-grounded datasets (`backend/scripts/build_robustness_datasets.py`): `180` paraphrase questions (`30` core × `6` styles: canonical, synonym, informal, typo, incomplete, indirect scenario) + `12` edge cases (`4` Ambiguous, `4` Misleading, `4` Unrelated) + `60` fresh unseen variations (`12` new topics × `5` styles).
- [x] Built `robustness_service.py`, `GET /api/evaluation/robustness`, admin-gated `POST /api/evaluation/robustness/retrieval-sweep`, and CLI runner `run_robustness_eval.py`.
- [x] Executed baseline (`rob_baseline_2f26c7`): `180q` retrieval `96.7%` (`35` false-refusal risks, `23` typos), `60q` live answer correctness `83.3%`, paraphrase group consistency `10.0%` (`1/10`), mean agreement `81.7%`, citations `85.0%`, false refusals `9/60`, hallucinations `1/60` (evaluator echo FP), edge cases `7/12`.
- [x] Implemented generalizable RAG upgrades (zero hardcoded answers): corpus-vocabulary fuzzy typo repair, general English synonym/shorthand expansion, dual-query semantic + rare-term lexical reranking, same-page claim-grounding evidence support, and intra-chunk sentence-level max-sim evaluation inside `[0.28, 0.42)` while preserving `RELEVANCE_THRESHOLD=0.42`. Fixed evaluator negation/echo false positives.
- [x] Re-ran `improved` (`rob_improved_8acc60`): `180q` retrieval **`100.0%`** (`0/180` false-refusal risks), `60q` live **`100.0%`** answer/consistency/citation (`0` false refusals, `0` hallucinations), edge cases **`12/12`** (`4/4` ambiguous, `4/4` misleading, `4/4` unrelated).
- [x] Validated zero overfitting on fresh unseen `60q` (`rob_unseen_669a24`): **`100.0%`** (`60/60`) answer/consistency/citation (`12/12` full groups), `0` false refusals, `0` hallucinations, **`1908 ms`** avg latency.
- [x] Added interactive `QuestionRobustnessSection.tsx` on `/evaluation` with Before vs. After vs. Unseen comparison, variation breakdown, edge-case audit, failed-case inspector modal, and admin-gated 180q retrieval sweep.
- [x] Verified `40/40` backend pytest tests (including Stage 6A.1 unit/API test), `tsc --noEmit`, `vite build`, and live hosted preview.

---

### Stage 6A.2: Independent Source-Code Audit Corrections (Completed)
**Goal:** Resolve all claim-grounding, evaluator faithfulness, prompt-escaping, refusal-leakage, Node.js compatibility, and HTTPS proxy issues identified by the independent ZIP audit without hardcoding answers or altering datasets/histories.
- [x] Built `backend/app/services/claim_verifier.py` enforcing exact word-boundary quantities, unit & `calendar`/`working` modifier checks, mutually-exclusive category binding (`leave_type`, `benefit_item`, `employment_status`), strict question-number echo discipline (negated false-premise / scenario / `|ev - q|` delta only), non-numeric polarity/modality contradiction checks, and `refusal_contains_unsupported_claims()`.
- [x] Removed uncited same-page sibling fallbacks in `rag_service.py` (`verify_claim_grounding()` + `validate_inline_citations()`), upgraded `escape_prompt_delimiters()` to `html.escape(..., quote=True)` for **both** chunk content and metadata, and filtered model-generated refusal text/clarifying follow-ups.
- [x] Upgraded `evaluation_service.py:_check_faithfulness()` to reuse `verify_claim_grounding_detailed()` strictly against cited `supporting_texts` (and `html.unescape()` in mocked parser).
- [x] Compiled `server.ts` to `dist/server.mjs` via `esbuild` (`engines: >=20.0.0`), added full `node:https` proxying/health probing with hostname-only SNI (RFC 6066) and `x-forwarded-*` headers, pinned `torch==2.16.0` in `server.ts` bootstrap, and replaced `__dirname` in `vite.config.ts` with `fileURLToPath` + `secure: true`.
- [x] Added `11` independent regression tests in `backend/tests/test_audit_stage6a2.py` (all 4 audit failure cases, unit/modifier/time/modality, uncited same-page rejection, metadata escaping, refusal leakage, valid non-false-refusal answers, and faithfulness parity). Passed **`51/51`** pytest tests.
- [x] Preserved Stage 6A.1 JSONs under `stage6a1_*.json` and re-ran `180q` retrieval (`100.0%`, `0` risks), `60q` live (`rob_improved_725039`: `96.7%` answer, `90.0%` group, `0/60` hallucinations, `1343 ms`; `2` verifier edge-case FPs fixed & re-verified live), and `60q` unseen (`rob_unseen_b64111`: `98.3%` answer, `91.7%` group, `0/60` hallucinations, `1305 ms`). Pure verifier CPU overhead: **`7.04 ms/answer`**.

### Stage 6A.4: Multi-Company Workspaces, Data Isolation & Generalization Improvements (Completed)
**Goal:** Transform PolicyLens AI into a reusable multi-company policy assistant with server-side tenant isolation while fixing the generalization gaps identified in Stage 6A.3 without hardcoding company-specific rules.
- [x] Implemented persistent `workspace_store.py` and `/api/workspaces` CRUD (`GET`, `POST`, `PATCH`, `DELETE`, `PATCH` added to CORS), preserving `ws-technova-default` (`TechNova Solutions`: `6` docs / `29` chunks / `29` vectors) and migrating all legacy records safely.
- [x] Enforced `workspace_id` ownership, membership/RBAC Bearer checks (`401`/`403`), traversal validation (`400`/`404`), and cross-workspace `doc_id` blocking (`404`) across documents, chunks, search, chat, uploads, deletions, and evaluations.
- [x] Built frontend multi-workspace UI (`WorkspaceContext`, `WorkspaceSelector`, admin-gated `WorkspaceManageModal`, workspace-namespaced `chatStorage.ts`, dynamic `ChatWelcome`, and 6A.4 comparison + isolation tabs in `UnseenGeneralizationSection`).
- [x] Improved generalization: explicit adjacent chunk-boundary promotion in `rag_service.py`, safe deterministic arithmetic (`eval()`-free clock deltas, date intervals, `%` of user amounts, scenario deltas + `_NUMBER_TOKEN_RE` sentence-period fix), and evaluator word-boundary + negated forbidden-phrase fixes.
- [x] Passed **`60/60`** pytest tests (`test_workspaces_stage6a4.py` + all regressions), `compile_applet`, and `lint_applet` (`tsc --noEmit`).
- [x] Verified **`18/18`** isolation checks (`0` cross-workspace leaks) across offline auth/RBAC/doc-scope (`ISO-01`..`10`) and live conflicting-policy chat & search (`ISO-11`..`18`).
- [x] Re-tested frozen NexaCore `60q` (`gen_nc_6a4_60q_20261221_131023`): **`55/60` (`91.7%`)** auto (**`57/60` / `95.0%`** manual exact, **`59/60`** incl. 2 partial), **`98.2%`** retrieval & citation, **`100.0%`** OOS refusal, **`4/4`** paraphrase groups, **`1`** false refusal (`NC-TYP-05`), **`0`** hallucinations, **`0`** cross-company leaks. Fresh unseen `20q` (`gen_nc_6a4_unseen20_20261221_131245`): **`18/20` (`90.0%`)**, **`100.0%`** retrieval, **`94.4%`** citation, **`100.0%`** OOS refusal, **`1`** false refusal (`NC-U-07`), **`0`** leaks.

---

## 3. Stage Sign-Off & Change Log

| Date | Stage | Summary of Changes |
| :--- | :---: | :--- |
| 2026-12-16 | Stage 0 | Created initial `PRD.md`, `TECHNICAL_DESIGN.md`, and `DEVELOPMENT_PLAN.md`. Ready for user review. |
| 2026-12-16 | Stage 1 | Built FastAPI backend, generated 6 TechNova Solutions policy PDFs (12 pages, 29 chunks total), implemented PyPDF extraction + LangChain chunking with citation metadata, added Stage 1 chunk inspection API, and verified 10/10 pytest tests. |
| 2026-12-16 | Stage 2A | Integrated `all-MiniLM-L6-v2` embeddings and persistent ChromaDB (`hnsw:space=cosine`), synced uploads/deletes and duplicate guards, added `POST /api/search`, verified 12 policy questions (11/12 Top-1, 12/12 Top-3), and passed 24/24 pytest tests. |
| 2026-12-16 | Stage 2B | Integrated `gemini-3.5-flash-lite` via `langchain-google-genai`, calibrated `RELEVANCE_THRESHOLD=0.42`, added prompt-injection protection, citation verification, `POST /api/chat`, and HTTP error mapping; passed 28/28 mocked/unit pytest tests and 22-question live Gemini evaluation (21/22 overall, 4/4 refusal). |
| 2026-12-16 | Stage 3A | Built React + Vite + Tailwind v4 enterprise SaaS shell (`AppLayout`, collapsible `Sidebar`, `OverviewPage`, `PolicyLibraryPage` with PDF upload/search/filter/chunk drawer/delete modal, read-only `SettingsPage`, Stage 3B/4 placeholders), typed API client, and Vite `/api` proxy; verified `tsc --noEmit`, `vite build`, and 28/28 backend tests. |
| 2026-12-16 | Stage 3B | Built `AssistantPage` with suggested prompts, multiline composer + doc filter, `POST /api/chat` integration, `localStorage` single-turn chat history (`LocalHistoryPanel`), copy/retry, expandable `CitationCard`s, right-side `CitationInspectorPanel` (+ mobile drawer), and `503`/`504`/`429`/`502`/refusal handling; verified `28/28` backend pytest tests and live browser Q&A + screenshots (`0` console errors). |
| 2026-12-16 | Stage 3C | Added persistent Light/Dark/System themes (`ThemeContext` + pre-paint script + `@custom-variant dark`), functional `SettingsPage` (`SettingsContext` Top-K & citation toggles, Reset Defaults, Clear Local History), `Tooltip` hints, skip link, `Escape` drawer handling, and verified Light/Dark/Responsive (`1440px`/`768px`/`390px`) live flows (`0` console errors, `0` horizontal overflow). |
| 2026-12-16 | Stage 4 | Created 56-question evaluation dataset, Top-K (`3,5,8,10`) & `0.42` threshold re-evaluation service/endpoints, confirmed-only live Gemini vs deterministic mocked baseline runner, interactive `EvaluationPage` + SVG charts + `56`-question explorer + CSV/JSON export; verified `32/32` pytest, `tsc --noEmit`, `vite build`, and Light/Dark/Responsive Playwright QA. |
| 2026-12-17 | Stage 4 Fix | Permanently reserved port `8000` for AI Studio `control-plane-api`, configured `server.ts` and `vite.config.ts` to run FastAPI strictly on port `8001` in hosted preview with resilient `/opt/policylens-venv` dependency restoration, replaced offline `0` counts with `Unavailable`, authored root `README.md` (with Windows PowerShell setup), updated docs, and verified all 5 pages live on port `3000`. |
| 2026-12-18 | Stage 5 | Implemented ambiguous clarifying questions (`EVAL-35`), provisional `Top-8` default (`0.42` threshold retained), `<5 ms` deterministic greetings, claim/inline citation checks, XML escaping, PDF active-content checks, server-side `ADMIN_PASSCODE` Bearer auth (`in-memory` client session), rate limiting, strict CORS, cached Gemini chain, and `.vscode/` Windows support. Passed `39/39` pytest, `tsc --noEmit` + `vite build`, Stage 5 `quick_14` live benchmark (`live_a6f8f289`: `100.0%` overall, `2525 ms` avg vs Stage 4 `live_c199e5b9` `92.9%`, `2821 ms`), and full 5-page desktop & mobile QA. |
| 2026-12-18 | Stage 6A | Prepared GitHub repository export: hardened `.gitignore` (excluding `.env*`, secrets, `.aistudio/`, virtualenvs, uploads, and caches while keeping sample TechNova PDFs and benchmarks tracked), updated `.env.example` templates, pinned `pydantic==2.14.4` in `backend/requirements.txt`, organized `docs/screenshots/`, polished `README.md` with clear `14q` live vs. `56q` benchmark separation and beginner ZIP/VS Code/GitHub upload steps. |
| 2026-12-19 | Stage 6A.1 | Built `180q` paraphrase + `12` edge + `60q` unseen robustness datasets, upgraded RAG pipeline generally (corpus typo repair, synonym/shorthand expansion, dual-query + lexical reranking, sentence-level max-sim preserving `0.42`), added `QuestionRobustnessSection` to `/evaluation`, improved `60q` live correctness `83.3% -> 100.0%` & group consistency `10.0% -> 100.0%`, validated `100.0%` (`60/60`, `1908 ms`) on fresh unseen queries, and passed `40/40` pytest tests. |
| 2026-12-19 | Stage 6A.2 | Resolved independent audit findings: added `claim_verifier.py` (exact qty/unit/modifier, category binding, echo discipline, non-numeric contradictions, refusal safety), removed uncited same-page fallback, escaped chunk text & metadata (`html.escape`), upgraded `_check_faithfulness()`, replaced `--experimental-strip-types` with `dist/server.mjs` (`Node >=20`), added `node:https` TLS proxy with hostname-only SNI + `x-forwarded-*`, pinned `torch==2.16.0`, fixed `vite.config.ts` ESM path + `secure: true`. Passed `51/51` pytest (`7.04 ms/answer` verifier overhead), `180q` retrieval `100.0%`, `rob_improved_725039` (`0/60` hallucinations, `1343 ms`), `rob_unseen_b64111` (`98.3%`, `0/60` hallucinations, `1305 ms`). |
| 2026-12-19 | Stage 6A.3 | Generated 6 unseen NexaCore Technologies PDFs (`12` pages, `25` chunks) and frozen `60q` benchmark (SHA-256 `a0b1f6a5fe0e`). Recorded untouched baseline `gen_nc_20261219_115542` (`44/60` auto / `48/60` manual exact / `50/60` incl. partial, `98.2%` retrieval, `100%` OOS refusal, `4/4` paraphrase groups, `0` hallucinations, `1` cross-company citation leak `NC-MIS-01`). Executed `10` conflict/scoping tests, verified cold-restart persistence (`12/54`), single-doc delete refusal (`11/49` -> `insufficient_context`), and clean TechNova restoration (`6/29/29`). Fixed 3 general `claim_verifier.py` regex bugs (`%`, `.0x`, nearest `working`/`calendar`), added `GET /api/evaluation/generalization` + `UnseenGeneralizationSection.tsx` UI + `test_generalization_stage6a3.py` (`55/55` pytest). |
| 2026-12-21 | Stage 6A.4 | Implemented persistent multi-company workspaces (`workspace_store.py`, `/api/workspaces` CRUD, RBAC/visibility enforcement, `WorkspaceSelector` & `WorkspaceManageModal`, namespaced local chat history). Preserved TechNova (`ws-technova-default`, `6/29/29`) and isolated NexaCore (`6/25/25`). Added adjacent chunk-boundary promotion, safe deterministic arithmetic (fixed `_NUMBER_TOKEN_RE` sentence-ending period bug), and evaluator word-boundary/negation fixes. Passed `60/60` pytest, `compile_applet`, `lint_applet`, `18/18` isolation checks (`0` leaks), frozen `60q` retest (`55/60` = `91.7%` auto / `57/60` = `95.0%` manual exact, `98.2%` retrieval & citation, `1` false refusal, `0` leaks), and fresh unseen `20q` (`18/20` = `90.0%`, `100.0%` retrieval, `94.4%` citation, `0` leaks). |
| 2026-12-24 | Release Readiness | Added idempotent dual-demo bootstrap (`TechNova` `6/29` + `NexaCore` `6/25` = `12` PDFs / `54` vectors) respecting intentional deletions (`bootstrap_state.json`); defaulted new workspaces to `private`; added non-sensitive `ENVIRONMENT=production` startup warnings for missing `ADMIN_PASSCODE`/`SESSION_SECRET`; separated shared fictional benchmarks (`report_scope: "shared_fictional_benchmark"`) from private workspace evals (`HTTP 400` on non-default mutation targets, per-workspace `history.json` cap, `workspace_id` CSV column); aligned `esbuild@^0.28.0` and generated `package-lock.json` for reproducible Windows `npm ci` (`Node ^20.19.0 \|\| >=22.12.0`); updated `README.md` (including moved `backend/app/docs/TECHNICAL_DESIGN.md` link and honest note that member login/invitations are not implemented); verified `62/62` pytest, `lint_applet`, `compile_applet`, and live `/api/health` (`12`/`54`). |
