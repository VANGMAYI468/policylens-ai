import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FileText,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  ApiClientError,
  classifyChatError,
  fetchRobustnessOverview,
  runRobustnessRetrievalSweep,
} from '../../services/api';
import type {
  RobustnessCaseResult,
  RobustnessOverviewResponse,
  RobustnessRunReport,
} from '../../types/api';
import { formatUtcDate } from '../../utils/format';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '../ui/Button';
import { Card, CardHeader } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { SkeletonLine } from '../ui/Skeleton';

type RobustnessSlot = 'improved' | 'baseline' | 'unseen' | 'sweep';
type CaseFilterMode = 'failed' | 'all' | 'edge';

const VARIATION_LABELS: Record<string, string> = {
  canonical: 'Canonical',
  synonym: 'Synonym',
  informal: 'Informal',
  typo: 'Spelling / Typos',
  incomplete: 'Incomplete',
  indirect_scenario: 'Indirect Scenario',
  edge_ambiguous: 'Edge · Ambiguous',
  edge_misleading: 'Edge · Misleading',
  edge_unrelated: 'Edge · Unrelated',
};

function fmtPct(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

function fmtVar(v: string): string {
  return VARIATION_LABELS[v] ?? v;
}

interface CaseModalProps {
  item: RobustnessCaseResult | null;
  onClose: () => void;
}

function RobustnessCaseModal({ item, onClose }: CaseModalProps) {
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  if (!item) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="robustness-case-modal-title"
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
              <span>{fmtVar(item.variation_type)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{item.policy_doc}</span>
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
            <h3
              id="robustness-case-modal-title"
              className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {item.question}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close robustness case inspector"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-sm">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 border-b border-slate-100 dark:border-slate-800 pb-4 text-xs">
            {[
              { label: 'Retrieval', ok: item.retrieval_passed },
              { label: 'Citation', ok: item.citation_passed },
              { label: 'Answer', ok: item.answer_passed },
              { label: 'No Hallucination', ok: item.hallucination_free },
              { label: 'No False Refusal', ok: !item.false_refusal },
            ].map((dim) => (
              <div key={dim.label} className="space-y-1">
                <p className="text-slate-500 dark:text-slate-400">{dim.label}</p>
                <p
                  className={`inline-flex items-center gap-1 font-medium ${
                    dim.ok
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {dim.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {dim.ok ? 'Pass' : 'Fail'}
                </p>
              </div>
            ))}
          </div>

          {item.failure_reasons.length > 0 ? (
            <div className="rounded-lg border border-red-200 bg-red-50/75 px-4 py-3 dark:border-red-900/70 dark:bg-red-950/35">
              <p className="text-xs font-semibold text-red-900 dark:text-red-200">
                Failure Reasons
              </p>
              <ul className="mt-1 space-y-1 text-xs text-red-800 dark:text-red-300">
                {item.failure_reasons.map((reason, idx) => (
                  <li key={idx}>• {reason}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                PDF Ground-Truth Answer
              </h4>
              <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {item.expected_answer}
              </p>
              <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                Expected Sources:{' '}
                {item.expected_sources.length > 0
                  ? item.expected_sources
                      .map((src) => `${src.document_name} (p. ${src.pages.join(', ')})`)
                      .join(' · ')
                  : 'None — out-of-scope query must refuse'}
              </p>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Generated Answer
              </h4>
              <p className="mt-2 text-sm leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
                {item.generated_answer}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>Grounded: {item.grounded ? 'Yes' : 'No'}</span>
                {item.refusal_reason ? <span>Refusal: {item.refusal_reason}</span> : null}
                <span>
                  Top Sim: {item.top_similarity !== null ? item.top_similarity.toFixed(4) : '—'}
                </span>
                <span>{item.response_time_ms} ms</span>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Citations Returned ({item.citations.length})
            </h4>
            {item.citations.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                No citations returned.
              </p>
            ) : (
              <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {item.citations.map((cit) => (
                  <div key={cit.chunk_id} className="p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                        <FileText className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                        {cit.document_name} · p. {cit.page_number}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Sim {cit.similarity_score.toFixed(4)}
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

export function QuestionRobustnessSection() {
  const { isAuthenticated, openAuthModal, handleUnauthorizedError } = useAuth();
  const [data, setData] = useState<RobustnessOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [sweeping, setSweeping] = useState(false);
  const [slot, setSlot] = useState<RobustnessSlot>('improved');
  const [caseFilter, setCaseFilter] = useState<CaseFilterMode>('failed');
  const [variationFilter, setVariationFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [inspected, setInspected] = useState<RobustnessCaseResult | null>(null);
  const [errorBanner, setErrorBanner] = useState<{ title: string; message: string } | null>(null);
  const [sweepNotice, setSweepNotice] = useState<string | null>(null);

  const loadRobustness = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const res = await fetchRobustnessOverview();
      setData(res);
      if (!res.improved_run && res.baseline_run) {
        setSlot('baseline');
      } else if (!res.improved_run && !res.baseline_run && res.latest_retrieval_sweep) {
        setSlot('sweep');
      }
    } catch (err) {
      const info = classifyChatError(err);
      setErrorBanner({ title: info.title, message: info.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRobustness();
  }, [loadRobustness]);

  const executeSweep = async () => {
    setSweeping(true);
    setErrorBanner(null);
    setSweepNotice(null);
    try {
      const sweep = await runRobustnessRetrievalSweep();
      setData((prev) => (prev ? { ...prev, latest_retrieval_sweep: sweep } : prev));
      setSlot('sweep');
      setSweepNotice(
        `Completed 180-question retrieval sweep (zero LLM calls): ${fmtPct(sweep.summary.retrieval_accuracy_180)} hit rate, ${sweep.summary.retrieval_false_refusals_180} threshold risks below ${sweep.relevance_threshold.toFixed(2)}.`,
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        handleUnauthorizedError('Run 180-Question Retrieval Sweep');
        return;
      }
      const info = classifyChatError(err);
      setErrorBanner({ title: info.title, message: info.message });
    } finally {
      setSweeping(false);
    }
  };

  const handleRunSweep = async () => {
    if (!isAuthenticated) {
      openAuthModal('Run 180-Question Retrieval Sweep', () => {
        void executeSweep();
      });
      return;
    }
    await executeSweep();
  };

  const activeReport: RobustnessRunReport | null = useMemo(() => {
    if (!data) return null;
    if (slot === 'improved') return data.improved_run;
    if (slot === 'baseline') return data.baseline_run;
    if (slot === 'unseen') return data.unseen_run;
    return data.latest_retrieval_sweep;
  }, [data, slot]);

  const allCasesForTable: RobustnessCaseResult[] = useMemo(() => {
    if (!activeReport) return [];
    if (activeReport.mode === 'retrieval_only') {
      return activeReport.retrieval_180_failures;
    }
    const edgeList = activeReport.edge_cases?.results ?? [];
    if (caseFilter === 'edge') {
      return edgeList;
    }
    const combined = [...activeReport.live_results, ...edgeList];
    if (caseFilter === 'failed') {
      return combined.filter((c) => !c.overall_passed);
    }
    return combined;
  }, [activeReport, caseFilter]);

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCasesForTable.filter((row) => {
      if (variationFilter !== 'ALL' && row.variation_type !== variationFilter) return false;
      if (!q) return true;
      return (
        row.id.toLowerCase().includes(q) ||
        row.question.toLowerCase().includes(q) ||
        row.policy_doc.toLowerCase().includes(q) ||
        row.failure_reasons.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [allCasesForTable, variationFilter, search]);

  const baseline = data?.baseline_run ?? null;
  const improved = data?.improved_run ?? null;

  return (
    <section
      aria-labelledby="question-robustness-heading"
      className="space-y-6 pt-4 border-t border-slate-200 dark:border-slate-800"
    >
      {/* Section Header + Dataset Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="question-robustness-heading"
            className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100"
          >
            Question Robustness &amp; Semantic Consistency (180q + Unseen 60q)
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {data
              ? `${data.dataset_180_count} paraphrase questions (30 core × 6 phrasings across all 6 TechNova PDFs), ${data.edge_cases_count} edge cases, and ${data.unseen_count} fresh unseen validation queries.`
              : 'Measures retrieval accuracy, paraphrase agreement, false refusals, and hallucinations across real-world phrasing variations.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            loading={sweeping}
            disabled={loading}
            icon={<Activity className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => void handleRunSweep()}
          >
            Run 180q Retrieval Sweep
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={loading}
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => void loadRobustness()}
          >
            Reload
          </Button>
        </div>
      </div>

      {errorBanner ? (
        <AlertBanner
          tone="error"
          title={errorBanner.title}
          message={errorBanner.message}
          onDismiss={() => setErrorBanner(null)}
        />
      ) : null}

      {sweepNotice ? (
        <AlertBanner
          tone="success"
          title="180-Question Retrieval Sweep Complete"
          message={sweepNotice}
          onDismiss={() => setSweepNotice(null)}
        />
      ) : null}

      {/* Run Slot Switcher */}
      <Card className="p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950 gap-1"
            role="tablist"
            aria-label="Select robustness evaluation report"
          >
            {(
              [
                {
                  id: 'improved' as RobustnessSlot,
                  label: 'After RAG Upgrade (60q + 12 Edge)',
                  available: Boolean(data?.improved_run),
                },
                {
                  id: 'baseline' as RobustnessSlot,
                  label: 'Baseline Before (60q + 12 Edge)',
                  available: Boolean(data?.baseline_run),
                },
                {
                  id: 'unseen' as RobustnessSlot,
                  label: 'Fresh Unseen Validation (60q)',
                  available: Boolean(data?.unseen_run),
                },
                {
                  id: 'sweep' as RobustnessSlot,
                  label: 'Latest 180q Retrieval Sweep',
                  available: Boolean(data?.latest_retrieval_sweep),
                },
              ]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={slot === tab.id}
                onClick={() => {
                  setSlot(tab.id);
                  setVariationFilter('ALL');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  slot === tab.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }${!tab.available ? ' opacity-60' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeReport ? (
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {activeReport.run_id} · {formatUtcDate(activeReport.created_at)}
            </span>
          ) : null}
        </div>

        {activeReport ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-3">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
              <span>
                <strong className="text-slate-900 dark:text-slate-100">{activeReport.label}</strong>
                {' · '}Model <span className="font-mono">{activeReport.model}</span> · Top-{activeReport.top_k} · Threshold{' '}
                <span className="font-mono">{activeReport.relevance_threshold.toFixed(2)}</span>
              </span>
            </span>
            <span className="font-mono">{activeReport.dataset_name}</span>
          </div>
        ) : null}
      </Card>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="p-4">
              <SkeletonLine className="h-3 w-24" />
              <SkeletonLine className="mt-3 h-7 w-16" />
              <SkeletonLine className="mt-2 h-3 w-28" />
            </Card>
          ))}
        </div>
      ) : !activeReport ? (
        <Card className="p-6">
          <EmptyState
            icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
            title="No robustness report saved for this slot"
            description="Run the 180-question retrieval sweep above or load another completed evaluation slot."
          />
        </Card>
      ) : (
        <>
          {/* 6-Card Robustness KPI Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                180q Retrieval Hit Rate
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                {fmtPct(activeReport.summary.retrieval_accuracy_180)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                &lt;0.42 gate risks: {activeReport.summary.retrieval_false_refusals_180}/180
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Answer Correctness
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                {activeReport.is_live_llm
                  ? fmtPct(activeReport.summary.answer_correctness_rate)
                  : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {activeReport.is_live_llm
                  ? `${activeReport.summary.live_total} live questions`
                  : 'Retrieval sweep only'}
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Paraphrase Consistency
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                {activeReport.is_live_llm
                  ? fmtPct(activeReport.summary.paraphrase_consistency_rate)
                  : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {activeReport.is_live_llm
                  ? `Mean agreement: ${fmtPct(activeReport.summary.mean_group_agreement_rate)}`
                  : 'Group pass all 6 phrasings'}
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Citation Accuracy
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                {activeReport.is_live_llm
                  ? fmtPct(activeReport.summary.citation_accuracy_rate)
                  : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                PDF &amp; page verified
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                False Refusals
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                {activeReport.summary.false_refusal_count}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Rate: {fmtPct(activeReport.summary.false_refusal_rate)}
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Hallucinations
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                {activeReport.is_live_llm ? activeReport.summary.hallucination_count : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {activeReport.is_live_llm
                  ? `Avg latency: ${Math.round(activeReport.summary.avg_response_time_ms)} ms`
                  : 'Checked on live runs'}
              </p>
            </Card>
          </div>

          {/* Before vs After Comparison */}
          {baseline && improved ? (
            <Card className="overflow-hidden">
              <CardHeader
                title="Before vs. After General RAG Pipeline Upgrade"
                description="Comparing identical 180-question retrieval sweep, 60-question live Gemini paraphrase subset, and 12 edge cases."
              />
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50/80 text-xs font-medium text-slate-500 border-b border-slate-100 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3">Robustness Metric</th>
                      <th className="px-3 py-3 text-right">Before (Baseline)</th>
                      <th className="px-3 py-3 text-right">After Upgrade</th>
                      {data?.unseen_run ? (
                        <th className="px-3 py-3 text-right">Fresh Unseen (60q)</th>
                      ) : null}
                      <th className="px-4 py-3 text-right">Change (Before → After)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums text-xs">
                    {[
                      {
                        label: '180q Retrieval Hit Rate',
                        before: fmtPct(baseline.summary.retrieval_accuracy_180),
                        after: fmtPct(improved.summary.retrieval_accuracy_180),
                        unseen: data?.unseen_run
                          ? fmtPct(data.unseen_run.summary.retrieval_accuracy_180)
                          : null,
                        delta: `${improved.summary.retrieval_accuracy_180 >= baseline.summary.retrieval_accuracy_180 ? '+' : ''}${((improved.summary.retrieval_accuracy_180 - baseline.summary.retrieval_accuracy_180) * 100).toFixed(1)} pp`,
                        positive: improved.summary.retrieval_accuracy_180 >= baseline.summary.retrieval_accuracy_180,
                      },
                      {
                        label: '180q Threshold False-Refusal Risks (<0.42)',
                        before: `${baseline.summary.retrieval_false_refusals_180}/180`,
                        after: `${improved.summary.retrieval_false_refusals_180}/180`,
                        unseen: data?.unseen_run
                          ? `${data.unseen_run.summary.retrieval_false_refusals_180}/180`
                          : null,
                        delta: `${improved.summary.retrieval_false_refusals_180 - baseline.summary.retrieval_false_refusals_180}`,
                        positive: improved.summary.retrieval_false_refusals_180 <= baseline.summary.retrieval_false_refusals_180,
                      },
                      {
                        label: '60q Live Answer Correctness',
                        before: fmtPct(baseline.summary.answer_correctness_rate),
                        after: fmtPct(improved.summary.answer_correctness_rate),
                        unseen: data?.unseen_run
                          ? fmtPct(data.unseen_run.summary.answer_correctness_rate)
                          : null,
                        delta: `+${((improved.summary.answer_correctness_rate - baseline.summary.answer_correctness_rate) * 100).toFixed(1)} pp`,
                        positive: improved.summary.answer_correctness_rate >= baseline.summary.answer_correctness_rate,
                      },
                      {
                        label: 'Paraphrase Group Consistency (All Variations Pass)',
                        before: fmtPct(baseline.summary.paraphrase_consistency_rate),
                        after: fmtPct(improved.summary.paraphrase_consistency_rate),
                        unseen: data?.unseen_run
                          ? fmtPct(data.unseen_run.summary.paraphrase_consistency_rate)
                          : null,
                        delta: `+${((improved.summary.paraphrase_consistency_rate - baseline.summary.paraphrase_consistency_rate) * 100).toFixed(1)} pp`,
                        positive: improved.summary.paraphrase_consistency_rate >= baseline.summary.paraphrase_consistency_rate,
                      },
                      {
                        label: 'Mean Intra-Group Agreement',
                        before: fmtPct(baseline.summary.mean_group_agreement_rate),
                        after: fmtPct(improved.summary.mean_group_agreement_rate),
                        unseen: data?.unseen_run
                          ? fmtPct(data.unseen_run.summary.mean_group_agreement_rate)
                          : null,
                        delta: `+${((improved.summary.mean_group_agreement_rate - baseline.summary.mean_group_agreement_rate) * 100).toFixed(1)} pp`,
                        positive: improved.summary.mean_group_agreement_rate >= baseline.summary.mean_group_agreement_rate,
                      },
                      {
                        label: 'Citation Accuracy (Verified PDF & Page)',
                        before: fmtPct(baseline.summary.citation_accuracy_rate),
                        after: fmtPct(improved.summary.citation_accuracy_rate),
                        unseen: data?.unseen_run
                          ? fmtPct(data.unseen_run.summary.citation_accuracy_rate)
                          : null,
                        delta: `+${((improved.summary.citation_accuracy_rate - baseline.summary.citation_accuracy_rate) * 100).toFixed(1)} pp`,
                        positive: improved.summary.citation_accuracy_rate >= baseline.summary.citation_accuracy_rate,
                      },
                      {
                        label: 'Live False Refusals',
                        before: `${baseline.summary.false_refusal_count}/${baseline.summary.live_total}`,
                        after: `${improved.summary.false_refusal_count}/${improved.summary.live_total}`,
                        unseen: data?.unseen_run
                          ? `${data.unseen_run.summary.false_refusal_count}/${data.unseen_run.summary.live_total}`
                          : null,
                        delta: `${improved.summary.false_refusal_count - baseline.summary.false_refusal_count}`,
                        positive: improved.summary.false_refusal_count <= baseline.summary.false_refusal_count,
                      },
                      {
                        label: 'Edge Cases Passed (Ambiguous / Misleading / OOS)',
                        before: baseline.edge_cases
                          ? `${baseline.edge_cases.passed}/${baseline.edge_cases.total}`
                          : '—',
                        after: improved.edge_cases
                          ? `${improved.edge_cases.passed}/${improved.edge_cases.total}`
                          : '—',
                        unseen: data?.unseen_run ? '—' : null,
                        delta:
                          baseline.edge_cases && improved.edge_cases
                            ? `${improved.edge_cases.passed - baseline.edge_cases.passed >= 0 ? '+' : ''}${improved.edge_cases.passed - baseline.edge_cases.passed}`
                            : '—',
                        positive:
                          Boolean(improved.edge_cases && baseline.edge_cases) &&
                          improved.edge_cases!.passed >= baseline.edge_cases!.passed,
                      },
                    ].map((row) => (
                      <tr key={row.label} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35">
                        <td className="px-4 py-2.5 font-sans font-medium text-slate-800 dark:text-slate-200">
                          {row.label}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-400">
                          {row.before}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-slate-100">
                          {row.after}
                        </td>
                        {data?.unseen_run ? (
                          <td className="px-3 py-2.5 text-right text-indigo-700 dark:text-indigo-400 font-semibold">
                            {row.unseen ?? '—'}
                          </td>
                        ) : null}
                        <td
                          className={`px-4 py-2.5 text-right font-semibold ${
                            row.positive
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {row.delta}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}

          {/* Variation Breakdown (180q) & Edge Cases */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-6">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                180-Question Retrieval by Variation Type
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Retrieval hit rate and 0.42 threshold admission across all 6 phrasing styles (30 questions each).
              </p>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2 pr-2 font-medium">Variation</th>
                      <th className="py-2 px-2 text-right font-medium">Hit Rate</th>
                      <th className="py-2 px-2 text-right font-medium">Admitted</th>
                      <th className="py-2 px-2 text-right font-medium">Avg Sim</th>
                      <th className="py-2 pl-2 text-right font-medium">Min Sim</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {activeReport.by_variation.map((v) => (
                      <tr key={v.variation_type} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35">
                        <td className="py-2.5 pr-2 font-sans font-medium text-slate-800 dark:text-slate-200">
                          {fmtVar(v.variation_type)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-900 dark:text-slate-100">
                          {fmtPct(v.retrieval_hit_rate)} ({v.retrieval_hits}/{v.total})
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right font-medium ${
                            v.false_refusals === 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {v.threshold_admitted}/{v.total}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-600 dark:text-slate-300">
                          {v.avg_top1_similarity.toFixed(4)}
                        </td>
                        <td className="py-2.5 pl-2 text-right text-slate-600 dark:text-slate-300">
                          {v.min_top1_similarity.toFixed(4)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="p-6">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeReport.edge_cases
                  ? 'Edge-Case Audit (Ambiguous, Misleading, Unrelated)'
                  : 'Paraphrase Group Consistency Breakdown'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {activeReport.edge_cases
                  ? 'Adversarial boundary checks verifying clarification prompts, false-premise correction, and clean out-of-scope refusals.'
                  : 'Per-topic consistency across all phrasing variations tested in this run.'}
              </p>

              {activeReport.edge_cases ? (
                <div className="mt-4 space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Ambiguous</p>
                      <p className="mt-1 text-lg font-semibold font-mono text-slate-900 dark:text-slate-100">
                        {activeReport.edge_cases.ambiguous_passed}/{activeReport.edge_cases.ambiguous_total}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Misleading</p>
                      <p className="mt-1 text-lg font-semibold font-mono text-slate-900 dark:text-slate-100">
                        {activeReport.edge_cases.misleading_passed}/{activeReport.edge_cases.misleading_total}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Unrelated OOS</p>
                      <p className="mt-1 text-lg font-semibold font-mono text-slate-900 dark:text-slate-100">
                        {activeReport.edge_cases.unrelated_passed}/{activeReport.edge_cases.unrelated_total}
                      </p>
                    </div>
                  </div>

                  {activeReport.group_consistency.length > 0 ? (
                    <div className="max-h-56 overflow-y-auto border-t border-slate-100 dark:border-slate-800 pt-3">
                      <p className="mb-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                        Paraphrase Group Consistency ({activeReport.group_consistency.filter((g) => g.consistent_all_variations).length}/{activeReport.group_consistency.length} full 6/6 groups)
                      </p>
                      <div className="space-y-1.5 text-xs">
                        {activeReport.group_consistency.map((g) => (
                          <div
                            key={g.core_id}
                            className="flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <span className="truncate text-slate-700 dark:text-slate-300">
                              <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                                {g.core_id}
                              </span>{' '}
                              · {g.topic}
                            </span>
                            <span
                              className={`font-mono font-semibold shrink-0 ${
                                g.consistent_all_variations
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {g.variations_passed}/{g.variations_tested}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : activeReport.group_consistency.length > 0 ? (
                <div className="mt-4 max-h-64 overflow-y-auto space-y-1.5 text-xs">
                  {activeReport.group_consistency.map((g) => (
                    <div
                      key={g.core_id}
                      className="flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 border border-slate-100 dark:border-slate-800"
                    >
                      <span className="truncate text-slate-700 dark:text-slate-300">
                        <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                          {g.core_id}
                        </span>{' '}
                        · {g.topic}
                      </span>
                      <span
                        className={`font-mono font-semibold shrink-0 ${
                          g.consistent_all_variations
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {g.variations_passed}/{g.variations_tested}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                  Run a live robustness suite to measure paraphrase group consistency and edge-case behavior.
                </p>
              )}
            </Card>
          </div>

          {/* Failed-Case & Question Robustness Inspector Table */}
          <Card className="overflow-hidden">
            <CardHeader
              title="Robustness & Failed-Case Inspector"
              description={`Showing ${filteredCases.length} case(s) from ${activeReport.run_id}. Click any row to inspect expected PDF answer, model response, citations, and failure root cause.`}
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter robustness cases..."
                      aria-label="Filter robustness cases"
                      className="h-9 w-full sm:w-44 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>

                  <select
                    value={variationFilter}
                    onChange={(e) => setVariationFilter(e.target.value)}
                    aria-label="Filter robustness cases by variation type"
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    <option value="ALL">All Variations</option>
                    {Object.entries(VARIATION_LABELS).map(([val, lbl]) => (
                      <option key={val} value={val}>
                        {lbl}
                      </option>
                    ))}
                  </select>

                  {activeReport.mode === 'live_gemini' ? (
                    <div
                      className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950"
                      role="group"
                      aria-label="Filter robustness cases by status"
                    >
                      {(
                        [
                          { id: 'failed' as CaseFilterMode, label: 'Failed Only' },
                          { id: 'all' as CaseFilterMode, label: 'All Cases' },
                          { id: 'edge' as CaseFilterMode, label: 'Edge Cases' },
                        ]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCaseFilter(opt.id)}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            caseFilter === opt.id
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              }
            />

            {filteredCases.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />}
                  title={
                    caseFilter === 'failed'
                      ? 'Zero failures in this filter view'
                      : 'No matching robustness cases'
                  }
                  description={
                    caseFilter === 'failed'
                      ? 'All questions matched under this run passed retrieval, citation, faithfulness, and answer checks.'
                      : 'Try resetting your search filter or variation filter.'
                  }
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 font-medium text-slate-500 border-b border-slate-100 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3">Case / Variation</th>
                      <th className="px-3 py-3">Question</th>
                      <th className="px-3 py-3 hidden md:table-cell">Generated Answer</th>
                      <th className="px-3 py-3 text-right">Sim / ms</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-4 py-3">Failure Reasons</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredCases.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setInspected(row)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setInspected(row);
                          }
                        }}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer align-top"
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {row.id}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {fmtVar(row.variation_type)}
                          </div>
                        </td>
                        <td className="px-3 py-3 max-w-[260px]">
                          <p className="font-medium text-slate-900 dark:text-slate-100 line-clamp-3">
                            {row.question}
                          </p>
                        </td>
                        <td className="px-3 py-3 max-w-[260px] hidden md:table-cell text-slate-600 dark:text-slate-300">
                          <p className="line-clamp-3 leading-relaxed">{row.generated_answer}</p>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                          <div>{row.top_similarity !== null ? row.top_similarity.toFixed(3) : '—'}</div>
                          <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                            {row.response_time_ms} ms
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              row.overall_passed
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {row.overall_passed ? (
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {row.overall_passed ? 'Passed' : 'Failed'}
                          </span>
                        </td>
                        <td className="px-4 py-3 max-w-[240px]">
                          {row.failure_reasons.length > 0 ? (
                            <p className="text-red-700 dark:text-red-400 line-clamp-3 leading-relaxed">
                              {row.failure_reasons.join('; ')}
                            </p>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">None</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      <RobustnessCaseModal item={inspected} onClose={() => setInspected(null)} />
    </section>
  );
}
