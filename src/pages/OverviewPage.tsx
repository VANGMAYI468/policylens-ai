import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Cpu,
  Database,
  FileText,
  Layers,
  MessageSquareText,
  RefreshCw,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { ApiClientError, fetchDocuments, fetchHealth } from '../services/api';
import type { DocumentListResponse, HealthResponse } from '../types/api';
import { formatBytes, formatUtcDate } from '../utils/format';
import { AlertBanner } from '../components/ui/AlertBanner';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonLine, TableSkeletonRows } from '../components/ui/Skeleton';
import { Tooltip } from '../components/ui/Tooltip';

export function OverviewPage() {
  const { activeWorkspaceId, activeWorkspace } = useWorkspace();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [documents, setDocuments] = useState<DocumentListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<{ message: string; isNetwork: boolean } | null>(null);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const [healthData, docsData] = await Promise.all([
        fetchHealth(activeWorkspaceId),
        fetchDocuments(activeWorkspaceId),
      ]);
      setHealth(healthData);
      setDocuments(docsData);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to load workspace status from the backend.';
      const isNetwork = err instanceof ApiClientError ? err.isNetworkError : false;
      setError({ message, isNetwork });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeWorkspaceId]);

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  const backendUnavailable = !loading && Boolean(error || !health);
  const docCount = backendUnavailable ? null : (health?.document_count ?? documents?.total_documents ?? 0);
  const chunkCount = backendUnavailable ? null : (health?.chunk_count ?? documents?.total_chunks ?? 0);
  const vectorCount = backendUnavailable ? null : (health?.vector_count ?? 0);

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Policy Knowledge Workspace
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Live backend inventory, vector index counts, and service readiness for{' '}
            {activeWorkspace?.name ?? 'TechNova Solutions'}.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Tooltip label="Reload backend metrics and policy list" side="bottom-end">
            <Button
              variant="secondary"
              size="sm"
              loading={refreshing}
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => void loadDashboard(true)}
            >
              Refresh
            </Button>
          </Tooltip>
          <Link
            to="/library"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white shadow-xs hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 dark:focus-visible:ring-indigo-400 dark:focus-visible:ring-offset-slate-950 whitespace-nowrap"
          >
            Open Policy Library
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Error banner */}
      {error ? (
        <AlertBanner
          tone="error"
          title="Backend connection unavailable"
          message={
            error.isNetwork
              ? `${error.message} Start FastAPI locally with: uvicorn app.main:app --reload --port 8001`
              : error.message
          }
          action={
            <Button variant="secondary" size="sm" onClick={() => void loadDashboard(false)}>
              Retry
            </Button>
          }
        />
      ) : null}

      {/* KPI summary grid */}
      <section
        aria-label="Workspace metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Policy Documents
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          {loading ? (
            <SkeletonLine className="mt-3 h-8 w-16" />
          ) : docCount === null ? (
            <p className="mt-3 text-xl font-semibold tracking-tight text-amber-700 dark:text-amber-400">
              Unavailable
            </p>
          ) : (
            <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {docCount}
            </p>
          )}
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {docCount === null && !loading
              ? 'Could not reach document registry'
              : 'Active PDFs in document registry'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Indexed Chunks
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          {loading ? (
            <SkeletonLine className="mt-3 h-8 w-16" />
          ) : chunkCount === null ? (
            <p className="mt-3 text-xl font-semibold tracking-tight text-amber-700 dark:text-amber-400">
              Unavailable
            </p>
          ) : (
            <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {chunkCount}
            </p>
          )}
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {chunkCount === null && !loading
              ? 'Chunk metrics unavailable'
              : 'LangChain text passages with page metadata'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              ChromaDB Vectors
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <Database className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          {loading ? (
            <SkeletonLine className="mt-3 h-8 w-16" />
          ) : vectorCount === null ? (
            <p className="mt-3 text-xl font-semibold tracking-tight text-amber-700 dark:text-amber-400">
              Unavailable
            </p>
          ) : (
            <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {vectorCount}
            </p>
          )}
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {health ? `Model: ${health.embedding_model}` : 'Vector count unavailable'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              System Health
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <Cpu className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          {loading ? (
            <SkeletonLine className="mt-3 h-8 w-24" />
          ) : (
            <p
              className={`mt-3 ${
                health?.status === 'ok'
                  ? 'text-2xl text-emerald-700 dark:text-emerald-400'
                  : error
                    ? 'text-xl text-red-700 dark:text-red-400'
                    : 'text-2xl text-red-700 dark:text-red-400'
              } font-semibold tracking-tight`}
            >
              {health?.status === 'ok' ? 'Healthy' : error ? 'Unavailable' : 'Offline'}
            </p>
          )}
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {health
              ? `Gemini ${health.gemini_configured ? 'configured' : 'missing key'} · Threshold ${health.relevance_threshold.toFixed(2)}`
              : error
                ? 'Backend health check failed'
                : 'Waiting for FastAPI /api/health'}
          </p>
        </Card>
      </section>

      {/* Main content split: Indexed Policies table + Runtime / Assistant launchpad */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2 overflow-hidden">
          <CardHeader
            title="Indexed Policy Documents"
            description="Synchronized between local PDF storage and ChromaDB vector collection."
            action={
              <Link
                to="/library"
                className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 focus-visible:outline-none focus-visible:underline whitespace-nowrap"
              >
                Manage library →
              </Link>
            }
          />

          {loading ? (
            <TableSkeletonRows rows={6} />
          ) : error && !documents ? (
            <EmptyState
              icon={<Database className="h-5 w-5" aria-hidden="true" />}
              title="Policy metrics unavailable"
              description="Unable to load indexed documents while the backend API is unreachable."
              action={
                <Button variant="secondary" size="sm" onClick={() => void loadDashboard(false)}>
                  Retry
                </Button>
              }
            />
          ) : !documents || documents.documents.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
              title="No policy documents indexed"
              description={`Upload a PDF in the Policy Library for ${activeWorkspace?.name ?? 'this workspace'} to extract text chunks and build searchable vector embeddings.`}
              action={
                <Link
                  to="/library"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white shadow-xs hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                >
                  Go to Policy Library
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50/80 text-xs font-medium text-slate-500 border-b border-slate-100 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-800">
                  <tr>
                    <th className="px-6 py-3">Document</th>
                    <th className="px-4 py-3 text-right">Pages</th>
                    <th className="px-4 py-3 text-right">Chunks</th>
                    <th className="px-4 py-3 text-right hidden sm:table-cell">Size</th>
                    <th className="px-6 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {documents.documents.map((doc) => (
                    <tr
                      key={doc.doc_id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-6 py-3.5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {doc.document_name}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {doc.source_type === 'sample' ? 'Sample Policy' : 'Uploaded'} · Updated{' '}
                          <span className="tabular-nums">{formatUtcDate(doc.uploaded_at)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right text-slate-700 dark:text-slate-300 tabular-nums">
                        {doc.page_count}
                      </td>
                      <td className="px-4 py-3.5 text-right text-slate-700 dark:text-slate-300 tabular-nums">
                        {doc.chunk_count}
                      </td>
                      <td className="px-4 py-3.5 text-right text-slate-500 dark:text-slate-400 tabular-nums hidden sm:table-cell">
                        {formatBytes(doc.file_size_bytes)}
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          Indexed
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <Card className="p-6">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Backend Pipeline Status
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Verified runtime parameters reported directly by FastAPI.
            </p>

            <dl className="mt-4 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                  API Version
                </dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200">
                  {health ? `v${health.version}` : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                  Embedding Model
                </dt>
                <dd
                  className="font-mono text-slate-800 dark:text-slate-200 truncate"
                  title={health?.embedding_model}
                >
                  {health?.embedding_model ?? '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                  Gemini Model
                </dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200 truncate">
                  {health?.gemini_model ?? '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                  Gemini API Key
                </dt>
                <dd
                  className={`font-medium whitespace-nowrap ${
                    health?.gemini_configured
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {health
                    ? health.gemini_configured
                      ? 'Configured (server-side)'
                      : 'Not configured'
                    : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                  Default Retrieval Top-K
                </dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                  {health ? `Top-${health.default_top_k}` : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                  Relevance Threshold
                </dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                  {health ? health.relevance_threshold.toFixed(2) : '—'}
                </dd>
              </div>
            </dl>
          </Card>

          <Card className="p-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                <MessageSquareText className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  AI Policy Assistant
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Grounded Q&amp;A + Citation Inspector
                </p>
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Ask natural-language policy questions backed by ChromaDB retrieval and inspect
              verified source passages side by side.
            </p>
            <div className="mt-4">
              <Link
                to="/assistant"
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 focus-visible:outline-none focus-visible:underline"
              >
                Open AI Assistant →
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
