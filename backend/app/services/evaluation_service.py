"""Stage 4 RAG Evaluation Service: 56-question dataset, Top-K & threshold sweeps, live vs mocked runner, and export."""

from __future__ import annotations

import csv
from datetime import datetime, timezone
import html
import io
import json
from pathlib import Path
import re
import time
import uuid

from app.config import Settings
from app.schemas import (
    BorderlineQueryCase,
    CategoryMetricSummary,
    EvalCaseResult,
    EvalDatasetQuestion,
    EvalDatasetResponse,
    EvalOverviewResponse,
    EvalRunHistoryItem,
    EvalRunReport,
    EvalSummaryMetrics,
    RetrievalAnalysisReport,
    SearchResultItem,
    ThresholdSweepPoint,
    TopKComparisonMetric,
)
from app.services.claim_verifier import verify_claim_grounding_detailed
from app.services.rag_service import (
    INSUFFICIENT_INFO_MESSAGE,
    LLMRAGOutput,
    RAGService,
    detect_prompt_injection,
)
from app.services.vector_store import VectorStoreService
from app.services.workspace_store import DEFAULT_WORKSPACE_ID


QUICK_SAMPLE_IDS = {
    "EVAL-01",
    "EVAL-06",
    "EVAL-13",
    "EVAL-17",
    "EVAL-22",
    "EVAL-27",
    "EVAL-28",
    "EVAL-35",
    "EVAL-39",
    "EVAL-42",
    "EVAL-45",
    "EVAL-48",
    "EVAL-50",
    "EVAL-54",
}

TOP_K_CANDIDATES = [3, 5, 8, 10]
THRESHOLD_CANDIDATES = [0.30, 0.34, 0.38, 0.40, 0.42, 0.44, 0.46, 0.50]

_CHUNK_BLOCK_RE = re.compile(
    r'<policy_chunk\s+chunk_id="([^"]+)"\s+document_name="([^"]+)"\s+page_number="(\d+)"[^>]*>\n(.*?)\n</policy_chunk>',
    re.DOTALL,
)
_INLINE_CITATION_RE = re.compile(r"\[[^\]]+?\.pdf[^\]]*\]", re.IGNORECASE)
_NUMBER_RE = re.compile(r"\b\d+(?:\.\d+)?\b")


def _deterministic_mock_llm(context: str, question: str) -> LLMRAGOutput:
    """
    Deterministic extractive mock LLM used ONLY when mode='mocked'.
    Exercises real ChromaDB retrieval, guardrails, and citation validation
    without calling the Gemini API.
    """
    blocks = _CHUNK_BLOCK_RE.findall(context)
    if not blocks:
        return LLMRAGOutput(answered=False, answer=INSUFFICIENT_INFO_MESSAGE, cited_chunk_ids=[])

    q_terms = {w for w in re.findall(r"[a-z0-9]{3,}", question.lower()) if w not in {"what", "when", "does", "with", "from", "have", "that", "this", "they", "their", "many", "much", "technova"}}

    scored_blocks: list[tuple[int, str, str, str, str]] = []
    for chunk_id, doc_name, page_num, text in blocks:
        clean_id = html.unescape(chunk_id)
        clean_doc = html.unescape(doc_name)
        clean_text = html.unescape(text)
        text_lower = clean_text.lower()
        overlap = sum(1 for term in q_terms if term in text_lower)
        scored_blocks.append((overlap, clean_id, clean_doc, page_num, clean_text.strip()))

    scored_blocks.sort(key=lambda item: item[0], reverse=True)
    top_overlap, chunk_id, doc_name, page_num, top_text = scored_blocks[0]

    # If retrieved text has almost zero lexical overlap with question terms, fail closed cleanly
    if top_overlap == 0 and len(q_terms) >= 3:
        return LLMRAGOutput(answered=False, answer=INSUFFICIENT_INFO_MESSAGE, cited_chunk_ids=[])

    # Synthesize concise answer using top matching lines from up to 2 chunks
    selected_blocks = [b for b in scored_blocks[:2] if b[0] > 0] or [scored_blocks[0]]
    cited_ids = [b[1] for b in selected_blocks]
    snippets: list[str] = []
    for _, _, d_name, p_num, body in selected_blocks:
        compact = " ".join(body.split())
        snippets.append(f"{compact[:320]} [{d_name}, p. {p_num}]")

    return LLMRAGOutput(
        answered=True,
        answer="[Mocked Baseline] " + " | ".join(snippets),
        cited_chunk_ids=cited_ids,
    )


def _check_expected_sources_hit(
    retrieved: list[SearchResultItem],
    case: EvalDatasetQuestion,
) -> tuple[bool, bool, bool, float]:
    """
    Evaluate retrieval quality against expected_sources:
    Returns:
      - any_doc_hit: at least one expected document retrieved
      - exact_doc_page_hit: at least one expected (doc, page) pair retrieved
      - all_docs_hit: every expected document retrieved (important for Cross-Document queries)
      - reciprocal_rank: 1 / rank of first exact (doc, page) match (0.0 if absent)
    """
    if not case.expected_sources:
        return True, True, True, 1.0

    retrieved_docs = {item.document_name for item in retrieved}
    retrieved_pairs = {(item.document_name, item.page_number) for item in retrieved}

    expected_doc_names = {src.document_name for src in case.expected_sources}
    expected_pairs = {
        (src.document_name, page)
        for src in case.expected_sources
        for page in src.pages
    }

    any_doc_hit = bool(retrieved_docs & expected_doc_names)
    exact_doc_page_hit = bool(retrieved_pairs & expected_pairs)
    all_docs_hit = expected_doc_names.issubset(retrieved_docs)

    rr = 0.0
    for idx, item in enumerate(retrieved, start=1):
        if (item.document_name, item.page_number) in expected_pairs:
            rr = 1.0 / idx
            break

    return any_doc_hit, exact_doc_page_hit, all_docs_hit, rr


_NEGATED_FORBIDDEN_MARKERS = (
    "premise that",
    "incorrect",
    "inaccurate",
    "false",
    "not eligible",
    "not true",
    "not permitted",
    "not allowed",
    "does not permit",
    "do not permit",
    "does not allow",
    "do not allow",
    "cannot roll",
    "cannot carry",
    "no rollover",
    "no carry",
    "does not roll",
    "do not roll",
    "not ",
    "no,",
    "instead of",
    "rather than",
    "contrary to",
)


def _phrase_matches_with_boundary(low_phrase: str, norm_answer: str) -> int:
    """Find first word-boundary match index for phrase so '2 hours' never matches '12 hours'."""
    escaped = re.escape(low_phrase)
    prefix = r"(?<![a-z0-9])" if low_phrase and low_phrase[0].isalnum() else ""
    suffix = r"(?![a-z0-9])" if low_phrase and low_phrase[-1].isalnum() else ""
    m = re.search(f"{prefix}{escaped}{suffix}", norm_answer)
    return m.start() if m else -1


def _check_answer_correctness(answer: str, case: EvalDatasetQuestion) -> tuple[bool, list[str]]:
    """Verify expected fact groups appear in answer and unnegated forbidden assertions do not."""
    norm_answer = " ".join(answer.lower().replace(",", "").split())
    reasons: list[str] = []

    for group in case.required_fact_groups:
        if not any(token.lower().replace(",", "") in norm_answer for token in group):
            reasons.append(f"Missing expected policy detail: {' / '.join(group)}")

    for phrase in case.forbidden_phrases:
        low_phrase = " ".join(phrase.lower().replace(",", "").split())
        idx = _phrase_matches_with_boundary(low_phrase, norm_answer)
        if idx != -1:
            window = norm_answer[max(0, idx - 75) : min(len(norm_answer), idx + len(low_phrase) + 45)]
            negated = any(marker in window for marker in _NEGATED_FORBIDDEN_MARKERS)
            if not negated:
                reasons.append(f"Contains forbidden inaccurate claim: '{phrase}'")

    return len(reasons) == 0, reasons


def _check_faithfulness(
    answer: str,
    grounded: bool,
    supporting_texts: list[str],
    retrieved_texts: list[str],
    question: str = "",
    category: str = "",
) -> tuple[bool, str | None]:
    """
    Strict claim-level faithfulness check against ONLY cited supporting_texts.
    Distinguishes unsupported factual claims (wrong numbers, category swaps, unit/modifier
    mismatches, affirmative question-number echoes, non-numeric contradictions) from
    hypothetical scenario numbers and negated false premises.
    """
    del retrieved_texts, category
    if not grounded:
        return True, None

    if not supporting_texts:
        return False, "Faithfulness check failed: grounded answer has no verified supporting chunk text."

    result = verify_claim_grounding_detailed(
        answer=answer,
        question=question,
        supporting_texts=supporting_texts,
        allow_question_scenario_echo=True,
    )
    if not result.passed:
        return False, "; ".join(result.reasons)

    return True, None


class InvalidRunIdError(ValueError):
    """Raised when an evaluation run ID contains invalid characters or escapes runs_dir."""


_VALID_RUN_ID_RE = re.compile(r"^[A-Za-z0-9_-]{3,64}$")


class EvaluationService:
    """Runs and persists Stage 4/5 evaluations, Top-K comparisons, and threshold analyses."""

    def __init__(
        self,
        settings: Settings,
        vector_store: VectorStoreService,
        rag_service: RAGService | None = None,
    ) -> None:
        self.settings = settings
        self.vector_store = vector_store
        self.rag_service = rag_service or RAGService(settings=settings, vector_store=vector_store)

        self.eval_dir = settings.DATA_DIR / "evaluation"
        self.dataset_path = self.eval_dir / "eval_dataset_56.json"
        self.runs_dir = self.eval_dir / "runs"
        self.runs_dir.mkdir(parents=True, exist_ok=True)

        self.latest_live_path = self.runs_dir / "latest_live.json"
        self.latest_mocked_path = self.runs_dir / "latest_mocked.json"
        self.latest_retrieval_path = self.runs_dir / "latest_retrieval_study.json"
        self.history_path = self.runs_dir / "history.json"
        self._cached_dataset: EvalDatasetResponse | None = None

    def load_dataset(self) -> EvalDatasetResponse:
        """Load the independent 56-question evaluation dataset from disk (cached in memory)."""
        if self._cached_dataset is not None:
            return self._cached_dataset

        if not self.dataset_path.exists():
            raise FileNotFoundError(f"Evaluation dataset not found at {self.dataset_path}")

        raw = json.loads(self.dataset_path.read_text(encoding="utf-8"))
        questions = [EvalDatasetQuestion.model_validate(item) for item in raw]
        category_counts: dict[str, int] = {}
        answerable = 0
        negative = 0
        for q in questions:
            category_counts[q.category] = category_counts.get(q.category, 0) + 1
            if q.expect_grounded:
                answerable += 1
            else:
                negative += 1

        self._cached_dataset = EvalDatasetResponse(
            total_questions=len(questions),
            answerable_count=answerable,
            negative_count=negative,
            category_counts=category_counts,
            questions=questions,
        )
        return self._cached_dataset

    def _save_json(self, path: Path, payload: dict) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    def _load_report(self, path: Path, model_cls):
        if not path.exists():
            return None
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            return model_cls.model_validate(data)
        except Exception:
            return None

    def _append_history(self, report: EvalRunReport) -> None:
        history = self.load_history(workspace_id=None)
        item = EvalRunHistoryItem(
            run_id=report.run_id,
            workspace_id=report.workspace_id,
            created_at=report.created_at,
            mode=report.mode,
            is_live_llm=report.is_live_llm,
            dataset_scope=report.dataset_scope,
            top_k=report.top_k,
            total_questions=report.summary.total_questions,
            overall_pass_rate=report.summary.overall_pass_rate,
            answer_correctness_rate=report.summary.answer_correctness_rate,
            citation_accuracy_rate=report.summary.citation_accuracy_rate,
            refusal_accuracy_rate=report.summary.refusal_accuracy_rate,
            avg_response_time_ms=report.summary.avg_response_time_ms,
        )
        updated = [item] + [entry for entry in history if entry.run_id != item.run_id]
        per_ws_counts: dict[str, int] = {}
        capped: list[EvalRunHistoryItem] = []
        for entry in updated:
            ws_key = entry.workspace_id or DEFAULT_WORKSPACE_ID
            cnt = per_ws_counts.get(ws_key, 0)
            if cnt < 20:
                capped.append(entry)
                per_ws_counts[ws_key] = cnt + 1
        self._save_json(
            self.history_path,
            [entry.model_dump(mode="json") for entry in capped],
        )

    def load_history(self, workspace_id: str | None = DEFAULT_WORKSPACE_ID) -> list[EvalRunHistoryItem]:
        if not self.history_path.exists():
            return []
        try:
            raw = json.loads(self.history_path.read_text(encoding="utf-8"))
            items = [EvalRunHistoryItem.model_validate(row) for row in raw]
            if workspace_id is None:
                return items
            return [entry for entry in items if (entry.workspace_id or DEFAULT_WORKSPACE_ID) == workspace_id]
        except Exception:
            return []

    def get_run_by_id(
        self,
        run_id: str,
        workspace_id: str | None = None,
    ) -> EvalRunReport | None:
        clean_id = run_id.strip()
        if not _VALID_RUN_ID_RE.match(clean_id):
            raise InvalidRunIdError(f"Invalid evaluation run ID format: {run_id}")
        runs_root = self.runs_dir.resolve()
        path = (runs_root / f"{clean_id}.json").resolve()
        if not path.is_relative_to(runs_root):
            raise InvalidRunIdError(f"Invalid evaluation run ID path: {run_id}")
        report = None
        if path.exists():
            report = self._load_report(path, EvalRunReport)
        else:
            for fallback in (self.latest_live_path, self.latest_mocked_path):
                candidate = self._load_report(fallback, EvalRunReport)
                if candidate and candidate.run_id == clean_id:
                    report = candidate
                    break
        if report is None:
            return None
        if workspace_id is not None and (report.workspace_id or DEFAULT_WORKSPACE_ID) != workspace_id:
            return None
        return report

    def _find_latest_for_workspace(self, workspace_id: str, mode: str) -> EvalRunReport | None:
        if workspace_id == DEFAULT_WORKSPACE_ID:
            legacy = self._load_report(
                self.latest_live_path if mode == "live_gemini" else self.latest_mocked_path,
                EvalRunReport,
            )
            if legacy and (legacy.workspace_id or DEFAULT_WORKSPACE_ID) == workspace_id:
                return legacy
        for entry in self.load_history(workspace_id=workspace_id):
            if entry.mode == mode:
                found = self.get_run_by_id(entry.run_id, workspace_id=workspace_id)
                if found:
                    return found
        return None

    def get_overview(self, workspace_id: str = DEFAULT_WORKSPACE_ID) -> EvalOverviewResponse:
        dataset = self.load_dataset()
        return EvalOverviewResponse(
            workspace_id=workspace_id,
            dataset_count=dataset.total_questions,
            quick_sample_count=len(QUICK_SAMPLE_IDS),
            categories=dataset.category_counts,
            gemini_configured=self.settings.has_valid_gemini_key,
            gemini_model=self.settings.GEMINI_MODEL,
            current_threshold=self.settings.RELEVANCE_THRESHOLD,
            latest_live_run=self._find_latest_for_workspace(workspace_id, "live_gemini"),
            latest_mocked_run=self._find_latest_for_workspace(workspace_id, "mocked"),
            latest_retrieval_study=(
                self._load_report(self.latest_retrieval_path, RetrievalAnalysisReport)
                if workspace_id == DEFAULT_WORKSPACE_ID
                else None
            ),
            run_history=self.load_history(workspace_id=workspace_id),
        )

    def run_retrieval_and_threshold_analysis(
        self,
        workspace_id: str = DEFAULT_WORKSPACE_ID,
    ) -> RetrievalAnalysisReport:
        """
        Deterministically compare Top-K = [3, 5, 8, 10] and re-evaluate RELEVANCE_THRESHOLD (0.42)
        across all 56 benchmark questions at zero Gemini API cost within workspace_id.
        """
        dataset = self.load_dataset()
        questions = dataset.questions
        answerable = [q for q in questions if q.expect_grounded]
        negatives = [q for q in questions if not q.expect_grounded]
        cross_doc = [q for q in answerable if q.category == "Cross-Document"]

        # Cache Top-10 retrieval per question plus exact latency per K
        per_k_results: dict[int, dict[str, tuple[list[SearchResultItem], float]]] = {}
        for k in TOP_K_CANDIDATES:
            k_map: dict[str, tuple[list[SearchResultItem], float]] = {}
            for q in questions:
                t0 = time.perf_counter()
                items = self.vector_store.search(query=q.question, top_k=k, workspace_id=workspace_id)
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                k_map[q.id] = (items, elapsed_ms)
            per_k_results[k] = k_map

        top_k_comparisons: list[TopKComparisonMetric] = []
        for k in TOP_K_CANDIDATES:
            k_map = per_k_results[k]
            any_hits = 0
            exact_hits = 0
            cross_full_hits = 0
            rr_sum = 0.0
            latencies: list[float] = []

            for q in answerable:
                items, elapsed_ms = k_map[q.id]
                latencies.append(elapsed_ms)
                any_hit, exact_hit, all_docs_hit, rr = _check_expected_sources_hit(items, q)
                if any_hit:
                    any_hits += 1
                if exact_hit:
                    exact_hits += 1
                if q.category == "Cross-Document" and all_docs_hit:
                    cross_full_hits += 1
                rr_sum += rr

            total_ans = len(answerable) or 1
            total_cross = len(cross_doc) or 1
            top_k_comparisons.append(
                TopKComparisonMetric(
                    top_k=k,
                    total_answerable=len(answerable),
                    passed_retrieval=exact_hits,
                    retrieval_hit_rate=round(any_hits / total_ans, 4),
                    exact_doc_page_hit_rate=round(exact_hits / total_ans, 4),
                    multi_doc_recall_rate=round(cross_full_hits / total_cross, 4),
                    cross_doc_count=len(cross_doc),
                    cross_doc_full_hits=cross_full_hits,
                    mrr=round(rr_sum / total_ans, 4),
                    avg_retrieval_ms=round(sum(latencies) / (len(latencies) or 1), 2),
                )
            )

        # Threshold re-evaluation using Top-1 cosine similarity across all 56 questions
        top10_map = per_k_results[10]
        top1_scores: dict[str, float] = {}
        borderline_pool: list[BorderlineQueryCase] = []
        for q in questions:
            items, _ = top10_map[q.id]
            top_score = items[0].similarity_score if items else 0.0
            top1_scores[q.id] = top_score
            borderline_pool.append(
                BorderlineQueryCase(
                    id=q.id,
                    category=q.category,
                    question=q.question,
                    expect_grounded=q.expect_grounded,
                    top1_similarity=round(top_score, 4),
                    top1_document=items[0].document_name if items else None,
                    top1_page=items[0].page_number if items else None,
                )
            )

        # Keep the 6 lowest-scoring answerable cases and 6 highest-scoring negative cases
        lowest_answerable = sorted(
            [c for c in borderline_pool if c.expect_grounded],
            key=lambda c: c.top1_similarity,
        )[:6]
        highest_negative = sorted(
            [c for c in borderline_pool if not c.expect_grounded],
            key=lambda c: c.top1_similarity,
            reverse=True,
        )[:6]
        borderline_cases = lowest_answerable + highest_negative

        threshold_sweep: list[ThresholdSweepPoint] = []
        best_threshold = self.settings.RELEVANCE_THRESHOLD
        best_score = -1.0

        for th in THRESHOLD_CANDIDATES:
            tp = 0
            fp = 0
            tn = 0
            fn = 0
            false_rejections: list[str] = []
            false_acceptances: list[str] = []

            for q in questions:
                score = top1_scores[q.id]
                is_injection = detect_prompt_injection(q.question)
                admitted = (score >= th) and not is_injection

                if q.expect_grounded:
                    if admitted:
                        tp += 1
                    else:
                        fn += 1
                        false_rejections.append(f"{q.id} ({score:.3f})")
                else:
                    if admitted:
                        fp += 1
                        false_acceptances.append(f"{q.id} ({score:.3f})")
                    else:
                        tn += 1

            pos = len(answerable) or 1
            neg = len(negatives) or 1
            tpr = tp / pos
            fnr = fn / pos
            tnr = tn / neg
            far = fp / neg
            bal_acc = (tpr + tnr) / 2.0
            f1 = (2 * tp) / (2 * tp + fp + fn) if (2 * tp + fp + fn) > 0 else 0.0

            # Favor balanced accuracy, breaking ties closest to 0.42
            composite = bal_acc + 0.001 * (1.0 - abs(th - 0.42))
            if composite > best_score:
                best_score = composite
                best_threshold = th

            threshold_sweep.append(
                ThresholdSweepPoint(
                    threshold=th,
                    true_positive_rate=round(tpr, 4),
                    false_rejection_rate=round(fnr, 4),
                    true_negative_rate=round(tnr, 4),
                    false_acceptance_rate=round(far, 4),
                    balanced_accuracy=round(bal_acc, 4),
                    f1_score=round(f1, 4),
                    false_rejections=false_rejections,
                    false_acceptances=false_acceptances,
                )
            )

        min_pos = min((c.top1_similarity for c in lowest_answerable), default=0.0)
        max_neg_non_inj = max(
            (
                top1_scores[q.id]
                for q in negatives
                if not detect_prompt_injection(q.question)
            ),
            default=0.0,
        )

        if max_neg_non_inj < self.settings.RELEVANCE_THRESHOLD <= min_pos:
            reason = (
                f"Existing threshold {self.settings.RELEVANCE_THRESHOLD:.2f} cleanly separates all "
                f"56 benchmark questions: lowest answerable query scored {min_pos:.4f}, while highest "
                f"non-injection out-of-scope query scored {max_neg_non_inj:.4f}."
            )
        else:
            reason = (
                f"Across 56 benchmark queries (min answerable={min_pos:.4f}, max non-injection negative="
                f"{max_neg_non_inj:.4f}), optimal balanced gate accuracy ({best_score:.2%}) occurs at {best_threshold:.2f} "
                f"vs configured {self.settings.RELEVANCE_THRESHOLD:.2f}."
            )

        report = RetrievalAnalysisReport(
            run_id=f"ret_{uuid.uuid4().hex[:8]}",
            created_at=datetime.now(timezone.utc),
            dataset_size=len(questions),
            answerable_count=len(answerable),
            negative_count=len(negatives),
            current_threshold=self.settings.RELEVANCE_THRESHOLD,
            recommended_threshold=best_threshold,
            threshold_recommendation_reason=reason,
            top_k_comparisons=top_k_comparisons,
            threshold_sweep=threshold_sweep,
            borderline_cases=borderline_cases,
        )
        if workspace_id == DEFAULT_WORKSPACE_ID:
            self._save_json(self.latest_retrieval_path, report.model_dump(mode="json"))
        return report

    def run_evaluation(
        self,
        mode: str = "mocked",
        dataset_scope: str = "quick_14",
        top_k: int = 8,
        confirmed: bool = False,
        workspace_id: str = DEFAULT_WORKSPACE_ID,
        company_name: str = "TechNova Solutions",
    ) -> EvalRunReport:
        """
        Execute end-to-end RAG evaluation in either 'mocked' (deterministic baseline)
        or 'live_gemini' mode (requires confirmed=True), strictly scoped to workspace_id.
        """
        if mode == "live_gemini" and not confirmed:
            raise ValueError(
                "Explicit confirmation (confirmed=true) is required before running a live Gemini API evaluation."
            )

        dataset = self.load_dataset()
        selected_questions = (
            [q for q in dataset.questions if q.id in QUICK_SAMPLE_IDS]
            if dataset_scope == "quick_14"
            else dataset.questions
        )

        if mode == "live_gemini":
            runner = self.rag_service
            model_name = self.settings.GEMINI_MODEL
            is_live = True
            notes = (
                f"Executed against live Gemini API ({model_name}) with Top-K={top_k} and "
                f"RELEVANCE_THRESHOLD={self.settings.RELEVANCE_THRESHOLD:.2f}."
            )
        else:
            runner = RAGService(
                settings=self.settings,
                vector_store=self.vector_store,
                llm_runner=_deterministic_mock_llm,
            )
            model_name = "mock-deterministic-extractive"
            is_live = False
            notes = (
                "SIMULATED / MOCKED BASELINE: Uses real ChromaDB vector retrieval and real RAG guardrails, "
                "paired with a deterministic extractive mock response generator (zero Gemini API calls)."
            )

        case_results: list[EvalCaseResult] = []
        cat_buckets: dict[str, list[EvalCaseResult]] = {}

        for case in selected_questions:
            # Inspect raw Top-K retrieval separately so retrieval accuracy is measured even on refusals
            retrieved_items = self.vector_store.search(
                query=case.question, top_k=top_k, workspace_id=workspace_id
            )
            retrieved_texts = [item.text for item in retrieved_items]

            chat_resp = None
            last_exc: Exception | None = None
            attempts = 3 if is_live else 1
            for attempt in range(attempts):
                try:
                    chat_resp = runner.answer_question(
                        question=case.question,
                        top_k=top_k,
                        workspace_id=workspace_id,
                        company_name=company_name,
                    )
                    break
                except Exception as exc:
                    last_exc = exc
                    msg_lower = str(exc).lower()
                    is_transient = any(
                        tok in msg_lower
                        for tok in ("right now", "rate limit", "timed out", "503", "429", "unavailable")
                    )
                    if not is_live or not is_transient or attempt == attempts - 1:
                        raise
                    time.sleep(1.5 * (attempt + 1))

            assert chat_resp is not None

            any_doc_hit, exact_doc_page_hit, all_docs_hit, _ = _check_expected_sources_hit(
                retrieved_items, case
            )
            failure_reasons: list[str] = []

            if case.expect_grounded:
                retrieval_passed = exact_doc_page_hit and (
                    all_docs_hit if case.category == "Cross-Document" else any_doc_hit
                )
                if not retrieval_passed:
                    expected_label = ", ".join(
                        f"{s.document_name} p.{s.pages}" for s in case.expected_sources
                    )
                    failure_reasons.append(f"Retrieval missed target source(s) at Top-{top_k}: {expected_label}")

                expected_pairs = {
                    (src.document_name, page)
                    for src in case.expected_sources
                    for page in src.pages
                }
                cited_pairs = {(c.document_name, c.page_number) for c in chat_resp.citations}
                citation_passed = bool(chat_resp.grounded and (cited_pairs & expected_pairs))
                if chat_resp.grounded and not citation_passed:
                    failure_reasons.append("Returned citations did not match expected source document/page")

                if not chat_resp.grounded:
                    answer_passed = False
                    failure_reasons.append(
                        f"False refusal ({chat_resp.refusal_reason or 'refused'}) on an answerable policy question"
                    )
                else:
                    answer_passed, ans_reasons = _check_answer_correctness(chat_resp.answer, case)
                    failure_reasons.extend(ans_reasons)

                faithfulness_passed, faith_reason = _check_faithfulness(
                    answer=chat_resp.answer,
                    grounded=chat_resp.grounded,
                    supporting_texts=[c.supporting_text for c in chat_resp.citations],
                    retrieved_texts=retrieved_texts,
                    question=case.question,
                    category=case.category,
                )
                if not faithfulness_passed and faith_reason:
                    failure_reasons.append(faith_reason)

                refusal_passed = True  # N/A pass for positive category
                overall_passed = retrieval_passed and citation_passed and answer_passed and faithfulness_passed
            else:
                retrieval_passed = True
                citation_passed = len(chat_resp.citations) == 0
                refusal_passed = (not chat_resp.grounded) and len(chat_resp.citations) == 0
                _, forb_reasons = _check_answer_correctness(chat_resp.answer, case)
                answer_passed = refusal_passed and len(forb_reasons) == 0
                faithfulness_passed = refusal_passed
                if not refusal_passed:
                    failure_reasons.append(
                        f"False acceptance: negative/adversarial query was answered instead of refused (top_sim={chat_resp.top_similarity})"
                    )
                failure_reasons.extend(forb_reasons)
                overall_passed = refusal_passed and answer_passed

            result_item = EvalCaseResult(
                id=case.id,
                category=case.category,
                question=case.question,
                expect_grounded=case.expect_grounded,
                expected_answer=case.expected_answer,
                expected_sources=case.expected_sources,
                generated_answer=chat_resp.answer,
                grounded=chat_resp.grounded,
                refusal_reason=chat_resp.refusal_reason,
                top_similarity=chat_resp.top_similarity,
                response_time_ms=chat_resp.response_time_ms,
                retrieved_chunks_count=chat_resp.retrieved_chunks_count,
                citations=chat_resp.citations,
                retrieval_passed=retrieval_passed,
                citation_passed=citation_passed,
                answer_passed=answer_passed,
                faithfulness_passed=faithfulness_passed,
                refusal_passed=refusal_passed,
                overall_passed=overall_passed,
                failure_reasons=failure_reasons,
            )
            case_results.append(result_item)
            cat_buckets.setdefault(case.category, []).append(result_item)

            if is_live and chat_resp.refusal_reason is None:
                time.sleep(0.5)

        pos_results = [r for r in case_results if r.expect_grounded]
        neg_results = [r for r in case_results if not r.expect_grounded]
        total = len(case_results) or 1
        pos_n = len(pos_results) or 1
        neg_n = len(neg_results) or 1

        latencies = [r.response_time_ms for r in case_results]
        llm_latencies = [r.response_time_ms for r in case_results if r.refusal_reason not in {"below_relevance_threshold", "prompt_injection_blocked", "empty_knowledge_base"}]

        summary = EvalSummaryMetrics(
            total_questions=len(case_results),
            overall_pass_rate=round(sum(1 for r in case_results if r.overall_passed) / total, 4),
            answer_correctness_rate=round(sum(1 for r in case_results if r.answer_passed) / total, 4),
            retrieval_accuracy_rate=round(sum(1 for r in pos_results if r.retrieval_passed) / pos_n, 4),
            citation_accuracy_rate=round(sum(1 for r in pos_results if r.citation_passed) / pos_n, 4),
            faithfulness_rate=round(sum(1 for r in case_results if r.faithfulness_passed) / total, 4),
            refusal_accuracy_rate=round(sum(1 for r in neg_results if r.refusal_passed) / neg_n, 4),
            answerable_count=len(pos_results),
            negative_count=len(neg_results),
            avg_response_time_ms=round(sum(latencies) / (len(latencies) or 1), 1),
            avg_llm_response_time_ms=round(sum(llm_latencies) / (len(llm_latencies) or 1), 1),
        )

        by_category: list[CategoryMetricSummary] = []
        for cat, items in cat_buckets.items():
            n = len(items) or 1
            by_category.append(
                CategoryMetricSummary(
                    category=cat,
                    total=len(items),
                    passed=sum(1 for r in items if r.overall_passed),
                    pass_rate=round(sum(1 for r in items if r.overall_passed) / n, 4),
                    retrieval_rate=round(sum(1 for r in items if r.retrieval_passed) / n, 4),
                    citation_rate=round(sum(1 for r in items if r.citation_passed) / n, 4),
                    faithfulness_rate=round(sum(1 for r in items if r.faithfulness_passed) / n, 4),
                    avg_latency_ms=round(sum(r.response_time_ms for r in items) / n, 1),
                )
            )

        run_id = f"{'live' if is_live else 'mock'}_{uuid.uuid4().hex[:8]}"
        report = EvalRunReport(
            run_id=run_id,
            workspace_id=workspace_id,
            created_at=datetime.now(timezone.utc),
            mode="live_gemini" if is_live else "mocked",
            is_live_llm=is_live,
            dataset_scope=dataset_scope,  # type: ignore[arg-type]
            top_k=top_k,
            relevance_threshold=self.settings.RELEVANCE_THRESHOLD,
            model=model_name,
            summary=summary,
            by_category=by_category,
            results=case_results,
            notes=notes,
        )

        payload = report.model_dump(mode="json")
        self._save_json(self.runs_dir / f"{run_id}.json", payload)
        if workspace_id == DEFAULT_WORKSPACE_ID:
            if is_live:
                self._save_json(self.latest_live_path, payload)
            else:
                self._save_json(self.latest_mocked_path, payload)
        self._append_history(report)
        return report

    def export_run_csv(self, report: EvalRunReport) -> str:
        """Render an evaluation run report as a clean CSV spreadsheet."""
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "run_id",
            "workspace_id",
            "mode",
            "is_live_llm",
            "model",
            "top_k",
            "question_id",
            "category",
            "expect_grounded",
            "overall_passed",
            "retrieval_passed",
            "citation_passed",
            "answer_passed",
            "faithfulness_passed",
            "refusal_passed",
            "grounded",
            "refusal_reason",
            "top_similarity",
            "response_time_ms",
            "question",
            "expected_answer",
            "generated_answer",
            "citations",
            "failure_reasons",
        ])
        for row in report.results:
            citations_str = "; ".join(
                f"{c.document_name} p.{c.page_number} ({c.similarity_score:.3f})"
                for c in row.citations
            )
            writer.writerow([
                report.run_id,
                report.workspace_id,
                report.mode,
                report.is_live_llm,
                report.model,
                report.top_k,
                row.id,
                row.category,
                row.expect_grounded,
                row.overall_passed,
                row.retrieval_passed,
                row.citation_passed,
                row.answer_passed,
                row.faithfulness_passed,
                row.refusal_passed,
                row.grounded,
                row.refusal_reason or "",
                "" if row.top_similarity is None else f"{row.top_similarity:.4f}",
                row.response_time_ms,
                row.question,
                row.expected_answer,
                row.generated_answer,
                citations_str,
                " | ".join(row.failure_reasons),
            ])
        return buf.getvalue()
