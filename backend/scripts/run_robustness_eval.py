"""CLI runner for Stage 6A.1 Question Robustness & Semantic Consistency Testing."""

import argparse
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.services.document_store import DocumentStore
from app.services.robustness_service import RobustnessService


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Stage 6A.1 Question Robustness & Consistency tests.")
    parser.add_argument(
        "--slot",
        choices=["retrieval_only", "baseline", "improved", "unseen"],
        default="retrieval_only",
        help="Target evaluation slot to execute and save.",
    )
    parser.add_argument("--top-k", type=int, default=8, help="Top-K retrieval depth (default: 8).")
    parser.add_argument("--label", default="", help="Custom run label.")
    args = parser.parse_args()

    settings = get_settings()
    store = DocumentStore(settings)
    store.bootstrap_sample_policies()
    svc = RobustnessService(settings=settings, vector_store=store.vector_store)

    if args.slot == "retrieval_only":
        rep = svc.run_retrieval_180_sweep(top_k=args.top_k, save_as_latest=True)
        print(
            f"180q Retrieval Sweep: Hit={rep.summary.retrieval_accuracy_180*100:.1f}% | "
            f"FalseRefusalRisks(<{rep.relevance_threshold:.2f})={rep.summary.retrieval_false_refusals_180}"
        )
        for v in rep.by_variation:
            print(
                f"  {v.variation_type:<18s} | Hit={v.retrieval_hit_rate*100:5.1f}% ({v.retrieval_hits}/{v.total}) | "
                f"Admitted={v.threshold_admitted}/{v.total} (FalseRef={v.false_refusals}) | "
                f"AvgSim={v.avg_top1_similarity:.4f} MinSim={v.min_top1_similarity:.4f}"
            )
        if rep.retrieval_180_failures:
            print(f"\nFailed / False-Refusal Cases ({len(rep.retrieval_180_failures)}):")
            for f in rep.retrieval_180_failures[:25]:
                print(f"  - {f.id} [{f.variation_type}] sim={f.top_similarity}: {f.question} -> {'; '.join(f.failure_reasons)}")
        return

    if not settings.has_valid_gemini_key:
        raise RuntimeError("GEMINI_API_KEY not configured for live robustness evaluation.")

    default_labels = {
        "baseline": "Stage 6A.1 Baseline (Before Robustness Upgrade)",
        "improved": "Stage 6A.1 After General RAG Pipeline Upgrade",
        "unseen": "Stage 6A.1 Fresh Unseen 60q Validation",
    }
    label = args.label or default_labels[args.slot]
    use_unseen = args.slot == "unseen"

    print(f"Running '{args.slot}' robustness evaluation ({label})...", flush=True)
    rep = svc.run_full_robustness_suite(
        slot=args.slot,
        label=label,
        use_unseen=use_unseen,
        top_k=args.top_k,
        confirmed=True,
    )
    s = rep.summary
    print(
        f"\n=== {rep.run_id} ({rep.label}) ===\n"
        f"180q Retrieval Hit Rate : {s.retrieval_accuracy_180*100:.1f}% (Threshold<0.42 risks: {s.retrieval_false_refusals_180}/180)\n"
        f"Live Subset ({s.live_total}q)       : Answer={s.answer_correctness_rate*100:.1f}% | "
        f"ParaphraseGroupConsistency={s.paraphrase_consistency_rate*100:.1f}% (MeanAgree={s.mean_group_agreement_rate*100:.1f}%)\n"
        f"Live Retrieval={s.live_retrieval_accuracy_rate*100:.1f}% | Citation={s.citation_accuracy_rate*100:.1f}% | "
        f"FalseRefusals={s.false_refusal_count}/{s.live_total} | Hallucinations={s.hallucination_count}/{s.live_total} | Avg={s.avg_response_time_ms:.0f} ms"
    )
    print("\nBy Variation Type (180q Retrieval):")
    for v in rep.by_variation:
        print(
            f"  {v.variation_type:<18s} | Hit={v.retrieval_hit_rate*100:5.1f}% | "
            f"Admitted={v.threshold_admitted}/{v.total} (FalseRef={v.false_refusals}) | "
            f"AvgSim={v.avg_top1_similarity:.4f} MinSim={v.min_top1_similarity:.4f}"
        )
    if rep.edge_cases:
        ec = rep.edge_cases
        print(
            f"\nEdge Cases ({ec.passed}/{ec.total}): "
            f"Ambiguous={ec.ambiguous_passed}/{ec.ambiguous_total} | "
            f"Misleading={ec.misleading_passed}/{ec.misleading_total} | "
            f"Unrelated={ec.unrelated_passed}/{ec.unrelated_total} | "
            f"FalseRef={ec.false_refusal_count} | Hallucinations={ec.hallucination_count}"
        )
    failed_live = [r for r in rep.live_results if not r.overall_passed]
    if failed_live:
        print(f"\nFailed Live Questions ({len(failed_live)}):")
        for f in failed_live:
            print(f"  - {f.id} ({f.variation_type}, sim={f.top_similarity}): {f.question} -> {'; '.join(f.failure_reasons)}")
    if rep.edge_cases:
        failed_edge = [r for r in rep.edge_cases.results if not r.overall_passed]
        if failed_edge:
            print(f"\nFailed Edge Cases ({len(failed_edge)}):")
            for f in failed_edge:
                print(f"  - {f.id} ({f.variation_type}, sim={f.top_similarity}): {f.question} -> {'; '.join(f.failure_reasons)}")


if __name__ == "__main__":
    main()
