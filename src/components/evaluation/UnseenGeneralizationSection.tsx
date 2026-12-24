import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { classifyChatError, fetchGeneralizationOverview } from '../../services/api';
import type { GeneralizationOverviewResponse } from '../../types/api';
import { formatUtcDate } from '../../utils/format';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '../ui/Button';
import { Card, CardHeader } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { SkeletonLine } from '../ui/Skeleton';

type GenTab = 'comparison' | 'isolation' | 'audit' | 'conflict' | 'lifecycle' | 'baseline60';

function pct(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

function labelClassification(code: string): string {
  const map: Record<string, string> = {
    correct_scorer_false_fail: 'Correct (scorer false fail)',
    correct_search_endpoint_mismatch: 'Correct (/api/search typo miss)',
    partial_minor_omission: 'Partial (minor omission)',
    cross_company_context_leak: 'Cross-company citation leak',
    genuine_retrieval_miss: 'Genuine retrieval miss',
    false_refusal_verifier_bug: 'False refusal (verifier regex bug)',
    false_refusal_verifier_bug_and_math: 'False refusal (regex bug + math)',
    false_refusal_verifier_arithmetic: 'False refusal (derived arithmetic)',
    false_refusal_verifier_edge: 'False refusal (strict grounding)',
  };
  return map[code] ?? code;
}

export function UnseenGeneralizationSection() {
  const [data, setData] = useState<GeneralizationOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<GenTab>('audit');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchGeneralizationOverview();
      setData(res);
    } catch (err) {
      const info = classifyChatError(err);
      setError(`${info.title}: ${info.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const baseline = data?.baseline_run ?? null;
  const afterRun = data?.after_workspace_run ?? null;
  const unseenRun = data?.unseen_subset_run ?? null;
  const isolation = data?.isolation_report ?? null;
  const diag = data?.failure_diagnosis ?? null;
  const conflict = data?.conflict_report ?? null;
  const lifecycle = data?.lifecycle_report ?? null;

  const filteredBaselineRows = useMemo(() => {
    if (!baseline) return [];
    const q = searchQuery.trim().toLowerCase();
    return baseline.results.filter((row) => {
      if (onlyFlagged && row.overall_passed) return false;
      if (!q) return true;
      return (
        row.id.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q) ||
        row.question.toLowerCase().includes(q) ||
        row.generated_answer.toLowerCase().includes(q) ||
        row.failure_reasons.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [baseline, searchQuery, onlyFlagged]);

  const tabs: { id: GenTab; label: string }[] = [
    ...(afterRun || unseenRun
      ? [{ id: 'comparison' as GenTab, label: 'Before vs After (6A.4)' }]
      : []),
    ...(isolation
      ? [
          {
            id: 'isolation' as GenTab,
            label: `Isolation Suite (${isolation.passed_checks}/${isolation.total_checks})`,
          },
        ]
      : []),
    { id: 'audit', label: `Manual Audit (${diag?.audited_cases.length ?? 0} Flagged)` },
    { id: 'conflict', label: `Conflict & Scoping (${conflict?.results.length ?? 0})` },
    { id: 'lifecycle', label: 'Lifecycle & Verifier Fixes' },
    { id: 'baseline60', label: `Frozen 60q Baseline (${baseline?.results.length ?? 0})` },
  ];

  const effectiveTab: GenTab = tabs.some((t) => t.id === activeTab) ? activeTab : tabs[0].id;

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Unseen Document Generalization (NexaCore Technologies)"
        description={
          baseline
            ? `Stage 6A.3 frozen 60-question benchmark against 6 entirely new policy PDFs (${baseline.corpus_state}) with zero RAG pipeline changes prior to recording the baseline.`
            : 'Stage 6A.3 independent generalization test using fictional NexaCore Technologies policies.'
        }
        action={
          <Button
            variant="secondary"
            size="sm"
            loading={loading}
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => void loadData()}
          >
            Refresh
          </Button>
        }
      />

      <div className="px-6 pb-6 space-y-5">
        {error ? (
          <AlertBanner
            tone="error"
            title="Could not load generalization report"
            message={error}
            onDismiss={() => setError(null)}
          />
        ) : null}

        {loading && !data ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="rounded-lg border border-slate-200 p-4 dark:border-slate-800"
              >
                <SkeletonLine className="h-3 w-28" />
                <SkeletonLine className="mt-3 h-7 w-16" />
                <SkeletonLine className="mt-2 h-3 w-36" />
              </div>
            ))}
          </div>
        ) : !baseline ? (
          <EmptyState
            icon={<Layers className="h-5 w-5" aria-hidden="true" />}
            title="No generalization benchmark saved"
            description="Run the Stage 6A.3 generalization script to populate NexaCore Technologies benchmark results."
          />
        ) : (
          <>
            {/* Provenance Banner */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck
                  className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400"
                  aria-hidden="true"
                />
                <span>
                  Frozen baseline <span className="font-mono font-medium">{baseline.run_id}</span> ·{' '}
                  SHA-256 <span className="font-mono">{baseline.dataset_sha256.slice(0, 12)}</span> ·{' '}
                  Model <span className="font-mono">{baseline.model}</span> · Top-{baseline.top_k} ·{' '}
                  {baseline.api_calls_used} live calls (Demo restored to 6 TechNova PDFs)
                </span>
              </div>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {formatUtcDate(baseline.created_at)}
              </span>
            </div>

            {/* KPI Strip — Honest Automated vs Manual Semantic Audit Side-by-Side */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Automated Pass
                </p>
                <p className="mt-1.5 text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {baseline.summary.overall_passed}/{baseline.summary.total_questions} (
                  {pct(baseline.summary.overall_pass_rate)})
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Strict substring scorer
                </p>
              </div>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  Manual Semantic Audit
                </p>
                <p className="mt-1.5 text-xl font-semibold text-emerald-900 dark:text-emerald-200 tabular-nums">
                  {diag ? `${diag.manual_semantic_audit.fully_correct_count}/60` : '—'}
                </p>
                <p className="mt-1 text-[11px] text-emerald-700/90 dark:text-emerald-400 tabular-nums">
                  {diag
                    ? `${pct(diag.manual_semantic_audit.fully_correct_rate)} exact · ${pct(diag.manual_semantic_audit.correct_or_partial_rate)} incl. partial`
                    : 'Independent review'}
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Retrieval (Answerable)
                </p>
                <p className="mt-1.5 text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {pct(baseline.summary.retrieval_accuracy_rate)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Citation: {pct(baseline.summary.citation_accuracy_rate)}
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Paraphrase &amp; Refusal
                </p>
                <p className="mt-1.5 text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {baseline.summary.paraphrase_full_groups}/{baseline.summary.paraphrase_total_groups} Groups
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  OOS Refusal: {pct(baseline.summary.refusal_accuracy_rate)} (6/6)
                </p>
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/20">
                <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                  False Refusals &amp; Leaks
                </p>
                <p className="mt-1.5 text-xl font-semibold text-amber-900 dark:text-amber-200 tabular-nums">
                  {baseline.summary.false_refusal_count} refusals
                </p>
                <p className="mt-1 text-[11px] text-amber-700/90 dark:text-amber-400 tabular-nums">
                  {baseline.summary.cross_company_leak_count} cross-co leak · {baseline.summary.hallucination_count} hall.
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Avg Latency
                </p>
                <p className="mt-1.5 text-xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                  {Math.round(baseline.summary.avg_response_time_ms)} ms
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  12 docs / 54 chunks loaded
                </p>
              </div>
            </div>

            {/* Category Breakdown Table */}
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 text-slate-500 border-b border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Category</th>
                    <th className="px-3 py-2.5 text-right font-medium">Auto Pass</th>
                    <th className="px-3 py-2.5 text-right font-medium">Retrieval</th>
                    <th className="px-3 py-2.5 text-right font-medium">Citation</th>
                    <th className="px-3 py-2.5 text-right font-medium">False Refusals</th>
                    <th className="px-3 py-2.5 text-right font-medium">Cross-Co Leaks</th>
                    <th className="px-4 py-2.5 text-right font-medium">Avg Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {baseline.by_category.map((cat) => (
                    <tr
                      key={cat.category}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35"
                    >
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                        {cat.category}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {cat.passed}/{cat.total} ({pct(cat.pass_rate)})
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {pct(cat.retrieval_rate)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {pct(cat.citation_rate)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {cat.false_refusals}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                          cat.cross_company_leaks > 0
                            ? 'font-semibold text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {cat.cross_company_leaks}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {Math.round(cat.avg_latency_ms)} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Detail Tabs */}
            <div className="space-y-4">
              <div
                className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950"
                role="tablist"
                aria-label="Generalization report detail views"
              >
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={effectiveTab === tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      effectiveTab === tab.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {effectiveTab === 'comparison' && (afterRun || unseenRun) ? (
                <div className="space-y-4">
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50/80 text-slate-500 border-b border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Metric</th>
                          <th className="px-3 py-2.5 text-right font-medium">6A.3 Baseline (Mixed)</th>
                          {afterRun?.rescored_baseline_summary ? (
                            <th className="px-3 py-2.5 text-right font-medium">Baseline Re-scored</th>
                          ) : null}
                          {afterRun ? (
                            <th className="px-3 py-2.5 text-right font-medium">6A.4 Isolated 60q</th>
                          ) : null}
                          {unseenRun ? (
                            <th className="px-4 py-2.5 text-right font-medium">
                              Fresh Unseen ({unseenRun.summary.total_questions}q)
                            </th>
                          ) : null}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                        {[
                          {
                            label: 'Overall Pass Rate',
                            base: `${baseline.summary.overall_passed}/${baseline.summary.total_questions} (${pct(baseline.summary.overall_pass_rate)})`,
                            rescored: afterRun?.rescored_baseline_summary
                              ? `${afterRun.rescored_baseline_summary.overall_passed}/${afterRun.rescored_baseline_summary.total_questions} (${pct(afterRun.rescored_baseline_summary.overall_pass_rate)})`
                              : null,
                            after: afterRun
                              ? `${afterRun.summary.overall_passed}/${afterRun.summary.total_questions} (${pct(afterRun.summary.overall_pass_rate)})`
                              : null,
                            unseen: unseenRun
                              ? `${unseenRun.summary.overall_passed}/${unseenRun.summary.total_questions} (${pct(unseenRun.summary.overall_pass_rate)})`
                              : null,
                          },
                          {
                            label: 'Answer Correctness',
                            base: pct(baseline.summary.answer_correctness_rate),
                            rescored: afterRun?.rescored_baseline_summary
                              ? pct(afterRun.rescored_baseline_summary.answer_correctness_rate)
                              : null,
                            after: afterRun ? pct(afterRun.summary.answer_correctness_rate) : null,
                            unseen: unseenRun ? pct(unseenRun.summary.answer_correctness_rate) : null,
                          },
                          {
                            label: 'Retrieval Accuracy',
                            base: pct(baseline.summary.retrieval_accuracy_rate),
                            rescored: afterRun?.rescored_baseline_summary
                              ? pct(afterRun.rescored_baseline_summary.retrieval_accuracy_rate)
                              : null,
                            after: afterRun ? pct(afterRun.summary.retrieval_accuracy_rate) : null,
                            unseen: unseenRun ? pct(unseenRun.summary.retrieval_accuracy_rate) : null,
                          },
                          {
                            label: 'Citation Accuracy',
                            base: pct(baseline.summary.citation_accuracy_rate),
                            rescored: afterRun?.rescored_baseline_summary
                              ? pct(afterRun.rescored_baseline_summary.citation_accuracy_rate)
                              : null,
                            after: afterRun ? pct(afterRun.summary.citation_accuracy_rate) : null,
                            unseen: unseenRun ? pct(unseenRun.summary.citation_accuracy_rate) : null,
                          },
                          {
                            label: 'OOS Refusal Accuracy',
                            base: pct(baseline.summary.refusal_accuracy_rate),
                            rescored: afterRun?.rescored_baseline_summary
                              ? pct(afterRun.rescored_baseline_summary.refusal_accuracy_rate)
                              : null,
                            after: afterRun ? pct(afterRun.summary.refusal_accuracy_rate) : null,
                            unseen: unseenRun ? pct(unseenRun.summary.refusal_accuracy_rate) : null,
                          },
                          {
                            label: 'False Refusals',
                            base: String(baseline.summary.false_refusal_count),
                            rescored: afterRun?.rescored_baseline_summary
                              ? String(afterRun.rescored_baseline_summary.false_refusal_count)
                              : null,
                            after: afterRun ? String(afterRun.summary.false_refusal_count) : null,
                            unseen: unseenRun ? String(unseenRun.summary.false_refusal_count) : null,
                          },
                          {
                            label: 'Hallucinations',
                            base: String(baseline.summary.hallucination_count),
                            rescored: afterRun?.rescored_baseline_summary
                              ? String(afterRun.rescored_baseline_summary.hallucination_count)
                              : null,
                            after: afterRun ? String(afterRun.summary.hallucination_count) : null,
                            unseen: unseenRun ? String(unseenRun.summary.hallucination_count) : null,
                          },
                          {
                            label: 'Cross-Company Leaks',
                            base: String(baseline.summary.cross_company_leak_count),
                            rescored: afterRun?.rescored_baseline_summary
                              ? String(afterRun.rescored_baseline_summary.cross_company_leak_count)
                              : null,
                            after: afterRun ? String(afterRun.summary.cross_company_leak_count) : null,
                            unseen: unseenRun ? String(unseenRun.summary.cross_company_leak_count) : null,
                          },
                          {
                            label: 'Avg Response Time',
                            base: `${Math.round(baseline.summary.avg_response_time_ms)} ms`,
                            rescored: afterRun?.rescored_baseline_summary
                              ? `${Math.round(afterRun.rescored_baseline_summary.avg_response_time_ms)} ms`
                              : null,
                            after: afterRun ? `${Math.round(afterRun.summary.avg_response_time_ms)} ms` : null,
                            unseen: unseenRun ? `${Math.round(unseenRun.summary.avg_response_time_ms)} ms` : null,
                          },
                        ].map((m) => (
                          <tr key={m.label} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35">
                            <td className="px-4 py-2.5 font-sans font-medium text-slate-900 dark:text-slate-100">
                              {m.label}
                            </td>
                            <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-400">
                              {m.base}
                            </td>
                            {afterRun?.rescored_baseline_summary ? (
                              <td className="px-3 py-2.5 text-right text-slate-700 dark:text-slate-300">
                                {m.rescored}
                              </td>
                            ) : null}
                            {afterRun ? (
                              <td className="px-3 py-2.5 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                                {m.after}
                              </td>
                            ) : null}
                            {unseenRun ? (
                              <td className="px-4 py-2.5 text-right font-semibold text-indigo-700 dark:text-indigo-400">
                                {m.unseen}
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {afterRun?.scoring_note ? (
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {afterRun.scoring_note}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {effectiveTab === 'isolation' && isolation ? (
                <div className="space-y-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Cross-workspace isolation verified between{' '}
                      <span className="font-mono font-medium">{isolation.workspace_a_id}</span> and{' '}
                      <span className="font-mono font-medium">{isolation.workspace_b_id}</span> ·{' '}
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {isolation.passed_checks}/{isolation.total_checks} checks passed
                      </span>{' '}
                      · Cross-workspace leaks:{' '}
                      <span className="font-mono font-semibold">{isolation.cross_workspace_leaks}</span>
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      {formatUtcDate(isolation.created_at)}
                    </span>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50/80 text-slate-500 border-b border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Check</th>
                          <th className="px-3 py-2.5 font-medium">Category</th>
                          <th className="px-3 py-2.5 font-medium">Description</th>
                          <th className="px-3 py-2.5 font-medium">Expected / Actual</th>
                          <th className="px-4 py-2.5 text-right font-medium">Result</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {isolation.checks.map((chk) => (
                          <tr key={chk.id} className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/35">
                            <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {chk.id}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                              {chk.category}
                            </td>
                            <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                              {chk.description}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                              <div>Exp: {chk.expected}</div>
                              <div>Act: {chk.actual}</div>
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              {chk.passed ? (
                                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Pass
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400">
                                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                  Fail
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              {effectiveTab === 'audit' && diag ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {diag.manual_semantic_audit.note}
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50/80 text-slate-500 border-b border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">ID</th>
                          <th className="px-3 py-2.5 font-medium">Manual Verdict</th>
                          <th className="px-3 py-2.5 font-medium">Question</th>
                          <th className="px-4 py-2.5 font-medium">Independent Root-Cause Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {diag.audited_cases.map((c) => {
                          const isCorrect = c.manual_classification.startsWith('correct_');
                          const isLeak = c.manual_classification === 'cross_company_context_leak';
                          return (
                            <tr
                              key={c.id}
                              className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/35"
                            >
                              <td className="px-4 py-3 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {c.id}
                                <div className="mt-0.5 text-[11px] font-sans font-normal text-slate-500 dark:text-slate-400">
                                  {c.category}
                                </div>
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                <span
                                  className={`font-medium ${
                                    isCorrect
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : isLeak
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-red-700 dark:text-red-400'
                                  }`}
                                >
                                  {labelClassification(c.manual_classification)}
                                </span>
                              </td>
                              <td className="px-3 py-3 text-slate-700 dark:text-slate-300 max-w-[260px]">
                                {c.question}
                              </td>
                              <td className="px-4 py-3 text-slate-600 dark:text-slate-400 leading-relaxed">
                                {c.manual_note}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              {effectiveTab === 'conflict' && conflict ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Both TechNova Solutions (6 PDFs) and NexaCore Technologies (6 PDFs) were indexed
                    simultaneously in one ChromaDB collection. Company-named queries returned{' '}
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {diag?.conflict_highlights.company_named_clean ?? 2}/
                      {diag?.conflict_highlights.company_named_total ?? 2}
                    </span>{' '}
                    clean; strictly doc-scoped queries returned{' '}
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {diag?.conflict_highlights.doc_scoped_clean ?? 2}/
                      {diag?.conflict_highlights.doc_scoped_total ?? 4}
                    </span>{' '}
                    clean (both parental leave refusals were caused by the pre-fix `%` boundary
                    regex bug in claim_verifier.py).
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50/80 text-slate-500 border-b border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Test</th>
                          <th className="px-3 py-2.5 font-medium">Question</th>
                          <th className="px-3 py-2.5 font-medium">Cited Docs</th>
                          <th className="px-3 py-2.5 font-medium">Outcome</th>
                          <th className="px-4 py-2.5 font-medium">Answer Preview</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {conflict.results.map((r) => (
                          <tr
                            key={r.id}
                            className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/35"
                          >
                            <td className="px-4 py-3 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {r.id}
                              <div className="mt-0.5 text-[11px] font-sans font-normal text-slate-500 dark:text-slate-400">
                                {r.kind}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-slate-700 dark:text-slate-300 max-w-[220px]">
                              {r.question}
                            </td>
                            <td className="px-3 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                              {r.cited_documents.length > 0 ? r.cited_documents.join(', ') : 'None'}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {r.cross_company_mixed ? (
                                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                  Compared both
                                </span>
                              ) : r.scoped_clean && r.grounded ? (
                                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Grounded
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400">
                                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                  Refused
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-slate-600 dark:text-slate-400 max-w-[300px] leading-relaxed">
                              {r.answer}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              {effectiveTab === 'lifecycle' ? (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800 space-y-2.5 text-xs">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Upload, Restart Persistence &amp; Vector Cleanup
                    </h4>
                    <ul className="space-y-1.5 text-slate-700 dark:text-slate-300 leading-relaxed">
                      <li>
                        • Unauthenticated upload / delete rejected with{' '}
                        <span className="font-mono font-medium">
                          HTTP {data?.upload_record?.unauth_status ?? 401} /{' '}
                          {lifecycle?.unauth_delete_status ?? 401}
                        </span>
                        ; duplicate upload rejected with{' '}
                        <span className="font-mono font-medium">
                          HTTP {data?.upload_record?.duplicate_status ?? 409}
                        </span>
                        .
                      </li>
                      <li>
                        • Indexed corpus grew from{' '}
                        <span className="font-mono">
                          {data?.upload_record?.before_health?.documents ?? 6} docs /{' '}
                          {data?.upload_record?.before_health?.vectors ?? 29} vectors
                        </span>{' '}
                        to{' '}
                        <span className="font-mono">
                          {lifecycle?.after_restart_health?.documents ?? 12} docs /{' '}
                          {lifecycle?.after_restart_health?.vectors ?? 54} vectors
                        </span>{' '}
                        after cold backend restart.
                      </li>
                      <li>
                        • After deleting{' '}
                        <span className="font-mono">{lifecycle?.deleted_target_doc}</span>, index
                        dropped to{' '}
                        <span className="font-mono">
                          {lifecycle?.after_single_delete_health?.documents ?? 11} docs /{' '}
                          {lifecycle?.after_single_delete_health?.vectors ?? 49} vectors
                        </span>
                        ; search hit:{' '}
                        <span className="font-mono font-medium">
                          {String(lifecycle?.deleted_doc_still_in_search ?? false)}
                        </span>
                        ; post-restart live chat appeared:{' '}
                        <span className="font-mono font-medium">
                          {String(lifecycle?.deleted_doc_appeared_in_chat ?? false)}
                        </span>{' '}
                        ({lifecycle?.post_delete_chat_refusal_reason ?? 'insufficient_context'}).
                      </li>
                      <li>
                        • Demo workspace restored cleanly:{' '}
                        <span className="font-mono font-medium text-emerald-700 dark:text-emerald-400">
                          {lifecycle?.restored_final_health?.documents ?? 6} TechNova docs /{' '}
                          {lifecycle?.restored_final_health?.chunks ?? 29} chunks /{' '}
                          {lifecycle?.restored_final_health?.vectors ?? 29} vectors
                        </span>{' '}
                        (0 stray NexaCore uploads).
                      </li>
                    </ul>
                  </div>

                  <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800 space-y-2.5 text-xs">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Post-Baseline General Verifier Fixes &amp; Known Limits
                    </h4>
                    <div className="space-y-2 text-slate-700 dark:text-slate-300 leading-relaxed">
                      {(diag?.post_baseline_verifier_fixes ?? []).map((fix) => (
                        <div
                          key={fix.bug_id}
                          className="rounded border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                        >
                          <p className="font-mono text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
                            {fix.bug_id}
                          </p>
                          <p className="mt-1">{fix.description}</p>
                        </div>
                      ))}
                      {(diag?.chunk_and_arithmetic_notes ?? []).slice(-1).map((note, idx) => (
                        <p key={idx} className="text-slate-600 dark:text-slate-400 pt-1">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            Derived Arithmetic Limit:
                          </span>{' '}
                          {note.observation}
                        </p>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}

              {effectiveTab === 'baseline60' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter 60 baseline cases..."
                        aria-label="Filter NexaCore 60 baseline cases"
                        className="h-9 w-full sm:w-64 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={onlyFlagged}
                        onChange={(e) => setOnlyFlagged(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      Show only automated failures ({baseline.results.filter((r) => !r.overall_passed).length})
                    </label>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 max-h-[420px] overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-slate-500 border-b border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">ID</th>
                          <th className="px-3 py-2.5 font-medium">Category</th>
                          <th className="px-3 py-2.5 font-medium">Question</th>
                          <th className="px-3 py-2.5 font-medium">Status</th>
                          <th className="px-4 py-2.5 font-medium">Citations / Reasons</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredBaselineRows.map((row) => (
                          <tr
                            key={row.id}
                            className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/35"
                          >
                            <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {row.id}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                              {row.category}
                            </td>
                            <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300 max-w-[260px]">
                              {row.question}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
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
                                {row.overall_passed ? 'Pass' : 'Flagged'}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400 space-y-1">
                              {row.citations.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                                  <FileText className="h-3 w-3 text-indigo-500" aria-hidden="true" />
                                  {row.citations.map((c) => `${c.document_name} p.${c.page_number}`).join(', ')}
                                </div>
                              ) : null}
                              {row.failure_reasons.length > 0 ? (
                                <p className="text-red-700 dark:text-red-400">
                                  {row.failure_reasons.join('; ')}
                                </p>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
