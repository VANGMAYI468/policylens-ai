import { useEffect } from 'react';
import { AlertTriangle, Sparkles, X } from 'lucide-react';
import type { EvalDatasetScope } from '../../types/api';
import { Button } from '../ui/Button';

interface LiveEvalConfirmModalProps {
  open: boolean;
  datasetScope: EvalDatasetScope;
  topK: number;
  modelName: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function LiveEvalConfirmModal({
  open,
  datasetScope,
  topK,
  modelName,
  loading = false,
  onConfirm,
  onCancel,
}: LiveEvalConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !loading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const totalQuestions = datasetScope === 'quick_14' ? 14 : 56;
  const estLlmCalls = datasetScope === 'quick_14' ? '~10' : '~44–48';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-eval-confirm-title"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="live-eval-confirm-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Confirm Live Gemini API Evaluation
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                This will execute real inference requests against Google Gemini using your
                server-side API key. Review the estimated API cost scope before proceeding.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="Close confirmation dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <dl className="mt-5 divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 px-4 text-xs">
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-slate-500 dark:text-slate-400">Dataset Scope</dt>
            <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
              {datasetScope === 'quick_14' ? 'Quick Sample (14 questions)' : 'Full Suite (56 questions)'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-slate-500 dark:text-slate-400">Estimated Gemini Calls</dt>
            <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
              {estLlmCalls} calls ({totalQuestions} total questions)
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-slate-500 dark:text-slate-400">Model &amp; Top-K</dt>
            <dd className="font-mono text-slate-800 dark:text-slate-200">
              {modelName} · Top-{topK}
            </dd>
          </div>
        </dl>

        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Out-of-scope and prompt-injection queries below the local gate are blocked before
          calling Gemini, reducing token usage. For zero-cost testing, use Run Mocked Baseline
          instead.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={onConfirm}
            loading={loading}
            icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
          >
            {loading ? 'Running Live Eval...' : 'Confirm & Run Live Evaluation'}
          </Button>
        </div>
      </div>
    </div>
  );
}
