import { useEffect } from 'react';
import { CheckCircle2, FileText, X, XCircle } from 'lucide-react';
import type { EvalCaseResult } from '../../types/api';
import { Button } from '../ui/Button';

interface EvalCaseDetailModalProps {
  item: EvalCaseResult | null;
  isLiveLlm: boolean;
  onClose: () => void;
}

export function EvalCaseDetailModal({
  item,
  isLiveLlm,
  onClose,
}: EvalCaseDetailModalProps) {
  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const dimensions = [
    { label: 'Retrieval', passed: item.retrieval_passed },
    { label: 'Citation', passed: item.citation_passed },
    { label: 'Answer', passed: item.answer_passed },
    { label: 'Faithfulness', passed: item.faithfulness_passed },
    { label: 'Refusal Gate', passed: item.refusal_passed },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="eval-case-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {item.id}
              </span>
              <span aria-hidden="true">·</span>
              <span>{item.category}</span>
              <span aria-hidden="true">·</span>
              <span>{isLiveLlm ? 'Live Gemini Output' : 'Mocked Baseline Output'}</span>
              <span aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 font-medium ${
                  item.overall_passed
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {item.overall_passed ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {item.overall_passed ? 'Passed' : 'Failed'}
              </span>
            </div>
            <h2
              id="eval-case-modal-title"
              className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {item.question}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close evaluation case details"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-sm">
          {/* Evaluation scorecard strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 border-b border-slate-100 dark:border-slate-800 pb-4">
            {dimensions.map((d) => (
              <div key={d.label} className="space-y-1">
                <p className="text-xs text-slate-500 dark:text-slate-400">{d.label}</p>
                <p
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    d.passed
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {d.passed ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {d.passed ? 'Pass' : 'Fail'}
                </p>
              </div>
            ))}
          </div>

          {/* Failure reasons if any */}
          {item.failure_reasons.length > 0 ? (
            <div className="rounded-lg border border-red-200 bg-red-50/75 px-4 py-3 dark:border-red-900/70 dark:bg-red-950/35">
              <p className="text-xs font-semibold text-red-900 dark:text-red-200">
                Failure Breakdown
              </p>
              <ul className="mt-1.5 space-y-1 text-xs text-red-800 dark:text-red-300">
                {item.failure_reasons.map((reason, idx) => (
                  <li key={idx}>• {reason}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Expected Answer
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {item.expected_answer}
              </p>
              <div className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Expected Sources:{' '}
                {item.expected_sources.length > 0
                  ? item.expected_sources
                      .map((src) => `${src.document_name} (p. ${src.pages.join(', ')})`)
                      .join(' · ')
                  : 'None — should safely refuse'}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Generated Answer
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
                {item.generated_answer}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>Grounded: {item.grounded ? 'Yes' : 'No'}</span>
                {item.refusal_reason ? <span>Reason: {item.refusal_reason}</span> : null}
                <span>
                  Top Sim: {item.top_similarity !== null ? item.top_similarity.toFixed(4) : '—'}
                </span>
                <span>Latency: {item.response_time_ms} ms</span>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Verified Citations Returned ({item.citations.length})
            </h3>
            {item.citations.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                No source citations attached (expected for refused out-of-scope or blocked queries).
              </p>
            ) : (
              <div className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {item.citations.map((cit) => (
                  <div key={cit.chunk_id} className="p-3.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                        <FileText className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                        {cit.document_name} · Page {cit.page_number}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Similarity {cit.similarity_score.toFixed(4)}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {cit.supporting_text}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-slate-100 dark:border-slate-800 px-6 py-3.5 flex justify-end">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close Inspector
          </Button>
        </div>
      </div>
    </div>
  );
}
