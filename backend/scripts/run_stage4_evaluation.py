"""CLI runner for Stage 4 RAG Evaluation: Top-K (3,5,8,10), threshold sweep, mocked baseline, and live Gemini evaluation."""

import argparse
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.services.document_store import DocumentStore
from app.services.evaluation_service import EvaluationService


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Stage 4 RAG evaluations.")
    parser.add_argument(
        "--live",
        choices=["none", "quick_14", "full_56"],
        default="full_56",
        help="Whether to run live Gemini evaluation (default: full_56).",
    )
    parser.add_argument("--top-k", type=int, default=8, help="Top-K for live/mocked benchmark (provisional default: 8).")
    args = parser.parse_args()

    settings = get_settings()
    store = DocumentStore(settings)
    store.bootstrap_sample_policies()
    eval_svc = EvaluationService(settings=settings, vector_store=store.vector_store)

    print("1) Running deterministic Top-K [3, 5, 8, 10] & Relevance Threshold sweep (56 questions)...")
    study = eval_svc.run_retrieval_and_threshold_analysis()
    print(f"   Dataset: {study.dataset_size} questions ({study.answerable_count} answerable, {study.negative_count} negative)")
    for row in study.top_k_comparisons:
        print(
            f"   Top-{row.top_k:<2d} | AnyDocHit={row.retrieval_hit_rate*100:5.1f}% | "
            f"ExactDocPage={row.exact_doc_page_hit_rate*100:5.1f}% | "
            f"CrossDocFull={row.cross_doc_full_hits}/{row.cross_doc_count} ({row.multi_doc_recall_rate*100:5.1f}%) | "
            f"MRR={row.mrr:.3f} | {row.avg_retrieval_ms:.1f} ms"
        )
    print("\n   Threshold Re-Evaluation:")
    for pt in study.threshold_sweep:
        print(
            f"   th={pt.threshold:.2f} | TPR={pt.true_positive_rate*100:5.1f}% (FN={len(pt.false_rejections)}) | "
            f"TNR={pt.true_negative_rate*100:5.1f}% (FP={len(pt.false_acceptances)}) | "
            f"BalAcc={pt.balanced_accuracy*100:5.1f}% | F1={pt.f1_score:.3f}"
        )
    print(f"   Recommendation: {study.recommended_threshold:.2f} — {study.threshold_recommendation_reason}\n")

    print("2) Running deterministic Mocked Baseline (56 questions, zero LLM cost)...")
    mock_report = eval_svc.run_evaluation(mode="mocked", dataset_scope="full_56", top_k=args.top_k)
    print(
        f"   Mocked Run {mock_report.run_id}: Overall={mock_report.summary.overall_pass_rate*100:.1f}% | "
        f"Answer={mock_report.summary.answer_correctness_rate*100:.1f}% | "
        f"Citation={mock_report.summary.citation_accuracy_rate*100:.1f}% | "
        f"Refusal={mock_report.summary.refusal_accuracy_rate*100:.1f}% | "
        f"Avg={mock_report.summary.avg_response_time_ms:.0f} ms\n"
    )

    if args.live != "none":
        if not settings.has_valid_gemini_key:
            print("3) Skipping live Gemini run: GEMINI_API_KEY not configured.")
            return
        print(f"3) Running Live Gemini Evaluation ({args.live}, top_k={args.top_k}, model={settings.GEMINI_MODEL})...")
        live_report = eval_svc.run_evaluation(
            mode="live_gemini",
            dataset_scope=args.live,
            top_k=args.top_k,
            confirmed=True,
        )
        s = live_report.summary
        print(
            f"   Live Run {live_report.run_id}: Overall={s.overall_pass_rate*100:.1f}% | "
            f"Answer={s.answer_correctness_rate*100:.1f}% | "
            f"Retrieval={s.retrieval_accuracy_rate*100:.1f}% | "
            f"Citation={s.citation_accuracy_rate*100:.1f}% | "
            f"Faithfulness={s.faithfulness_rate*100:.1f}% | "
            f"Refusal={s.refusal_accuracy_rate*100:.1f}% | "
            f"AvgAll={s.avg_response_time_ms:.0f} ms | AvgLLM={s.avg_llm_response_time_ms:.0f} ms"
        )
        failed = [r for r in live_report.results if not r.overall_passed]
        if failed:
            print("\n   Failed Cases:")
            for r in failed:
                print(f"   - {r.id} [{r.category}]: {'; '.join(r.failure_reasons)}")


if __name__ == "__main__":
    main()
