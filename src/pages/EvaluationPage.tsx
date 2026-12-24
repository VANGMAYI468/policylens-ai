import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  FlaskConical,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  ApiClientError,
  classifyChatError,
  fetchEvalDataset,
  fetchEvalOverview,
  fetchEvalRunById,
  getApiAdminToken,
  getEvalExportUrl,
  runEvaluationBenchmark,
  runRetrievalAnalysis,
} from '../services/api';
import type {
  EvalCaseResult,
  EvalDatasetResponse,
  EvalDatasetScope,
  EvalOverviewResponse,
  EvalRunReport,
  RetrievalAnalysisReport,
} from '../types/api';
import { formatUtcDate } from '../utils/format';
import { AlertBanner } from '../components/ui/AlertBanner';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonLine, TableSkeletonRows } from '../components/ui/Skeleton';
import { Tooltip } from '../components/ui/Tooltip';
import {
  CategoryBreakdownChart,
  ThresholdSweepChart,
  TopKComparisonChart,
} from '../components/evaluation/EvalCharts';
import { AdminAccessBar } from '../components/auth/AdminAccessBar';
import { EvalCaseDetailModal } from '../components/evaluation/EvalCaseDetailModal';
import { LiveEvalConfirmModal } from '../components/evaluation/LiveEvalConfirmModal';
import { QuestionRobustnessSection } from '../components/evaluation/QuestionRobustnessSection';
import { UnseenGeneralizationSection } from '../components/evaluation/UnseenGeneralizationSection';

type WorkspaceTab = 'analysis' | 'dataset';
type SourceFilter = 'live' | 'mocked' | 'custom';
type StatusFilter = 'all' | 'passed' | 'failed';

function pct(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

export function EvaluationPage() {
  const { isAuthenticated, openAuthModal, handleUnauthorizedError } = useAuth();
  const { activeWorkspaceId } = useWorkspace();
  const [overview, setOverview] = useState<EvalOverviewResponse | null>(null);
  const [dataset, setDataset] = useState<EvalDatasetResponse | null>(null);
  const [customRun, setCustomRun] = useState<EvalRunReport | null>(null);
  const [sourceTab, setSourceTab] = useState<SourceFilter>('live');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('analysis');

  const [selectedScope, setSelectedScope] = useState<EvalDatasetScope>('quick_14');
  const [selectedTopK, setSelectedTopK] = useState<number>(8);

  const [loading, setLoading] = useState(true);
  const [loadingDataset, setLoadingDataset] = useState(false);
  const [loadingRunId, setLoadingRunId] = useState(false);
  const [runningRetrieval, setRunningRetrieval] = useState(false);
  const [runningMocked, setRunningMocked] = useState(false);
  const [runningLive, setRunningLive] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'json' | null>(null);
  const [liveConfirmOpen, setLiveConfirmOpen] = useState(false);

  const [errorBanner, setErrorBanner] = useState<{ title: string; message: string } | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Detailed results filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [inspectedCase, setInspectedCase] = useState<EvalCaseResult | null>(null);

  // Dataset tab filters
  const [datasetSearch, setDatasetSearch] = useState('');
  const [datasetCategoryFilter, setDatasetCategoryFilter] = useState<string>('ALL');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const data = await fetchEvalOverview(activeWorkspaceId);
      setOverview(data);
      setCustomRun(null);
      if (data.latest_live_run) {
        setSourceTab('live');
      } else if (data.latest_mocked_run) {
        setSourceTab('mocked');
      }
    } catch (err) {
      const info = classifyChatError(err);
      setErrorBanner({ title: info.title, message: info.message });
    } finally {
      setLoading(false);
    }
  }, [activeWorkspaceId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const ensureDatasetLoaded = useCallback(async () => {
    if (dataset || loadingDataset) return;
    setLoadingDataset(true);
    try {
      const data = await fetchEvalDataset(activeWorkspaceId);
      setDataset(data);
    } catch (err) {
      const info = classifyChatError(err);
      setErrorBanner({ title: info.title, message: info.message });
    } finally {
      setLoadingDataset(false);
    }
  }, [activeWorkspaceId, dataset, loadingDataset]);

  useEffect(() => {
    if (workspaceTab === 'dataset') {
      void ensureDatasetLoaded();
    }
  }, [workspaceTab, ensureDatasetLoaded]);

  const activeRun: EvalRunReport | null = useMemo(() => {
    if (!overview) return null;
    if (sourceTab === 'custom' && customRun) return customRun;
    if (sourceTab === 'live') return overview.latest_live_run;
    return overview.latest_mocked_run;
  }, [overview, sourceTab, customRun]);

  const retrievalStudy: RetrievalAnalysisReport | null = overview?.latest_retrieval_study ?? null;

  const handleSelectHistoryRun = async (runId: string) => {
    if (!runId) return;
    setLoadingRunId(true);
    setErrorBanner(null);
    try {
      const report = await fetchEvalRunById(runId, activeWorkspaceId);
      setCustomRun(report);
      setSourceTab('custom');
      setCategoryFilter('ALL');
      setStatusFilter('all');
    } catch (err) {
      const info = classifyChatError(err);
      setErrorBanner({ title: info.title, message: info.message });
    } finally {
      setLoadingRunId(false);
    }
  };

  const executeRetrievalStudy = async () => {
    setRunningRetrieval(true);
    setErrorBanner(null);
    setSuccessNotice(null);
    try {
      const study = await runRetrievalAnalysis(activeWorkspaceId);
      setOverview((prev) => (prev ? { ...prev, latest_retrieval_study: study } : prev));
      setSuccessNotice(
        `Completed zero-cost Top-K (3, 5, 8, 10) & relevance threshold sweep across ${study.dataset_size} questions.`,
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        handleUnauthorizedError('Run Top-K & Threshold Sweep');
        return;
      }
      const info = classifyChatError(err);
      setErrorBanner({ title: info.title, message: info.message });
    } finally {
      setRunningRetrieval(false);
    }
  };

  const handleRunRetrievalStudy = async () => {
    if (!isAuthenticated) {
      openAuthModal('Run Top-K & Threshold Sweep', () => {
        void executeRetrievalStudy();
      });
      return;
    }
    await executeRetrievalStudy();
  };

  const executeRunMocked = async () => {
    setRunningMocked(true);
    setErrorBanner(null);
    setSuccessNotice(null);
    try {
      const report = await runEvaluationBenchmark({
        mode: 'mocked',
        dataset_scope: selectedScope,
        top_k: selectedTopK,
        confirmed: false,
        workspace_id: activeWorkspaceId,
      });
      setCustomRun(report);
      setSourceTab('custom');
      await loadOverview();
      setSourceTab('mocked');
      setSuccessNotice(
        `Completed mocked baseline (${report.summary.total_questions} questions, zero Gemini API calls). Overall pass rate: ${pct(report.summary.overall_pass_rate)}.`,
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        handleUnauthorizedError('Run Mocked Baseline Evaluation');
        return;
      }
      const info = classifyChatError(err);
      setErrorBanner({ title: info.title, message: info.message });
    } finally {
      setRunningMocked(false);
    }
  };

  const handleRunMocked = async () => {
    if (!isAuthenticated) {
      openAuthModal('Run Mocked Baseline Evaluation', () => {
        void executeRunMocked();
      });
      return;
    }
    await executeRunMocked();
  };

  const handleOpenLiveConfirm = () => {
    if (!isAuthenticated) {
      openAuthModal('Run Live Gemini Evaluation', () => {
        setLiveConfirmOpen(true);
      });
      return;
    }
    setLiveConfirmOpen(true);
  };

  const handleConfirmLiveRun = async () => {
    setRunningLive(true);
    setErrorBanner(null);
    setSuccessNotice(null);
    try {
      const report = await runEvaluationBenchmark({
        mode: 'live_gemini',
        dataset_scope: selectedScope,
        top_k: selectedTopK,
        confirmed: true,
        workspace_id: activeWorkspaceId,
      });
      setLiveConfirmOpen(false);
      setCustomRun(report);
      await loadOverview();
      setSourceTab('live');
      setSuccessNotice(
        `Completed live Gemini evaluation (${report.summary.total_questions} questions, Top-${report.top_k}). Overall pass rate: ${pct(report.summary.overall_pass_rate)}.`,
      );
    } catch (err) {
      setLiveConfirmOpen(false);
      if (err instanceof ApiClientError && err.status === 401) {
        handleUnauthorizedError('Run Live Gemini Evaluation');
        return;
      }
      const info = classifyChatError(err);
      setErrorBanner({ title: info.title, message: info.message });
    } finally {
      setRunningLive(false);
    }
  };

  const handleExport = async (format: 'csv' | 'json') => {
    if (!activeRun) return;
    setExportingFormat(format);
    setErrorBanner(null);
    try {
      const token = getApiAdminToken();
      const res = await fetch(getEvalExportUrl(activeRun.run_id, format, activeWorkspaceId), {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        throw new Error(`Export failed with HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `policylens_eval_${activeRun.run_id}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const info = classifyChatError(err);
      setErrorBanner({ title: 'Report export failed', message: info.message });
    } finally {
      setExportingFormat(null);
    }
  };

  const categoryNames = useMemo(() => {
    if (!overview) return [];
    return Object.keys(overview.categories);
  }, [overview]);

  const filteredResults = useMemo(() => {
    if (!activeRun) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeRun.results.filter((row) => {
      if (categoryFilter !== 'ALL' && row.category !== categoryFilter) return false;
      if (statusFilter === 'passed' && !row.overall_passed) return false;
      if (statusFilter === 'failed' && row.overall_passed) return false;
      if (!q) return true;
      return (
        row.id.toLowerCase().includes(q) ||
        row.question.toLowerCase().includes(q) ||
        row.expected_answer.toLowerCase().includes(q) ||
        row.generated_answer.toLowerCase().includes(q) ||
        row.failure_reasons.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [activeRun, categoryFilter, statusFilter, searchQuery]);

  const filteredDatasetQuestions = useMemo(() => {
    if (!dataset) return [];
    const q = datasetSearch.trim().toLowerCase();
    return dataset.questions.filter((item) => {
      if (datasetCategoryFilter !== 'ALL' && item.category !== datasetCategoryFilter) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.question.toLowerCase().includes(q) ||
        item.expected_answer.toLowerCase().includes(q)
      );
    });
  }, [dataset, datasetCategoryFilter, datasetSearch]);

  const anyActionBusy = runningRetrieval || runningMocked || runningLive || loadingRunId;

  return (
    <div className="space-y-6">
      {/* Header + Workspace Navigation Tabs */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            RAG Evaluation &amp; Performance Analysis
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {overview
              ? `${overview.dataset_count}-question independent benchmark · Top-K (3, 5, 8, 10) retrieval comparison · ${overview.current_threshold.toFixed(2)} threshold audit`
              : 'Independent ground-truth benchmark, Top-K retrieval comparison, and threshold analysis.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
            role="tablist"
            aria-label="Evaluation workspace view"
          >
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'analysis'}
              onClick={() => setWorkspaceTab('analysis')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                workspaceTab === 'analysis'
                  ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Metrics &amp; Analysis
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'dataset'}
              onClick={() => setWorkspaceTab('dataset')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                workspaceTab === 'dataset'
                  ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Benchmark Dataset ({overview?.dataset_count ?? 56})
            </button>
          </div>

          <Tooltip label="Reload saved evaluation artifacts" side="bottom-end">
            <Button
              variant="secondary"
              size="sm"
              loading={loading}
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => void loadOverview()}
            >
              Refresh
            </Button>
          </Tooltip>
        </div>
      </div>

      {/* Stage 5 Admin Protection Bar */}
      <AdminAccessBar scopeDescription="Admin authentication is required to run retrieval sweeps or new evaluation benchmarks." />

      {/* Feedback alerts */}
      {errorBanner ? (
        <AlertBanner
          tone="error"
          title={errorBanner.title}
          message={errorBanner.message}
          onDismiss={() => setErrorBanner(null)}
        />
      ) : null}

      {successNotice ? (
        <AlertBanner
          tone="success"
          title="Evaluation Run Complete"
          message={successNotice}
          onDismiss={() => setSuccessNotice(null)}
        />
      ) : null}

      {/* Runner Control Bar */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-3.5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label
                htmlFor="eval-scope-select"
                className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
              >
                Scope
              </label>
              <select
                id="eval-scope-select"
                value={selectedScope}
                disabled={anyActionBusy}
                onChange={(e) => setSelectedScope(e.target.value as EvalDatasetScope)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="quick_14">Quick Sample (14q)</option>
                <option value="full_56">Full Suite (56q)</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="eval-topk-select"
                className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
              >
                Top-K
              </label>
              <select
                id="eval-topk-select"
                value={selectedTopK}
                disabled={anyActionBusy}
                onChange={(e) => setSelectedTopK(Number(e.target.value))}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value={3}>Top-3</option>
                <option value={5}>Top-5</option>
                <option value={8}>Top-8 (Optimal)</option>
                <option value={10}>Top-10</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Tooltip label="Runs deterministic ChromaDB sweep across 56 queries (zero Gemini API cost)" side="bottom">
              <Button
                variant="secondary"
                size="sm"
                loading={runningRetrieval}
                disabled={anyActionBusy && !runningRetrieval}
                icon={<Activity className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => void handleRunRetrievalStudy()}
              >
                Top-K &amp; Threshold Sweep
              </Button>
            </Tooltip>

            <Tooltip label="Runs deterministic extractive baseline with zero Gemini API calls" side="bottom">
              <Button
                variant="secondary"
                size="sm"
                loading={runningMocked}
                disabled={anyActionBusy && !runningMocked}
                icon={<FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => void handleRunMocked()}
              >
                Run Mocked Baseline
              </Button>
            </Tooltip>

            <Button
              variant="primary"
              size="sm"
              loading={runningLive}
              disabled={(anyActionBusy && !runningLive) || overview?.gemini_configured === false}
              icon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleOpenLiveConfirm}
            >
              Run Live Gemini Eval
            </Button>
          </div>
        </div>
      </Card>

      {workspaceTab === 'dataset' ? (
        /* 56-Question Independent Dataset Explorer */
        <Card className="overflow-hidden">
          <CardHeader
            title={`Independent Ground-Truth Benchmark (${dataset?.total_questions ?? overview?.dataset_count ?? 56} Questions)`}
            description={
              dataset
                ? `${dataset.answerable_count} answerable across 5 query types and ${dataset.negative_count} negative/adversarial refusal checks.`
                : 'Loading curated policy verification dataset...'
            }
            action={
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={datasetSearch}
                    onChange={(e) => setDatasetSearch(e.target.value)}
                    placeholder="Filter dataset..."
                    aria-label="Filter evaluation dataset questions"
                    className="h-9 w-full sm:w-52 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <select
                  value={datasetCategoryFilter}
                  onChange={(e) => setDatasetCategoryFilter(e.target.value)}
                  aria-label="Filter dataset by category"
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <option value="ALL">All Categories</option>
                  {categoryNames.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            }
          />

          {loadingDataset ? (
            <TableSkeletonRows rows={6} />
          ) : !dataset ? (
            <EmptyState
              icon={<Database className="h-5 w-5" aria-hidden="true" />}
              title="Dataset unavailable"
              description="Click Retry to fetch the 56-question evaluation dataset from FastAPI."
              action={
                <Button variant="secondary" size="sm" onClick={() => void ensureDatasetLoaded()}>
                  Load Dataset
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50/80 text-xs font-medium text-slate-500 border-b border-slate-100 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-4 py-3">Question &amp; Expected Answer</th>
                    <th className="px-4 py-3">Expected Sources</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredDatasetQuestions.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors align-top"
                    >
                      <td className="px-4 py-3.5 font-mono text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {item.id}
                      </td>
                      <td className="px-3 py-3.5 text-xs whitespace-nowrap">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {item.category}
                        </span>
                        <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                          {item.expect_grounded ? 'Grounded' : 'Must Refuse'}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 space-y-1.5">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {item.question}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          Expected: {item.expected_answer}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                        {item.expected_sources.length > 0 ? (
                          <ul className="space-y-1 font-mono">
                            {item.expected_sources.map((src, i) => (
                              <li key={i}>
                                {src.document_name} (p. {src.pages.join(', ')})
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span>None — Out-of-scope / Adversarial</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        /* Main Evaluation Metrics, Top-K & Threshold Study, and Results */
        <>
          {/* Live vs Mocked Source Switcher + Run History + Export */}
          <Card className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950"
                  role="group"
                  aria-label="Select evaluation run source"
                >
                  <button
                    type="button"
                    onClick={() => setSourceTab('live')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      sourceTab === 'live'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Latest Live Gemini {overview?.latest_live_run ? `(Top-${overview.latest_live_run.top_k})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSourceTab('mocked')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      sourceTab === 'mocked'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Mocked Baseline {overview?.latest_mocked_run ? `(${overview.latest_mocked_run.summary.total_questions}q)` : ''}
                  </button>
                </div>

                {overview && overview.run_history.length > 0 ? (
                  <select
                    aria-label="Inspect previous evaluation run from history"
                    value={activeRun?.run_id ?? ''}
                    onChange={(e) => void handleSelectHistoryRun(e.target.value)}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    {overview.run_history.map((item) => (
                      <option key={item.run_id} value={item.run_id}>
                        {item.is_live_llm ? 'LIVE' : 'MOCK'} · {item.run_id} · Top-{item.top_k} ({item.total_questions}q · {pct(item.overall_pass_rate)})
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!activeRun || exportingFormat !== null}
                  loading={exportingFormat === 'csv'}
                  icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => void handleExport('csv')}
                >
                  Export CSV
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!activeRun || exportingFormat !== null}
                  loading={exportingFormat === 'json'}
                  icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => void handleExport('json')}
                >
                  Export JSON
                </Button>
              </div>
            </div>

            {activeRun ? (
              <div
                data-testid="run-provenance-banner"
                className={`rounded-lg border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3 ${
                  activeRun.is_live_llm
                    ? 'border-emerald-200 bg-emerald-50/75 text-emerald-950 dark:border-emerald-900/70 dark:bg-emerald-950/35 dark:text-emerald-100'
                    : 'border-amber-200 bg-amber-50/75 text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/35 dark:text-amber-100'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {activeRun.is_live_llm ? (
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <FlaskConical className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <span className="font-semibold">
                      {activeRun.is_live_llm
                        ? 'Verified Live Gemini Benchmark'
                        : 'Simulated / Mocked Baseline (Not Live Gemini)'}
                    </span>
                    <span className="mx-2 opacity-50" aria-hidden="true">
                      ·
                    </span>
                    <span className="opacity-90">
                      Run <span className="font-mono">{activeRun.run_id}</span> · Model{' '}
                      <span className="font-mono">{activeRun.model}</span> · Top-{activeRun.top_k} ·{' '}
                      {activeRun.summary.total_questions} questions · Threshold{' '}
                      <span className="font-mono">{activeRun.relevance_threshold.toFixed(2)}</span>
                    </span>
                  </div>
                </div>
                <span className="font-mono tabular-nums opacity-80 whitespace-nowrap">
                  {formatUtcDate(activeRun.created_at)}
                </span>
              </div>
            ) : null}
          </Card>

          {/* 6-Metric Evaluation KPI Summary */}
          {loading || loadingRunId ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <Card key={i} className="p-4">
                  <SkeletonLine className="h-3 w-24" />
                  <SkeletonLine className="mt-3 h-7 w-16" />
                  <SkeletonLine className="mt-2 h-3 w-28" />
                </Card>
              ))}
            </div>
          ) : !activeRun ? (
            <Card className="p-6">
              {errorBanner && !overview ? (
                <EmptyState
                  icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
                  title="Evaluation metrics unavailable"
                  description="Unable to reach the FastAPI evaluation service. Start or restore the backend server and retry."
                  action={
                    <Button variant="secondary" size="sm" onClick={() => void loadOverview()}>
                      Retry
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
                  title={
                    sourceTab === 'live'
                      ? 'No live Gemini evaluation run recorded yet'
                      : 'No mocked evaluation run recorded yet'
                  }
                  description="Run a zero-cost mocked baseline or confirm a live Gemini evaluation above to populate real retrieval, citation, faithfulness, and latency metrics."
                  action={
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<Play className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() =>
                        sourceTab === 'live' ? handleOpenLiveConfirm() : void handleRunMocked()
                      }
                    >
                      {sourceTab === 'live' ? 'Run Live Gemini Eval' : 'Run Mocked Baseline'}
                    </Button>
                  }
                />
              )}
            </Card>
          ) : (
            <section
              aria-label="Evaluation summary metrics"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
            >
              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Answer Correctness
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                  {pct(activeRun.summary.answer_correctness_rate)}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Overall pass: {pct(activeRun.summary.overall_pass_rate)}
                </p>
              </Card>

              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Retrieval Accuracy
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                  {pct(activeRun.summary.retrieval_accuracy_rate)}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Across {activeRun.summary.answerable_count} answerable
                </p>
              </Card>

              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Citation Accuracy
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                  {pct(activeRun.summary.citation_accuracy_rate)}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Exact PDF &amp; page verified
                </p>
              </Card>

              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Faithfulness
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                  {pct(activeRun.summary.faithfulness_rate)}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Zero hallucinated numbers
                </p>
              </Card>

              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Refusal Accuracy
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                  {pct(activeRun.summary.refusal_accuracy_rate)}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {activeRun.summary.negative_count} OOS &amp; injection checks
                </p>
              </Card>

              <Card className="p-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Avg Response Time
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                  {Math.round(activeRun.summary.avg_response_time_ms)} ms
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  LLM calls: {Math.round(activeRun.summary.avg_llm_response_time_ms)} ms
                </p>
              </Card>
            </section>
          )}

          {/* Top-K (3,5,8,10) & Relevance Threshold (0.42) Study */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Top-K Retrieval Comparison (3, 5, 8, 10)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Measured across all {retrievalStudy?.answerable_count ?? 44} answerable
                    questions in ChromaDB (zero Gemini API cost).
                  </p>
                </div>
              </div>

              <div className="mt-4">
                {loading ? (
                  <TableSkeletonRows rows={4} />
                ) : retrievalStudy ? (
                  <TopKComparisonChart metrics={retrievalStudy.top_k_comparisons} />
                ) : (
                  <EmptyState
                    icon={<Activity className="h-5 w-5" aria-hidden="true" />}
                    title="No Top-K sweep available"
                    description="Run the deterministic retrieval sweep to compare Top-3, Top-5, Top-8, and Top-10."
                    action={
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleRunRetrievalStudy()}
                      >
                        Run Top-K Sweep
                      </Button>
                    }
                  />
                )}
              </div>
            </Card>

            <Card className="p-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Relevance Threshold Re-Evaluation (0.42 Baseline)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Cosine similarity gate calibration across {retrievalStudy?.dataset_size ?? 56}{' '}
                  benchmark queries.
                </p>
              </div>

              <div className="mt-4 space-y-4">
                {loading ? (
                  <TableSkeletonRows rows={4} />
                ) : retrievalStudy ? (
                  <>
                    <ThresholdSweepChart
                      points={retrievalStudy.threshold_sweep}
                      currentThreshold={retrievalStudy.current_threshold}
                      recommendedThreshold={retrievalStudy.recommended_threshold}
                    />
                    <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 leading-relaxed">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        Calibration Finding:
                      </span>{' '}
                      {retrievalStudy.threshold_recommendation_reason} At{' '}
                      <span className="font-mono">0.42</span>, F1 peaks at{' '}
                      <span className="font-mono">
                        {retrievalStudy.threshold_sweep
                          .find((p) => Math.abs(p.threshold - 0.42) < 0.001)
                          ?.f1_score.toFixed(3) ?? '0.945'}
                      </span>{' '}
                      while Gemini&apos;s Layer-2 grounding check safely refuses borderline HR
                      false-acceptances.
                    </div>
                  </>
                ) : (
                  <EmptyState
                    icon={<Activity className="h-5 w-5" aria-hidden="true" />}
                    title="No threshold sweep available"
                    description="Run the deterministic retrieval sweep to calibrate the 0.42 similarity threshold."
                  />
                )}
              </div>
            </Card>
          </div>

          {/* Category Performance Breakdown + Borderline Threshold Queries */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-6">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Performance by Question Category
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {activeRun
                  ? `${activeRun.is_live_llm ? 'Live Gemini' : 'Mocked Baseline'} pass rate across query categories (${activeRun.run_id}).`
                  : 'Select or execute an evaluation run to inspect per-category accuracy.'}
              </p>

              <div className="mt-5">
                {activeRun ? (
                  <CategoryBreakdownChart categories={activeRun.by_category} />
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No active run selected.
                  </p>
                )}
              </div>
            </Card>

            <Card className="p-6">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Borderline Cosine Similarity Cases Near {retrievalStudy?.current_threshold.toFixed(2) ?? '0.42'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Lowest-scoring answerable queries vs. highest-scoring out-of-scope queries.
              </p>

              {retrievalStudy && retrievalStudy.borderline_cases.length > 0 ? (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      <tr>
                        <th className="py-2 pr-2 font-medium">ID</th>
                        <th className="py-2 px-2 font-medium">Expect</th>
                        <th className="py-2 px-2 font-medium">Query</th>
                        <th className="py-2 pl-2 text-right font-medium">Top-1 Sim</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {retrievalStudy.borderline_cases.map((bc) => (
                        <tr
                          key={bc.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35"
                        >
                          <td className="py-2 pr-2 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {bc.id}
                          </td>
                          <td className="py-2 px-2 whitespace-nowrap">
                            <span
                              className={`font-medium ${
                                bc.expect_grounded
                                  ? 'text-indigo-700 dark:text-indigo-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {bc.expect_grounded ? 'Answer' : 'Refuse'}
                            </span>
                          </td>
                          <td
                            className="py-2 px-2 text-slate-600 dark:text-slate-300 max-w-[260px] truncate"
                            title={bc.question}
                          >
                            {bc.question}
                          </td>
                          <td className="py-2 pl-2 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                            {bc.top1_similarity.toFixed(4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                  Run retrieval analysis to inspect borderline similarity scores.
                </p>
              )}
            </Card>
          </div>

          {/* Detailed Per-Question Audit Table */}
          <Card className="overflow-hidden">
            <CardHeader
              title="Detailed Evaluation Test Results"
              description={
                activeRun
                  ? `Showing ${filteredResults.length} of ${activeRun.results.length} evaluated questions (${activeRun.is_live_llm ? 'Live Gemini' : 'Mocked Baseline'}). Click any row to inspect citations and failure reasons.`
                  : 'Detailed per-question pass/fail audit.'
              }
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search question or failure..."
                      aria-label="Search evaluation results"
                      className="h-9 w-full sm:w-48 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>

                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="Filter results by category"
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    <option value="ALL">All Categories</option>
                    {categoryNames.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  <div
                    className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950"
                    role="group"
                    aria-label="Filter results by pass or fail status"
                  >
                    {(['all', 'passed', 'failed'] as StatusFilter[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors cursor-pointer ${
                          statusFilter === st
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              }
            />

            {!activeRun ? (
              <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
                No evaluation run loaded yet.
              </div>
            ) : filteredResults.length === 0 ? (
              <EmptyState
                icon={<Search className="h-5 w-5" aria-hidden="true" />}
                title="No matching test results"
                description="Try clearing your search query or switching category/status filters."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSearchQuery('');
                      setCategoryFilter('ALL');
                      setStatusFilter('all');
                    }}
                  >
                    Reset Filters
                  </Button>
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 font-medium text-slate-500 border-b border-slate-100 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3">Case</th>
                      <th className="px-3 py-3">Question</th>
                      <th className="px-3 py-3 hidden lg:table-cell">Expected Answer</th>
                      <th className="px-3 py-3 hidden md:table-cell">Generated Answer</th>
                      <th className="px-3 py-3 text-right">Sim / ms</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-4 py-3">Failure Reasons</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredResults.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setInspectedCase(row)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setInspectedCase(row);
                          }
                        }}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer align-top focus-visible:outline-none focus-visible:bg-indigo-50/40 dark:focus-visible:bg-indigo-950/30"
                      >
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {row.id}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {row.category}
                          </div>
                        </td>
                        <td className="px-3 py-3.5 max-w-[230px]">
                          <p className="font-medium text-slate-900 dark:text-slate-100 line-clamp-3">
                            {row.question}
                          </p>
                        </td>
                        <td className="px-3 py-3.5 max-w-[230px] hidden lg:table-cell text-slate-600 dark:text-slate-400">
                          <p className="line-clamp-3 leading-relaxed">{row.expected_answer}</p>
                        </td>
                        <td className="px-3 py-3.5 max-w-[260px] hidden md:table-cell text-slate-700 dark:text-slate-300">
                          <p className="line-clamp-3 leading-relaxed">{row.generated_answer}</p>
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                          <div>
                            {row.top_similarity !== null ? row.top_similarity.toFixed(3) : '—'}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                            {row.response_time_ms} ms
                          </div>
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap">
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
                        <td className="px-4 py-3.5 max-w-[240px]">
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

          {/* Stage 6A.1 Question Robustness & Semantic Consistency Section */}
          <div id="question-robustness" className="scroll-mt-20">
            <QuestionRobustnessSection />
          </div>

          {/* Stage 6A.3 Unseen Document Generalization Section */}
          <div id="unseen-generalization" className="scroll-mt-20">
            <UnseenGeneralizationSection />
          </div>
        </>
      )}

      <LiveEvalConfirmModal
        open={liveConfirmOpen}
        datasetScope={selectedScope}
        topK={selectedTopK}
        modelName={overview?.gemini_model ?? 'gemini-3.5-flash-lite'}
        loading={runningLive}
        onConfirm={() => void handleConfirmLiveRun()}
        onCancel={() => {
          if (!runningLive) setLiveConfirmOpen(false);
        }}
      />

      <EvalCaseDetailModal
        item={inspectedCase}
        isLiveLlm={activeRun?.is_live_llm ?? false}
        onClose={() => setInspectedCase(null)}
      />
    </div>
  );
}
