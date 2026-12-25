# PolicyLens AI — Enterprise Company Policy RAG Assistant

# live deployment link
https://policylens-ai.malaysiawest.cloudapp.azure.com

**PolicyLens AI** is a full-stack Retrieval-Augmented Generation (RAG) workspace for searching internal company policy PDFs and answering employee questions with grounded, plain-language explanations, verifiable page-level source citations, clarifying follow-ups for broad queries, and multi-layer anti-hallucination and security controls.

---

## Screenshots

| Overview Dashboard | AI Assistant (Grounded Q&A + Clarifications) |
| :---: | :---: |
| ![Overview Dashboard](docs/screenshots/overview.png) | ![AI Assistant](docs/screenshots/assistant.png) |

| Policy Library & Chunk Inspector | RAG Evaluation Dashboard |
| :---: | :---: |
| ![Policy Library](docs/screenshots/policy-library.png) | ![Evaluation Dashboard](docs/screenshots/evaluation-dashboard.png) |

| Settings (Light Mode) | Settings (Dark Mode) |
| :---: | :---: |
| ![Settings Light](docs/screenshots/settings-light.png) | ![Settings Dark](docs/screenshots/settings-dark.png) |

---
## Project Demo Video

Watch PolicyLens AI in action.
video link: https://drive.google.com/file/d/1T3oWV1jnmVdph_xbPVl4mj8qdA3sRIQK/view?usp=drivesdk

## Key Features

- **Grounded Policy Q&A (`AI Assistant`)**:
  - Single-turn RAG query pipeline powered by local semantic search (`all-MiniLM-L6-v2` + persistent ChromaDB, provisional default **`Top-8`**) and structured `gemini-3.5-flash-lite` synthesis.
  - Every factual response includes inline `[Document.pdf, p. N]` references paired with an interactive **Citation Inspector** displaying exact chunk text, page numbers, and similarity scores.
- **Clarifying Follow-Ups & Zero-Cost Greetings**:
  - Broad multi-policy questions (e.g., *"What is the notice period?"*) return a **Grounded Summary + Clarification** with clickable follow-up prompts instead of unnecessary refusals.
  - Standalone conversational greetings (`Hi`, `Hello`, `Thank you`) resolve deterministically (`< 5 ms`, zero vector DB or Gemini API calls).
- **Anti-Hallucination & Security Hardening**:
  - **Prompt-Injection & Delimiter Defense**: Screens adversarial inputs before retrieval and XML-escapes retrieved policy chunks in prompts.
  - **Empirically Calibrated Refusal Gate (`0.42`)**: Out-of-scope or low-relevance queries fail closed with explicit refusals rather than hallucinated answers.
  - **Fail-Closed Citation Verification**: Strips unverified claims and verifies cited chunk IDs and document/page pairs against retrieved ChromaDB records.
  - **Admin Protection**: Server-side `ADMIN_PASSCODE` (or first-run admin setup claim) Bearer authentication protects document uploads, deletions, parameter sweeps, and evaluation runs. Browser tokens are stored strictly in React memory (never `localStorage` or `sessionStorage`).
  - **Upload & Network Guardrails**: Validates PDF headers, rejects encrypted/corrupted PDFs and active-content markers (`/JavaScript`, `/JS`, `/OpenAction`, `/Launch`, `/EmbeddedFile`, `/RichMedia`), enforces sliding-window IP rate limits (`429`), explicit CORS origin allowlists, and `X-Content-Type-Options: nosniff` / `Cache-Control: no-store` headers.
- **Policy Library (`Policy Library`)**: Drag-and-drop PDF upload, duplicate detection, extracted chunk metadata inspector, and atomic deletion across disk and ChromaDB.
- **RAG Evaluation Dashboard (`Evaluation`)**: Compares **`Top-K` (`3`, `5`, `8`, `10`)** retrieval settings, sweeps cosine relevance thresholds (`0.30`–`0.50`), runs zero-cost mocked baselines (`56` questions) or confirmed Live Gemini evaluations (`quick_14` or `full_56`), and exports audit reports in `CSV` and `JSON`.
- **Enterprise Theme & Accessibility (`Overview`, `Settings`)**: Persistent `Light` / `Dark` / `System` mode, live Top-K and citation display preferences, `Unavailable` indicators when offline, and full keyboard/screen-reader accessibility.

---

## Architecture & Technology Stack

```
┌───────────────────────────┐      /api/* proxy       ┌────────────────────────────────────┐
│  React 19 + TypeScript    │ ──────────────────────► │  FastAPI + Uvicorn (Python 3.11+)  │
│  Vite + Tailwind CSS v4   │   Express server.ts     │  Auth, Rate Limiter, PDF Validator │
│  Port 3000                │   (:8000 local /        │  ChromaDB + all-MiniLM-L6-v2       │
└───────────────────────────┘    :8001 hosted)        │  Gemini RAG Chain + Eval Engine    │
                                                      └────────────────────────────────────┘
```

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Lucide React | Five-page SaaS workspace (`Overview`, `AI Assistant`, `Policy Library`, `Evaluation`, `Settings`) |
| **Proxy & Dev Runner** | Node.js `20.19+` / `22.12+`, Express (`server.ts`), `tsx` | Serves UI on `:3000`, supervises FastAPI, and proxies `/api/*` requests |
| **Backend API** | Python 3.11+, FastAPI, Uvicorn, Pydantic v2 | Typed REST API (`/api/health`, `/api/auth/*`, `/api/workspaces/*`, `/api/documents/*`, `/api/search`, `/api/chat`, `/api/evaluation/*`) |
| **PDF Processing** | `pypdf`, `langchain-text-splitters` | Safety checks, page-by-page extraction, and recursive chunking (`900` chars / `150` overlap) |
| **Embeddings & Vector DB** | `sentence-transformers/all-MiniLM-L6-v2`, ChromaDB (`cosine`) | 384-dim normalized local embeddings stored persistently in `backend/chroma_db/` |
| **LLM & Evaluation** | `langchain-google-genai`, `google-genai` (`gemini-3.5-flash-lite`) | Cached RAG synthesis chain + multi-stage evaluation benchmarks |

---

## Project Folder Structure

```text
policylens-ai/
├── .vscode/                        # Ready-to-use VS Code tasks, debugger launch profiles & settings
├── backend/
│   ├── app/
│   │   ├── api/                    # FastAPI routers (auth, chat, documents, evaluation, health, search)
│   │   ├── services/               # RAG, vector store, PDF processor, auth, rate limiter, evaluator
│   │   ├── docs/
│   │   │   └── TECHNICAL_DESIGN.md # Architecture, API contracts, security & benchmark notes
│   │   ├── config.py               # Pydantic settings loaded from backend/.env
│   │   ├── main.py                 # FastAPI app entrypoint & dual-demo workspace bootstrap
│   │   └── schemas.py              # Typed Pydantic request/response models
│   ├── data/
│   │   ├── evaluation/
│   │   │   ├── eval_dataset_56.json          # Independent 56-question TechNova benchmark
│   │   │   ├── robustness_dataset_180.json   # 180q paraphrase set (30 core x 6) + 12 edge cases
│   │   │   ├── robustness_unseen_60.json     # 60q fresh unseen variations (12 topics x 5)
│   │   │   ├── runs/                         # Saved Stage 4 & Stage 5 evaluation histories
│   │   │   ├── robustness/                   # Saved Stage 6A.1/6A.2 robustness & sweep reports
│   │   │   └── generalization/               # Saved Stage 6A.3/6A.4 NexaCore & isolation reports
│   │   ├── policies/                   # 6 fictional TechNova Solutions sample PDFs (tracked)
│   │   ├── test_fixtures/nexacore/     # 6 fictional NexaCore Technologies sample PDFs (tracked)
│   │   └── uploads/                    # Runtime user PDF uploads (gitignored, empty .gitkeep)
│   ├── scripts/
│   │   ├── generate_sample_pdfs.py     # Regenerate the 6 fictional TechNova policy PDFs
│   │   ├── verify_retrieval.py         # Reproducible ChromaDB initialization & 12-query retrieval check
│   │   ├── run_stage4_evaluation.py    # CLI runner for Top-K/threshold sweeps, mocked & live runs
│   │   ├── build_robustness_datasets.py # Generates the 180q + 12 edge + 60q unseen datasets
│   │   ├── run_robustness_eval.py      # Stage 6A.1 retrieval sweep, 60q live & unseen CLI runner
│   │   └── evaluate_rag_live.py        # Legacy 22-question live Gemini script
│   ├── tests/                          # 62 pytest unit, ingestion, vector, evaluation, security, robustness, audit, generalization & workspace tests
│   ├── .env.example                    # Safe backend configuration template (no secrets)
│   └── requirements.txt                # Pinned Python dependencies
├── docs/
│   ├── screenshots/                    # Verified Stage 5 desktop & dark-mode UI screenshots
│   ├── DEVELOPMENT_PLAN.md             # Stage 0–6 roadmap and engineering changelog
│   └── PRD.md                          # Product requirements, scope & success metrics
├── src/                                # React 19 TypeScript application (pages, components, contexts)
├── .env.example                        # Optional root runtime configuration template (no secrets)
├── .gitignore                          # Excludes .env files, secrets, venvs, node_modules, caches & uploads
├── index.html                          # Document entry point + dark-mode pre-paint initializer
├── package.json                        # Node scripts, engines & frontend dependencies
├── package-lock.json                   # Reproducible npm lockfile for `npm ci` (Windows/CI)
├── README.md                           # Project documentation and GitHub/VS Code guide
├── server.ts                           # Express + Vite frontend server and FastAPI lifecycle manager
├── tsconfig.json                       # TypeScript compiler configuration
└── vite.config.ts                      # Vite build & /api proxy configuration
```

---

## Sample Demo Workspaces & Reproducible Vector Database Setup

On a fresh installation, PolicyLens AI automatically seeds **two isolated fictional company demo workspaces** (**`12` PDFs / `24` pages / `54` chunks / `54` ChromaDB vectors total**):

1. **TechNova Solutions** (`ws-technova-default`, `public_demo`) — **6 PDFs / 29 chunks / 29 vectors** from `backend/data/policies/`:

| File | Scope | Pages |
| :--- | :--- | :---: |
| `TechNova_Leave_Policy.pdf` | Annual leave, carryover, cash-out, sick certificates, parental & bereavement leave | 2 |
| `TechNova_Holiday_Policy.pdf` | Fixed 2026 company holidays, weekend observance rules, floating holidays | 2 |
| `TechNova_Work_From_Home_Policy.pdf` | Hybrid 3-2 anchor days, WFH core hours, $65 Wi-Fi & $600 ergonomics stipends | 2 |
| `TechNova_Onboarding_Policy.pdf` | Day-1 setup, 60-day Buddy pairing, 30-day compliance training, 90-day probation | 2 |
| `TechNova_IT_Equipment_Policy.pdf` | Laptop lifecycle, 2-hour lost/stolen reporting, YubiKey MFA, offboarding return | 2 |
| `TechNova_Attendance_Policy.pdf` | Shift schedule, 15-min grace period, 1.5x overtime, job abandonment policy | 2 |

2. **NexaCore Technologies** (`ws-nexacore-demo` on fresh installs, or existing NexaCore workspace reused automatically, `public_demo`) — **6 PDFs / 25 chunks / 25 vectors** from `backend/data/test_fixtures/nexacore/` (`NexaCore_Time_Away_Guide.pdf`, `NexaCore_Calendar_And_Observances.pdf`, `NexaCore_Flexible_Work_Standard.pdf`, `NexaCore_New_Joiner_Handbook.pdf`, `NexaCore_Device_Security_Policy.pdf`, `NexaCore_Work_Hours_And_Timekeeping.pdf`).

> **New workspaces created by admins default to `private` visibility** so uploaded company documents are not exposed publicly unless explicitly configured otherwise.

### How Vector DB Initialization Works
- **Automatic, Idempotent & Deletion-Aware Startup**: When FastAPI boots (`backend/app/main.py` lifespan), `DocumentStore.bootstrap_sample_policies(workspace_store=...)` seeds both demo workspaces if they are not yet indexed, skips already-indexed files by filename (preventing duplicates on restart), and records intentional deletions in `backend/data/processed/bootstrap_state.json` so deleted demo PDFs or a deleted NexaCore demo workspace are **never** resurrected on restart.
- **Manual Reproducible CLI Initialization & Verification** (optional):
  ```powershell
  # Optional: regenerate the 6 TechNova sample PDFs inside backend/data/policies/
  .\backend\.venv\Scripts\python.exe backend\scripts\generate_sample_pdfs.py

  # Rebuild/verify ChromaDB chunks across both demo workspaces and run the 12-query TechNova retrieval check
  .\backend\.venv\Scripts\python.exe backend\scripts\verify_retrieval.py
  ```
  > First run downloads `sentence-transformers/all-MiniLM-L6-v2` (~90 MB) from Hugging Face Hub into your local cache and prints **`Combined Demo Corpus — Documents: 12 | Vectors: 54`** (`TechNova: 6/29`, `NexaCore: 6/25`).

---

## Local Installation (Windows PowerShell, macOS & Linux)

PolicyLens AI runs locally for document processing, embeddings and vector search, while answer generation uses the Google Gemini cloud API.

### Prerequisites
- **Node.js `20.19+` or `22.12+`** (required by Vite `8.4.4`; declared in `package.json` `engines`) and **npm**
- **Python `3.11+`**
- A **Google Gemini API key** from Google AI Studio (used strictly server-side)
- **VS Code** (recommended — workspace configs are pre-configured in `.vscode/`)

### Step-by-Step Setup (Windows PowerShell)

```powershell
# 1. Install exact, reproducible frontend & server Node dependencies using package-lock.json
#    (Use `npm ci` for clean installs; use `npm install` only if you intentionally add/update a package.)
npm ci

# 2. Create and activate the Python virtual environment inside backend/
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 3. Install CPU-only PyTorch first (fast, avoids ~1.5 GB CUDA downloads), then pinned dependencies
pip install --index-url https://download.pytorch.org/whl/cpu --extra-index-url https://pypi.org/simple torch==2.16.0
pip install -r requirements.txt

# 4. Create backend/.env from the safe template and configure server-side secrets
Copy-Item .env.example .env
# Open backend\.env in VS Code and set:
#   GEMINI_API_KEY="your_real_gemini_api_key"
#   ADMIN_PASSCODE="your_chosen_strong_admin_passcode"   # Required for production; or claim via UI locally
#   SESSION_SECRET="your_long_random_signing_secret"     # Recommended so tokens survive restarts
cd ..
```

> **Windows package manager note:** Always use **`npm`** with the committed **`package-lock.json`** (`npm ci`) for reproducible Windows installs. `esbuild` is aligned at `^0.28.0` to match `vite@8.4.4` and `tsx@4.23.16` with zero peer-dependency conflicts. *(A `bun.lock` file is also retained only for hosted sandbox compatibility.)*
>
> **macOS / Linux tip:** Activate with `source backend/.venv/bin/activate`, install `torch==2.16.0` + `pip install -r requirements.txt`, and run `cp backend/.env.example backend/.env`.
>
> **Production defaults:** Setting `ENVIRONMENT=production` triggers non-sensitive startup warnings if `ADMIN_PASSCODE` or `SESSION_SECRET` is unset, and newly created workspaces default to **`private`** visibility.

### Running the Application

1. **Single-Command Startup (Recommended):**
   ```powershell
   npm run dev
   ```
   Starts `server.ts` on **`http://localhost:3000`**, automatically launches FastAPI on `127.0.0.1:8000` using `backend/.venv`, initializes ChromaDB with 12 fictional policy PDFs across TechNova and NexaCore workspaces, and proxies `/api/*` requests.

2. **VS Code Tasks & Debugger (`.vscode/`):**
   - **Run Tasks (`Ctrl+Shift+P` -> `Tasks: Run Task`)**: Run `PolicyLens: Start Full Stack (App on :3000)` or run backend (`:8000`) and frontend (`:3000`) tasks individually.
   - **Integrated Debugger (`F5`)**: Select **`Debug Full Stack (Windows / Local)`** in the Run and Debug panel to attach Python `debugpy` (`:8000`) and Node `server.ts` (`:3000`) simultaneously.

3. **Two Separate Terminals (Manual FastAPI Reload + Frontend):**
   ```powershell
   # Terminal 1 (FastAPI)
   cd backend; .\.venv\Scripts\Activate.ps1
   uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

   # Terminal 2 (Frontend + /api proxy)
   $env:VITE_BACKEND_URL = "http://127.0.0.1:8000"
   npm run dev
   ```

Open **`http://localhost:3000`** in your browser.

> **Hosted Cloud Sandbox Note:** In AI Studio Linux sandboxes, port `8000` is reserved for internal control-plane services; `server.ts` and `vite.config.ts` automatically detect hosted sandboxes and route FastAPI cleanly to port **`8001`** instead. Locally on your computer, FastAPI always uses standard port **`8000`**.

---

## Testing & Evaluation Results

### Automated Test Suites

```powershell
# Backend pytest suite (62 tests: ingestion, vector search, RAG guardrails, eval, Stage 5 security, Stage 6A.1 robustness, Stage 6A.2 audit, Stage 6A.3 generalization, Stage 6A.4 multi-workspace isolation, dual-demo bootstrap & eval scope separation)
$env:PYTHONPATH = "backend"
.\backend\.venv\Scripts\python.exe -m pytest backend\tests -v

# Frontend TypeScript check & production build
npm run lint
npm run build
```

### Understanding the Two Evaluation Scopes (`56q` vs. `14q`)

To keep Gemini API usage transparent and cost-controlled while maintaining statistical rigor, PolicyLens AI separates **56-question retrieval/baseline benchmarking** from **14-question live Gemini LLM regression**:

1. **Full 56-Question Independent Benchmark (`full_56`)** — `backend/data/evaluation/eval_dataset_56.json` (`44` answerable across *Direct*, *Rephrased*, *Cross-Document*, *Ambiguous*, and *Misleading*; `12` negative across *Out-of-Scope* and *Prompt-Injection*):
   - Used for **zero-cost Top-K (`3, 5, 8, 10`) & Relevance Threshold (`0.30`–`0.50`) sweeps** against ChromaDB (`Top-8` achieved **`100.0%` Cross-Document recall (`8/8`)**, `100.0%` ExactDocPage hit rate, `0.966` MRR, `27.7 ms` avg search vs. `75.0%` `6/8` Cross-Doc at `Top-3`/`Top-5`).
   - Used for the **zero-cost Mocked Baseline (`mock_d01c867b`, `56q`, `Top-8`)**: `48.2%` overall pass rate, `100.0%` retrieval accuracy, `97.7%` citation accuracy, `66.7%` Layer-1 refusal accuracy, `26.6 ms` avg latency. *(Note: Mocked mode skips LLM synthesis and echoes raw chunk excerpts, so multi-fact natural-language grading reflects retrieval gating only.)*

2. **Stratified 14-Question Live Gemini Evaluation (`quick_14`)** — `gemini-3.5-flash-lite` end-to-end RAG evaluation across all 7 categories (`2` questions per category):

| Metric (`quick_14` @ `0.42` Threshold) | Stage 4 Baseline (`live_c199e5b9`) | Stage 5 Hardened (`live_a6f8f289`, `Top-8`) | Delta |
| :--- | :---: | :---: | :---: |
| **Overall Pass Rate** | `92.9%` (`13/14`) | **`100.0%` (`14/14`)** | **`+7.1 pts`** |
| **Answer Correctness** | `92.9%` | **`100.0%`** | **`+7.1 pts`** |
| **Retrieval Accuracy** | `100.0%` | **`100.0%`** | `0.0 pts` |
| **Citation Accuracy** | `90.0%` | **`100.0%`** | **`+10.0 pts`** |
| **Faithfulness** | `100.0%` | **`100.0%`** | `0.0 pts` |
| **Refusal Accuracy** | `100.0%` | **`100.0%`** | `0.0 pts` |
| **Avg Latency (All / LLM Calls)** | `2821 ms` / `3941 ms` | **`2525 ms` / `3526 ms`** | **`-10.5%`** |
| **Ambiguous (`EVAL-35`)** | Failed (`insufficient_context`) | **Passed (`3` verified citations + follow-ups)** | **Fixed** |

> **Threshold Re-Evaluation (`56q`):** Retaining `0.42` achieved the peak Layer-1 gate **F1 of `0.945`** (`97.7%` TPR / `66.7%` TNR, `82.2%` Balanced Accuracy); paired with Layer-2 LLM grounding verification, end-to-end refusal accuracy reaches **`100.0%`**.

### Stage 6A.1: Real-World Question Robustness & Semantic Consistency (`180q` + `60q` Unseen)

To verify that employees asking the same policy question in different ways (canonical, synonym, informal, spelling typos, incomplete fragments, and indirect scenarios) receive consistent, factual answers, PolicyLens AI adds a dedicated **Question Robustness** suite (interactive dashboard inside `/evaluation`):

- **180-Question Paraphrase Retrieval Set** (`30` core questions across all 6 TechNova PDFs × `6` phrasings) + **`12` Edge Cases** (`4` Ambiguous, `4` Misleading premises, `4` Unrelated/out-of-scope).
- **60-Question Representative Live Gemini Subset** (`10` core groups covering all 6 PDFs × `6` phrasings) + **60-Question Fresh Unseen Validation Set** (`12` new topics × `5` phrasing types never used during tuning).

| Metric (`Top-8`, `0.42` Threshold Preserved) | Before Baseline (`rob_baseline_2f26c7`) | After General RAG Upgrade (`rob_improved_8acc60`) | Fresh Unseen `60q` (`rob_unseen_669a24`) |
| :--- | :---: | :---: | :---: |
| **180q Retrieval Hit Rate** | `96.7%` (`174/180`) | **`100.0%` (`180/180`)** | **`100.0%` (`180/180` corpus sweep)** |
| **180q Threshold False-Refusal Risks (`< 0.42`)** | `35/180` (`23` typos) | **`0/180`** | **`0/180`** |
| **Live Answer Correctness (`60q`)** | `83.3%` (`50/60`) | **`100.0%` (`60/60`)** | **`100.0%` (`60/60`)** |
| **Paraphrase Group Consistency (All Variations)** | `10.0%` (`1/10`) | **`100.0%` (`10/10`)** | **`100.0%` (`12/12`)** |
| **Mean Intra-Group Agreement** | `81.7%` | **`100.0%`** | **`100.0%`** |
| **Citation Accuracy (PDF & Page Verified)** | `85.0%` (`51/60`) | **`100.0%` (`60/60`)** | **`100.0%` (`60/60`)** |
| **Live False Refusals** | `9/60` (`15.0%`) | **`0/60` (`0.0%`)** | **`0/60` (`0.0%`)** |
| **Hallucinations** | `1/60` (`1.7%`)* | **`0/60` (`0.0%`)** | **`0/60` (`0.0%`)** |
| **Edge Cases (`Ambiguous` / `Misleading` / `Unrelated`)** | `7/12` (`1/4` · `2/4` · `4/4`) | **`12/12` (`4/4` · `4/4` · `4/4`)** | — |
| **Avg End-to-End Latency** | `3282 ms` | `4456 ms` | **`1908 ms`** |

*\*Baseline `1/60` hallucination and `EDGE-MIS-01` were evaluator false positives on echoed scenario numbers / negated false premises before the Stage 6A.1 evaluator fix. Root causes solved generally (zero hardcoded test answers): corpus-vocabulary fuzzy typo repair, general English synonym/shorthand expansion, dual-query semantic search + rare-term lexical reranking, and intra-chunk sentence-level max-sim evaluation when multi-rule chunks dilute cosine similarity below `0.42`.*

### Stage 6A.2: Independent Audit Corrections & Strict Claim Verification

Independent source-code review identified weaknesses in Stage 6A.1's numeric verifier, prompt escaping, refusal output filtering, and Node/proxy portability. All corrections are now implemented and verified (Stage 6A.1 snapshots preserved under `backend/data/evaluation/robustness/stage6a1_*.json`):

- **Claim-Level Verification (`backend/app/services/claim_verifier.py`):** Exact word-boundary quantity + unit (`days`/`workdays`/`hours`/`minutes`/`weeks`/`$`) + modifier (`calendar` vs. `working`/`business`) matching, policy-category binding (`leave_type`, `benefit_item`, `employment_status`), strict question-number echo discipline (only allowed in negated false-premise corrections, hypothetical scenario clauses, or exact `|ev - q|` delta clauses), and non-numeric contradiction/polarity detection (e.g., mandatory anchor days vs. unrestricted remote work every day). Removed the uncited same-page chunk fallback in both `rag_service.py` and `evaluation_service.py`.
- **Prompt Escaping & Refusal Hardening:** `escape_prompt_delimiters()` now uses `html.escape(..., quote=True)` across **both** chunk content and metadata (`chunk_id`, `document_name`, `page_number`, `similarity`). Model-generated refusals (`answered=false`) and their clarifying follow-ups are screened with `refusal_contains_unsupported_claims()`.
- **Node.js Compatibility & HTTPS Proxy:** Replaced `--experimental-strip-types` with `esbuild`-bundled `dist/server.mjs` (`"engines": { "node": "^20.19.0 || >=22.12.0" }` matching Vite `8.4.4`, `esbuild@^0.28.0`), added full `node:https` TLS proxying/health probing with RFC 6066 hostname-only SNI and `x-forwarded-*` headers, pinned `torch==2.16.0` in `server.ts` bootstrap, and replaced `__dirname` in `vite.config.ts` with `fileURLToPath` + `secure: true`.
- **Stage 6A.2 Regression & Live Retest Results** (`51/51` pytest passing, `7.04 ms/answer` pure verifier CPU overhead):
  - **180q Retrieval Sweep:** **`100.0%` (`180/180`)**, `0/180` false-refusal risks.
  - **60q Existing Robustness (`rob_improved_725039`):** Answer `96.7%` (`58/60`), Group Consistency `90.0%` (`9/10`, Mean Agree `96.7%`), Citation `98.3%`, Hallucinations **`0/60`**, Edge `10/12`, Avg Latency **`1343 ms`** (initial 2 false refusals — `CORE-17_INDIRECT_SCENARIO` *"16 days ago"* and `EDGE-AMB-03` *"workdays"* — fixed cleanly and re-verified live `grounded=True`).
  - **60q Fresh Unseen Validation (`rob_unseen_b64111`):** Answer **`98.3%` (`59/60`)**, Group Consistency **`91.7%` (`11/12`, Mean Agree `98.3%`)**, Citation **`98.3%`**, Hallucinations **`0/60`**, Avg Latency **`1305 ms`** (1 strict fail-closed refusal on `UNSEEN-11_INDIRECT_SCENARIO` computing `9:22 - 9:00 = 22 min` from clock times).

### Stage 6A.3: Unseen Document Generalization (`NexaCore Technologies`, `60q` Frozen Baseline)

To prove PolicyLens AI is not overfit to TechNova Solutions, **6 entirely new fictional policy PDFs** (`NexaCore Technologies Inc.`, `12` pages / `25` chunks in `backend/data/test_fixtures/nexacore/`) with distinct rules, terminology (`Paid Rest Allowance`, `Wellness Credits`, `Hub Days`, `Ramp Period`), and layouts were uploaded via the authenticated REST API alongside TechNova (**`12` docs / `54` vectors**), then evaluated against a frozen `60`-question benchmark (`nexacore_dataset_60.json`, SHA-256 `a0b1f6a5fe0e96b70ef00bed964cd0e739a3e3e182364e8dd72bdaf7f9cfb2bf`) with **zero RAG changes prior to recording the baseline**:

| Metric (`gen_nc_20261219_115542`, `Top-8`, `0.42` Threshold) | Result | Notes |
| :--- | :---: | :--- |
| **Automated Strict Scorer** | `44/60` (`73.3%`) | Strict substring scorer (see manual audit below) |
| **Independent Manual Semantic Audit** | **`48/60` (`80.0%`) exact** | **`50/60` (`83.3%`)** incl. `2` minor-omission partials; **`0` hallucinations** |
| **Retrieval Accuracy (Answerable)** | **`98.2%`** (`53/54`) | Single typo miss on `/api/search` (`NC-TYP-02`, hit by `/api/chat`) |
| **Citation Accuracy / OOS Refusal** | `81.5%` / **`100.0%` (`6/6`)** | All `4/4` paraphrase groups **`100.0%`** consistent |
| **False Refusals & Cross-Company Leaks** | `10` refusals · `1` leak | `9` `unverified_claim_grounding` + `1` typo `< 0.42`; `NC-MIS-01` cited TechNova `$65` vs NexaCore `$85` |
| **Avg Latency** | **`1110.8 ms`** | `60` live Gemini calls (with `2` transient `429` retries) |

- **Conflict & Scoping (`10` live tests, both companies indexed):** Company-named queries: **`2/2`** clean; `doc_id`-scoped: **`2/4`** clean (both parental leave refusals were caused by the `%` regex bug below, affecting **both** NexaCore and TechNova); unscoped ambiguous: `1` compared both (`$65` vs `$85`), `1` silently answered TechNova only (`2 hrs` vs `1 hr`), `2` refused.
- **Persistence, Deletion & Restoration:** Unauthenticated upload/delete returned **`HTTP 401`**, duplicate upload **`HTTP 409`**. Cold restart preserved `12` docs / `54` vectors. Deleting `NexaCore_Time_Away_Guide.pdf` dropped ChromaDB to `11` docs / `49` vectors and caused live post-restart Sabbatical `/api/chat` to refuse cleanly (`insufficient_context`, `0` citations). Remaining NexaCore PDFs were deleted so the demo workspace is restored cleanly to **`6` TechNova docs / `29` chunks / `29` vectors**.
- **3 Post-Baseline General Bugs Fixed in `claim_verifier.py`:** (1) `%` word-boundary regex (`\b` never matched `%`), (2) `.0x` multiplier normalization (`2.0x` -> `2`), and (3) nearest `working`/`business` vs `calendar` modifier (avoiding `"per calendar year"` overriding `"working days"`). Regression tests added in `backend/tests/test_generalization_stage6a3.py`. Interactive report available in `/evaluation` (**Unseen Document Generalization**).

### Stage 6A.4: Multi-Company Workspaces, Data Isolation & Generalization Improvements

PolicyLens AI now supports **persistent multi-company workspaces** with strict server-side isolation across every document, chunk, vector, search query, chat request, citation, and evaluation run, preserving **TechNova Solutions** (`ws-technova-default`, `6` PDFs / `29` chunks / `29` vectors) as the default demo workspace alongside **NexaCore Technologies** (`6` PDFs / `25` chunks / `25` vectors).

- **Workspace Management & Server-Side Isolation:** Added `workspace_store.py`, `/api/workspaces` CRUD (`GET`, `POST`, `PATCH`, `DELETE` — admin-protected mutations, default-workspace delete guard, cascading disk/ChromaDB cleanup), workspace visibility (`private` by default for new workspaces; `public_demo` reserved for fictional demo corpora), workspace-scoped RBAC Bearer verification (`401`/`403`), invalid/traversal validation (`400`/`404`), and cross-workspace `doc_id` rejection (`404`). Frontend adds a header **Workspace Selector**, admin-gated **Manage Workspaces** modal, and workspace-namespaced local chat history (preserving legacy TechNova history).
- **Evaluation Report Separation:** Shared fictional benchmarks (`GET /api/evaluation/dataset`, `/robustness`, `/generalization`) explicitly return `report_scope: "shared_fictional_benchmark"` with company attribution. Running TechNova-only benchmark mutations (`POST /api/evaluation/retrieval-analysis`, `/run`, `/robustness/retrieval-sweep`) against any non-default workspace is rejected with `HTTP 400`, private workspace `/overview` requires authorization (`401`/`403`), `history.json` caps entries **per workspace (`20` each)**, and `CSV` exports include `workspace_id`.
- **Generalization Upgrades (Zero Hardcoded Company Rules):**
  - **Chunk-Boundary Promotion:** Expands split chunks with immediately adjacent same-doc/same-workspace continuation chunks and explicitly promotes them into `citations` when needed to ground an answer.
  - **Safe Deterministic Arithmetic (Zero `eval()`):** Supports clock-time deltas (e.g., `10:18 - 10:00 = 18 min`), calendar date intervals, percentage-of-user-amount calculations (e.g., `25% of $800 = $200`), and scenario deltas (`_NUMBER_TOKEN_RE` also fixed for sentence-ending periods such as `$800.`).
  - **Evaluator Scoring Fixes:** Added word-boundary matching (preventing `"2 hours"` matching `"12 hours"`) and expanded negated forbidden-phrase handling (`"do not permit rollover"`).
- **Cross-Workspace Isolation Verification (`18/18` Passed, `0` Leaks):** Offline auth/RBAC/validation/doc-scope suite (`ISO-01`..`ISO-10`: `401`, `403`, `400`, `404`) + live conflicting-policy chat & vector search suite (`ISO-11`..`ISO-18`: internet `$65` vs `$85`, mandatory office days `Tuesday–Thursday` vs `Monday/Thursday`, parental leave `16/8` vs `18/10`, and cross-company search queries) — **`18/18` passed, `0` cross-workspace leaks**.

| Metric (`Top-8`, `0.42` Threshold) | 6A.3 Baseline (`gen_nc_20261219_115542`) | 6A.3 Rescored (Fixed Evaluator) | 6A.4 Retest (`gen_nc_6a4_60q_20261221_131023`) | 6A.4 Fresh Unseen `20q` (`gen_nc_6a4_unseen20_20261221_131245`) |
| :--- | :---: | :---: | :---: | :---: |
| **Overall Automated Pass Rate** | `44/60` (`73.3%`) | `45/60` (`75.0%`) | **`55/60` (`91.7%`)** | **`18/20` (`90.0%`)** |
| **Manual Semantic Audit (`60q`)** | `48/60` (`80.0%`) exact | — | **`57/60` (`95.0%`) exact** (`59/60` incl. 2 partial)* | — |
| **Retrieval Accuracy (Answerable)** | `98.2%` (`53/54`) | `98.2%` | **`98.2%`** (`53/54`) | **`100.0%`** (`18/18`) |
| **Citation Accuracy (Answerable)** | `81.5%` (`44/54`) | `81.5%` | **`98.2%`** (`53/54`) | **`94.4%`** (`17/18`) |
| **Answer Correctness (In-Scope)** | `72.2%` | `74.1%` | **`92.6%`** | **`88.9%`** |
| **OOS Refusal Accuracy** | `100.0%` (`6/6`) | `100.0%` | **`100.0%`** (`6/6`) | **`100.0%`** (`2/2`) |
| **Paraphrase Group Consistency** | `4/4` (`100.0%`) | `4/4` | **`4/4` (`100.0%`)** | — |
| **False Refusals / Hallucinations** | `10` / `0` | `10` / `0` | **`1`** / **`0`** | **`1`** / **`0`** |
| **Cross-Company Leaks** | `1` (`NC-MIS-01`) | `1` | **`0`** | **`0`** |
| **Avg End-to-End Latency** | `1110.8 ms` | `1110.8 ms` | `3104.5 ms` | `2943.9 ms` |

*\*Honest inspection of the 5 automated misses in `gen_nc_6a4_60q_20261221_131023`: `NC-XDC-01` answered `Day 112` Confirmation Review accurately verbatim from the PDF (frozen check sought `"120"` from Ramp Period duration); `NC-TYP-02` answered and cited `NexaCore_Calendar_And_Observances.pdf, p. 1` accurately (raw `/api/search` retrieval probe lacks the RAG typo normalizer); `NC-DIR-09` (`15 working days`) and `NC-MIS-06` (`1 hour`, `3 minutes`) answered the asked rules accurately while omitting optional notice/police-report details; `NC-TYP-05` was a genuine false refusal (`top_sim = 0.3328 < 0.42`, embedding dilution on a multi-row security table). On the fresh unseen `20q` set, `NC-U-07` was a genuine heavy-typo retrieval miss (`top_sim = 0.2343 < 0.24` sentence gate) and `NC-U-12` stated `25% capped at $300` without printing `$200`.*

---

## Beginner Guide: Download ZIP, Open in VS Code & Upload to GitHub

Follow these steps if you downloaded this project as a ZIP or exported it from your workspace:

### 1. Download & Extract the Project
1. Download the project archive as a `.zip` file to your computer (e.g., `Downloads\policylens-ai.zip`).
2. Right-click the `.zip` file -> **Extract All...** into a clean folder such as `C:\Projects\policylens-ai`.
3. Open **VS Code** -> **File -> Open Folder...** -> select `C:\Projects\policylens-ai`.

### 2. Verify No Secrets Are Inside Your Folder
Before uploading to GitHub, open the VS Code Terminal (`Ctrl+\``) and make sure:
- Neither `.env`, `backend/.env`, nor `backend/data/.auth_admin.json` exists in your folder when staging files (`.gitignore` already blocks them automatically if you create `backend/.env` locally).
- Never paste your real `GEMINI_API_KEY` or `ADMIN_PASSCODE` into `.env.example`, `README.md`, or code files.

### 3. Upload to GitHub
#### Option 1 — Using Git in VS Code Terminal
1. Create a new **empty** repository on [github.com/new](https://github.com/new) (for example, `policylens-ai` — do **not** check "Add a README file").
2. Run these commands inside VS Code Terminal from the project root:
   ```powershell
   git init
   git branch -M main

   # Preview what will be committed (verify NO .env, .venv, node_modules, or chroma_db appear)
   git status

   git add .
   git commit -m "Initial commit: PolicyLens AI RAG workspace (Stage 6A)"
   git remote add origin https://github.com/<YOUR-USERNAME>/policylens-ai.git
   git push -u origin main
   ```

#### Option 2 — Using GitHub Desktop (No Command Line Needed)
1. Open **GitHub Desktop** -> **File -> Add Local Repository...** -> select `C:\Projects\policylens-ai`.
2. If prompted that it is not a Git repository, click **Create a repository here** (keep `.gitignore` intact).
3. Review the changed files list on the left to verify `.env`, `node_modules`, and `.venv` are not listed.
4. Enter a commit message (e.g., `Initial commit: PolicyLens AI`), click **Commit to main**, then click **Publish repository**.

---

## Remaining Limitations

1. **Admin-Only Login (No Member Accounts or Invitations Yet)**: While the backend verifies HMAC-SHA256 Bearer tokens carrying `role: "member"` and `workspace_ids` scopes, **user accounts, member sign-in, password storage, and member invitation/revocation workflows are NOT implemented yet**. Today, `/api/auth/login` authenticates a single **Admin Passcode** (`role: "admin"`, `workspace_ids: ["*"]`). Do not treat this release as full enterprise multi-user IAM.
2. **Single-Turn Q&A Context**: Each `POST /api/chat` call evaluates one standalone question; `localStorage` chat history is strictly a client-side archive rather than multi-turn conversational memory.
3. **Single-Process Rate Limiting & Ephemeral Session Secret Fallback**: Sliding-window rate limits and the auto-generated `SESSION_SECRET` fallback live in FastAPI process memory; set persistent `ADMIN_PASSCODE` and `SESSION_SECRET` values in `backend/.env` for production/multi-restart environments (`ENVIRONMENT=production` logs startup warnings if omitted), and front with Redis/an API gateway for multi-worker deployments.
4. **Rule-Based Automated Grading & Live Scope**: Automated grading relies on deterministic fact-group matching and numeric consistency checks; the Stage 5 live score (`100.0%`, `14/14`) reflects the stratified `quick_14` subset (`full_56` live runs remain gated behind explicit user confirmation to avoid accidental API spend).
5. **Text-Selectable PDFs Only**: Scanned image-only PDFs without embedded text return `422 Unprocessable Entity` (OCR is out of scope for v1).
6. **Low-RAM Container Caution**: Loading PyTorch + SentenceTransformers uses ~1 GB RAM per Python process; on 4 GB Linux containers without swap, stop background `uvicorn` before executing CLI `pytest` or evaluation scripts.
7. **Strict Chunk-Boundary & Heavy-Typo Embedding Dilution:** Removing uncited same-page fallbacks intentionally keeps grounding strict (Stage 6A.4 explicitly promotes adjacent continuation chunks when needed and supports safe deterministic arithmetic). However, very dense multi-row security tables or severe multi-word typos (`NC-TYP-05` at `0.3328`, `NC-U-07` at `0.2343`) can still fall below the `0.42` cosine threshold / `0.24` sentence-level gate in `all-MiniLM-L6-v2`, and raw `/api/search` does not apply the RAG fuzzy-typo normalizer used by `/api/chat`.
8. **Live API Latency & Workspace JSON Storage:** Latency in Stage 6A.4 (`~2.9–3.1 s` avg) reflected occasional upstream `502`/`504` retries and slightly larger chunk-expanded prompts; workspace metadata (`backend/data/workspaces.json`) and rate-limit buckets are designed for single-node deployments rather than distributed multi-worker clusters.

---

## Additional Documentation

- [Product Requirements Document (`docs/PRD.md`)](docs/PRD.md)
- [Technical Design (`backend/app/docs/TECHNICAL_DESIGN.md`)](backend/app/docs/TECHNICAL_DESIGN.md)
- [Development Plan & Changelog (`docs/DEVELOPMENT_PLAN.md`)](docs/DEVELOPMENT_PLAN.md)
