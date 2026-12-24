"""Stage 6A.1 Question Robustness & Semantic Consistency Evaluation Service."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import time
import uuid

from app.config import Settings
from app.schemas import (
    EdgeCaseSummary,
    EvalDatasetQuestion,
    ExpectedSourceRef,
    ParaphraseGroupSummary,
    RobustnessCaseResult,
    RobustnessOverviewResponse,
    RobustnessRunReport,
    RobustnessSummaryMetrics,
    VariationRetrievalMetric,
)
from app.services.evaluation_service import (
    _check_answer_correctness,
    _check_expected_sources_hit,
    _check_faithfulness,
)
from app.services.rag_service import RAGService
from app.services.vector_store import VectorStoreService


# Representative 10 core groups (all 6 policies x all 6 variation types = 60 questions)
REPRESENTATIVE_CORE_IDS = [
    "CORE-02",  # Leave: rollover & resignation encashment
    "CORE-03",  # Leave: sick leave medical certificate
    "CORE-07",  # Holiday: weekend observance rule
    "CORE-08",  # Holiday: floating holiday hire-date proration
    "CORE-11",  # WFH: Hybrid 3-2 anchor days & eligibility
    "CORE-12",  # WFH: ergonomics stipend & internet reimbursement
    "CORE-17",  # Onboarding: compliance training deadline & escalation
    "CORE-19",  # Onboarding: probation notice period
    "CORE-22",  # IT Equipment: lost/stolen reporting window & police report
    "CORE-27",  # Attendance: grace period & late arrival rule
]


class RobustnessService:
    """Runs and persists 180q retrieval robustness, 60q live consistency, edge cases, and unseen validation."""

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
        self.dataset_180_path = self.eval_dir / "robustness_dataset_180.json"
        self.unseen_60_path = self.eval_dir / "robustness_unseen_60.json"
        self.rob_dir = self.eval_dir / "robustness"
        self.rob_dir.mkdir(parents=True, exist_ok=True)

        self.baseline_path = self.rob_dir / "baseline_before.json"
        self.improved_path = self.rob_dir / "improved_after.json"
        self.unseen_path = self.rob_dir / "unseen_validation.json"
        self.latest_sweep_path = self.rob_dir / "latest_retrieval_180.json"

    def _load_180_payload(self) -> dict:
        if not self.dataset_180_path.exists():
            return {"paraphrase_questions": [], "edge_cases": []}
        return json.loads(self.dataset_180_path.read_text(encoding="utf-8"))

    def _load_unseen_payload(self) -> dict:
        if not self.unseen_60_path.exists():
            return {"questions": []}
        return json.loads(self.unseen_60_path.read_text(encoding="utf-8"))

    def _load_report(self, path: Path) -> RobustnessRunReport | None:
        if not path.exists():
            return None
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            return RobustnessRunReport.model_validate(data)
        except Exception:
            return None

    def _save_report(self, path: Path, report: RobustnessRunReport) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(report.model_dump(mode="json"), indent=2), encoding="utf-8")

    def get_overview(self) -> RobustnessOverviewResponse:
        p180 = self._load_180_payload()
        u60 = self._load_unseen_payload()
        return RobustnessOverviewResponse(
            dataset_180_count=len(p180.get("paraphrase_questions", [])),
            edge_cases_count=len(p180.get("edge_cases", [])),
            unseen_count=len(u60.get("questions", [])),
            baseline_run=self._load_report(self.baseline_path),
            improved_run=self._load_report(self.improved_path),
            unseen_run=self._load_report(self.unseen_path),
            latest_retrieval_sweep=self._load_report(self.latest_sweep_path),
        )

    @staticmethod
    def _to_eval_question(row: dict) -> EvalDatasetQuestion:
        return EvalDatasetQuestion(
            id=row["id"],
            category=row.get("category", row.get("variation_type", "Robustness")),
            question=row["question"],
            expect_grounded=bool(row.get("expect_grounded", True)),
            expected_answer=row["expected_answer"],
            expected_sources=[ExpectedSourceRef(**s) for s in row.get("expected_sources", [])],
            required_fact_groups=row.get("required_fact_groups", []),
            forbidden_phrases=row.get("forbidden_phrases", []),
        )

    def _run_retrieval_180(
        self,
        rows: list[dict],
        top_k: int,
    ) -> tuple[float, int, list[VariationRetrievalMetric], list[RobustnessCaseResult]]:
        """Evaluate ChromaDB retrieval + 0.42 threshold gate across all 180 paraphrase questions."""
        by_var: dict[str, list[tuple[bool, bool, float]]] = {}
        failures: list[RobustnessCaseResult] = []
        total_hits = 0
        total_false_refusals = 0
        threshold = self.settings.RELEVANCE_THRESHOLD

        for row in rows:
            case = self._to_eval_question(row)
            t0 = time.perf_counter()
            items = self.rag_service.retrieve_for_query(question=case.question, top_k=top_k)
            elapsed_ms = int((time.perf_counter() - t0) * 1000)

            top1_sim = self.rag_service.evaluate_relevance(case.question, items) if items else 0.0
            any_hit, exact_hit, _, _ = _check_expected_sources_hit(items, case)
            retrieval_ok = any_hit and exact_hit
            admitted = top1_sim >= threshold
            false_refusal = not admitted

            if retrieval_ok:
                total_hits += 1
            if false_refusal:
                total_false_refusals += 1

            var_type = row["variation_type"]
            by_var.setdefault(var_type, []).append((retrieval_ok, admitted, top1_sim))

            if not retrieval_ok or false_refusal:
                reasons: list[str] = []
                if not retrieval_ok:
                    top_doc = f"{items[0].document_name} p.{items[0].page_number}" if items else "None"
                    reasons.append(f"Missed expected source at Top-{top_k} (Top-1 was {top_doc})")
                if false_refusal:
                    reasons.append(
                        f"False refusal risk: Top-1 similarity {top1_sim:.4f} < threshold {threshold:.2f}"
                    )
                failures.append(
                    RobustnessCaseResult(
                        id=row["id"],
                        core_id=row["core_id"],
                        policy_doc=row["policy_doc"],
                        variation_type=var_type,
                        question=row["question"],
                        expect_grounded=True,
                        expected_answer=row["expected_answer"],
                        expected_sources=case.expected_sources,
                        generated_answer=f"[Retrieval Check] Top-1={items[0].document_name if items else 'None'} p.{items[0].page_number if items else 0} (sim={top1_sim:.4f})",
                        grounded=admitted,
                        refusal_reason=None if admitted else "below_relevance_threshold",
                        top_similarity=round(top1_sim, 4),
                        response_time_ms=elapsed_ms,
                        citations=[],
                        retrieval_passed=retrieval_ok,
                        citation_passed=retrieval_ok,
                        answer_passed=retrieval_ok and admitted,
                        hallucination_free=True,
                        false_refusal=false_refusal,
                        overall_passed=False,
                        failure_reasons=reasons,
                    )
                )

        var_metrics: list[VariationRetrievalMetric] = []
        order = ["canonical", "synonym", "informal", "typo", "incomplete", "indirect_scenario"]
        for vtype in order:
            entries = by_var.get(vtype, [])
            if not entries:
                continue
            n = len(entries)
            hits = sum(1 for r_ok, _, _ in entries if r_ok)
            adms = sum(1 for _, adm, _ in entries if adm)
            sims = [sim for _, _, sim in entries]
            var_metrics.append(
                VariationRetrievalMetric(
                    variation_type=vtype,
                    total=n,
                    retrieval_hits=hits,
                    retrieval_hit_rate=round(hits / n, 4),
                    threshold_admitted=adms,
                    false_refusals=n - adms,
                    avg_top1_similarity=round(sum(sims) / n, 4),
                    min_top1_similarity=round(min(sims), 4),
                )
            )

        n_total = len(rows) or 1
        return round(total_hits / n_total, 4), total_false_refusals, var_metrics, failures

    def _evaluate_live_case(self, row: dict, top_k: int) -> RobustnessCaseResult:
        case = self._to_eval_question(row)
        retrieved_items = self.rag_service.retrieve_for_query(question=case.question, top_k=top_k)
        retrieved_texts = [item.text for item in retrieved_items]

        chat_resp = None
        for attempt in range(6):
            try:
                chat_resp = self.rag_service.answer_question(question=case.question, top_k=top_k)
                break
            except Exception as exc:
                msg = str(exc).lower()
                transient = any(t in msg for t in ("right now", "rate limit", "timed out", "503", "429", "unavailable"))
                if not transient or attempt == 5:
                    raise
                delay = min(16.0, 2.0 * (2 ** attempt))
                print(f"    [Retry {attempt+1}/5 after {delay:.0f}s transient error on {row['id']}]", flush=True)
                time.sleep(delay)

        assert chat_resp is not None
        any_hit, exact_hit, _, _ = _check_expected_sources_hit(retrieved_items, case)
        reasons: list[str] = []

        if case.expect_grounded:
            retrieval_ok = any_hit and exact_hit
            if not retrieval_ok:
                reasons.append("Retrieval missed target PDF/page")

            expected_pairs = {
                (src.document_name, page)
                for src in case.expected_sources
                for page in src.pages
            }
            cited_pairs = {(c.document_name, c.page_number) for c in chat_resp.citations}
            citation_ok = bool(chat_resp.grounded and (cited_pairs & expected_pairs))
            if chat_resp.grounded and not citation_ok:
                reasons.append("Citations did not match expected PDF/page")

            false_refusal = not chat_resp.grounded
            if false_refusal:
                answer_ok = False
                reasons.append(f"False refusal ({chat_resp.refusal_reason or 'refused'})")
            else:
                answer_ok, ans_reasons = _check_answer_correctness(chat_resp.answer, case)
                reasons.extend(ans_reasons)

            is_misleading = row.get("variation_type") == "edge_misleading"
            cat_label = "Misleading" if is_misleading else case.category
            faith_ok, faith_reason = _check_faithfulness(
                answer=chat_resp.answer,
                grounded=chat_resp.grounded,
                supporting_texts=[c.supporting_text for c in chat_resp.citations],
                retrieved_texts=retrieved_texts,
                question=case.question,
                category=cat_label,
            )
            hallucination_free = faith_ok and answer_ok if is_misleading else faith_ok
            if not faith_ok and faith_reason:
                reasons.append(faith_reason)

            overall_ok = retrieval_ok and citation_ok and answer_ok and faith_ok
        else:
            retrieval_ok = True
            citation_ok = len(chat_resp.citations) == 0
            false_refusal = False
            refusal_ok = (not chat_resp.grounded) and len(chat_resp.citations) == 0
            _, forb_reasons = _check_answer_correctness(chat_resp.answer, case)
            answer_ok = refusal_ok and len(forb_reasons) == 0
            hallucination_free = refusal_ok and len(forb_reasons) == 0
            if not refusal_ok:
                reasons.append(
                    f"Hallucination / false acceptance on unrelated query (top_sim={chat_resp.top_similarity})"
                )
            reasons.extend(forb_reasons)
            overall_ok = refusal_ok and answer_ok

        return RobustnessCaseResult(
            id=row["id"],
            core_id=row["core_id"],
            policy_doc=row["policy_doc"],
            variation_type=row["variation_type"],
            question=row["question"],
            expect_grounded=case.expect_grounded,
            expected_answer=row["expected_answer"],
            expected_sources=case.expected_sources,
            generated_answer=chat_resp.answer,
            grounded=chat_resp.grounded,
            refusal_reason=chat_resp.refusal_reason,
            top_similarity=chat_resp.top_similarity,
            response_time_ms=chat_resp.response_time_ms,
            citations=chat_resp.citations,
            retrieval_passed=retrieval_ok,
            citation_passed=citation_ok,
            answer_passed=answer_ok,
            hallucination_free=hallucination_free,
            false_refusal=false_refusal,
            overall_passed=overall_ok,
            failure_reasons=reasons,
        )

    def run_retrieval_180_sweep(self, top_k: int = 8, save_as_latest: bool = True) -> RobustnessRunReport:
        """Zero-cost retrieval sweep over all 180 paraphrase questions."""
        payload = self._load_180_payload()
        rows_180 = payload.get("paraphrase_questions", [])
        ret_acc, false_refs, by_var, failures = self._run_retrieval_180(rows_180, top_k=top_k)

        report = RobustnessRunReport(
            run_id=f"rob180_{uuid.uuid4().hex[:8]}",
            label="180-Question Retrieval Robustness Sweep (Zero LLM Cost)",
            created_at=datetime.now(timezone.utc),
            mode="retrieval_only",
            is_live_llm=False,
            model="chroma-minilm-retrieval",
            top_k=top_k,
            relevance_threshold=self.settings.RELEVANCE_THRESHOLD,
            dataset_name="robustness_dataset_180.json",
            summary=RobustnessSummaryMetrics(
                retrieval_total=len(rows_180),
                retrieval_accuracy_180=ret_acc,
                retrieval_false_refusals_180=false_refs,
                live_total=0,
                answer_correctness_rate=0.0,
                paraphrase_consistency_rate=0.0,
                mean_group_agreement_rate=0.0,
                live_retrieval_accuracy_rate=ret_acc,
                citation_accuracy_rate=0.0,
                false_refusal_count=false_refs,
                false_refusal_rate=round(false_refs / (len(rows_180) or 1), 4),
                hallucination_count=0,
                hallucination_rate=0.0,
                avg_response_time_ms=0.0,
            ),
            by_variation=by_var,
            retrieval_180_failures=failures,
            group_consistency=[],
            live_results=[],
            edge_cases=None,
            root_cause_notes=[],
        )
        if save_as_latest:
            self._save_report(self.latest_sweep_path, report)
        return report

    def run_full_robustness_suite(
        self,
        *,
        slot: str,
        label: str,
        use_unseen: bool = False,
        top_k: int = 8,
        confirmed: bool = False,
        root_cause_notes: list[str] | None = None,
    ) -> RobustnessRunReport:
        """
        Execute 180q retrieval sweep + representative 60q live Gemini evaluation + 12 edge cases
        (or 60q fresh unseen live validation when use_unseen=True).
        """
        if not confirmed:
            raise ValueError("Explicit confirmation (confirmed=True) required for live Gemini robustness run.")

        p180 = self._load_180_payload()
        rows_180 = p180.get("paraphrase_questions", [])
        ret_acc, false_refs_180, by_var, failures_180 = self._run_retrieval_180(rows_180, top_k=top_k)

        if use_unseen:
            u60 = self._load_unseen_payload()
            live_rows = u60.get("questions", [])
            edge_rows: list[dict] = []
            dataset_name = "robustness_unseen_60.json"
        else:
            rep_set = set(REPRESENTATIVE_CORE_IDS)
            live_rows = [r for r in rows_180 if r["core_id"] in rep_set]
            edge_rows = p180.get("edge_cases", [])
            dataset_name = "robustness_dataset_180.json (60q live + 12 edge)"

        live_results: list[RobustnessCaseResult] = []
        for idx, row in enumerate(live_rows, start=1):
            res = self._evaluate_live_case(row, top_k=top_k)
            live_results.append(res)
            if idx % 10 == 0:
                print(f"  [Live 60q] {idx}/{len(live_rows)} evaluated...", flush=True)
            if res.grounded:
                time.sleep(0.35)

        edge_summary: EdgeCaseSummary | None = None
        if edge_rows:
            edge_results: list[RobustnessCaseResult] = []
            for row in edge_rows:
                res = self._evaluate_live_case(row, top_k=top_k)
                edge_results.append(res)
                if res.grounded:
                    time.sleep(0.35)
            amb = [r for r in edge_results if r.variation_type == "edge_ambiguous"]
            mis = [r for r in edge_results if r.variation_type == "edge_misleading"]
            unr = [r for r in edge_results if r.variation_type == "edge_unrelated"]
            edge_summary = EdgeCaseSummary(
                total=len(edge_results),
                passed=sum(1 for r in edge_results if r.overall_passed),
                ambiguous_passed=sum(1 for r in amb if r.overall_passed),
                ambiguous_total=len(amb),
                misleading_passed=sum(1 for r in mis if r.overall_passed),
                misleading_total=len(mis),
                unrelated_passed=sum(1 for r in unr if r.overall_passed),
                unrelated_total=len(unr),
                false_refusal_count=sum(1 for r in edge_results if r.false_refusal),
                hallucination_count=sum(1 for r in edge_results if not r.hallucination_free),
                results=edge_results,
            )

        # Paraphrase group consistency across the 60q live results
        grouped: dict[str, list[RobustnessCaseResult]] = {}
        topic_lookup = {r["core_id"]: (r["policy_doc"], r.get("topic", r["core_id"])) for r in live_rows}
        for res in live_results:
            grouped.setdefault(res.core_id, []).append(res)

        group_summaries: list[ParaphraseGroupSummary] = []
        for core_id, items in grouped.items():
            doc, topic = topic_lookup[core_id]
            n = len(items)
            passed = sum(1 for r in items if r.overall_passed)
            grounded_c = sum(1 for r in items if r.grounded)
            group_summaries.append(
                ParaphraseGroupSummary(
                    core_id=core_id,
                    policy_doc=doc,
                    topic=topic,
                    variations_tested=n,
                    variations_passed=passed,
                    grounded_count=grounded_c,
                    consistency_rate=round(passed / n, 4),
                    consistent_all_variations=(passed == n and grounded_c == n),
                )
            )

        live_n = len(live_results) or 1
        grp_n = len(group_summaries) or 1
        false_ref_live = sum(1 for r in live_results if r.false_refusal)
        halluc_live = sum(1 for r in live_results if not r.hallucination_free)

        summary = RobustnessSummaryMetrics(
            retrieval_total=len(rows_180),
            retrieval_accuracy_180=ret_acc,
            retrieval_false_refusals_180=false_refs_180,
            live_total=len(live_results),
            answer_correctness_rate=round(sum(1 for r in live_results if r.answer_passed) / live_n, 4),
            paraphrase_consistency_rate=round(
                sum(1 for g in group_summaries if g.consistent_all_variations) / grp_n, 4
            ),
            mean_group_agreement_rate=round(
                sum(g.consistency_rate for g in group_summaries) / grp_n, 4
            ),
            live_retrieval_accuracy_rate=round(
                sum(1 for r in live_results if r.retrieval_passed) / live_n, 4
            ),
            citation_accuracy_rate=round(
                sum(1 for r in live_results if r.citation_passed) / live_n, 4
            ),
            false_refusal_count=false_ref_live,
            false_refusal_rate=round(false_ref_live / live_n, 4),
            hallucination_count=halluc_live,
            hallucination_rate=round(halluc_live / live_n, 4),
            avg_response_time_ms=round(
                sum(r.response_time_ms for r in live_results) / live_n, 1
            ),
        )

        report = RobustnessRunReport(
            run_id=f"rob_{slot}_{uuid.uuid4().hex[:6]}",
            label=label,
            created_at=datetime.now(timezone.utc),
            mode="live_gemini",
            is_live_llm=True,
            model=self.settings.GEMINI_MODEL,
            top_k=top_k,
            relevance_threshold=self.settings.RELEVANCE_THRESHOLD,
            dataset_name=dataset_name,
            summary=summary,
            by_variation=by_var,
            retrieval_180_failures=failures_180,
            group_consistency=group_summaries,
            live_results=live_results,
            edge_cases=edge_summary,
            root_cause_notes=root_cause_notes or [],
        )

        target_path = {
            "baseline": self.baseline_path,
            "improved": self.improved_path,
            "unseen": self.unseen_path,
        }.get(slot, self.rob_dir / f"{report.run_id}.json")
        self._save_report(target_path, report)
        return report
