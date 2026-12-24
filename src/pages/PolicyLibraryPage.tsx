import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Eye, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  ApiClientError,
  deletePolicyDocument,
  fetchDocumentChunks,
  fetchDocuments,
  uploadPolicyPdf,
} from '../services/api';
import type { DocumentChunk, DocumentSummary } from '../types/api';
import { formatBytes, formatUtcDate } from '../utils/format';
import { AdminAccessBar } from '../components/auth/AdminAccessBar';
import { DocumentDetailsDrawer } from '../components/library/DocumentDetailsDrawer';
import { PdfUploadZone } from '../components/library/PdfUploadZone';
import { AlertBanner } from '../components/ui/AlertBanner';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { EmptyState } from '../components/ui/EmptyState';
import { TableSkeletonRows } from '../components/ui/Skeleton';
import { Tooltip } from '../components/ui/Tooltip';

type SourceFilter = 'all' | 'sample' | 'upload';

interface BannerState {
  tone: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message: string;
}

export function PolicyLibraryPage() {
  const { isAuthenticated, openAuthModal, handleUnauthorizedError } = useAuth();
  const { activeWorkspaceId, activeWorkspace, refreshWorkspaces } = useWorkspace();
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [totalChunks, setTotalChunks] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<{ message: string; isNetwork: boolean } | null>(null);

  const [uploading, setUploading] = useState(false);
  const [banner, setBanner] = useState<BannerState | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');

  // Drawer state for inspecting chunks
  const [selectedDoc, setSelectedDoc] = useState<DocumentSummary | null>(null);
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [chunksLoading, setChunksLoading] = useState(false);
  const [chunksError, setChunksError] = useState<string | null>(null);

  // Delete confirmation modal state
  const [pendingDelete, setPendingDelete] = useState<DocumentSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadDocuments = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setLoadError(null);

    try {
      const res = await fetchDocuments(activeWorkspaceId);
      setDocuments(res.documents);
      setTotalChunks(res.total_chunks);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load policy documents from FastAPI.';
      const isNetwork = err instanceof ApiClientError ? err.isNetworkError : false;
      setLoadError({ message, isNetwork });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeWorkspaceId]);

  useEffect(() => {
    setSelectedDoc(null);
    setPendingDelete(null);
    setBanner(null);
    void loadDocuments(false);
  }, [loadDocuments]);

  const executeUpload = useCallback(
    async (file: File) => {
      setUploading(true);
      setBanner(null);

      try {
        const result = await uploadPolicyPdf(file, activeWorkspaceId);
        setBanner({
          tone: 'success',
          title: `Indexed "${result.document.document_name}"`,
          message: `${result.document.page_count} page(s) extracted into ${result.document.chunk_count} vector chunks in ${activeWorkspace?.name ?? activeWorkspaceId}.`,
        });
        await Promise.all([loadDocuments(true), refreshWorkspaces(activeWorkspaceId)]);
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          handleUnauthorizedError('Upload company policy PDF');
          return;
        }
        const message =
          err instanceof Error ? err.message : `Failed to upload "${file.name}".`;
        setBanner({
          tone: 'error',
          title: 'PDF upload failed',
          message,
        });
      } finally {
        setUploading(false);
      }
    },
    [activeWorkspace?.name, activeWorkspaceId, handleUnauthorizedError, loadDocuments, refreshWorkspaces],
  );

  const handleUpload = async (file: File) => {
    if (!isAuthenticated) {
      openAuthModal(`Upload "${file.name}"`, () => {
        void executeUpload(file);
      });
      return;
    }
    await executeUpload(file);
  };

  const openDocumentDetails = useCallback(async (doc: DocumentSummary) => {
    setSelectedDoc(doc);
    setChunks([]);
    setChunksError(null);
    setChunksLoading(true);

    try {
      const res = await fetchDocumentChunks(doc.doc_id, activeWorkspaceId);
      setChunks(res.chunks);
    } catch (err) {
      setChunksError(err instanceof Error ? err.message : 'Failed to load document chunks.');
    } finally {
      setChunksLoading(false);
    }
  }, [activeWorkspaceId]);

  const handleRequestDelete = (doc: DocumentSummary) => {
    if (!isAuthenticated) {
      openAuthModal(`Delete "${doc.document_name}"`, () => {
        setPendingDelete(doc);
      });
      return;
    }
    setPendingDelete(doc);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setBanner(null);

    const target = pendingDelete;
    try {
      await deletePolicyDocument(target.doc_id, activeWorkspaceId);
      if (selectedDoc?.doc_id === target.doc_id) {
        setSelectedDoc(null);
      }
      setPendingDelete(null);
      setBanner({
        tone: 'success',
        title: `Deleted "${target.document_name}"`,
        message: 'Removed PDF file, chunk metadata, and associated ChromaDB vectors.',
      });
      await Promise.all([loadDocuments(true), refreshWorkspaces(activeWorkspaceId)]);
    } catch (err) {
      setPendingDelete(null);
      if (err instanceof ApiClientError && err.status === 401) {
        handleUnauthorizedError(`Delete "${target.document_name}"`);
        return;
      }
      setBanner({
        tone: 'error',
        title: `Could not delete "${target.document_name}"`,
        message: err instanceof Error ? err.message : 'Unexpected delete error.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const filteredDocuments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (sourceFilter !== 'all' && doc.source_type !== sourceFilter) {
        return false;
      }
      if (!query) return true;
      return (
        doc.document_name.toLowerCase().includes(query) ||
        doc.doc_id.toLowerCase().includes(query)
      );
    });
  }, [documents, searchQuery, sourceFilter]);

  const hasFilters = searchQuery.trim().length > 0 || sourceFilter !== 'all';

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Policy Library
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            {activeWorkspace?.name ?? 'TechNova Solutions'} ·{' '}
            {loading
              ? 'loading counts...'
              : loadError
                ? 'document metrics unavailable'
                : `${documents.length} documents · ${totalChunks} indexed chunks`}
          </p>
        </div>

        <Tooltip label="Reload stored policy list" side="bottom-end">
          <Button
            variant="secondary"
            size="sm"
            loading={refreshing}
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => void loadDocuments(true)}
          >
            Refresh
          </Button>
        </Tooltip>
      </div>

      {/* Stage 5 Admin Protection Bar */}
      <AdminAccessBar scopeDescription="Admin authentication is required to upload or delete policy PDFs." />

      {/* Feedback banner */}
      {banner ? (
        <AlertBanner
          tone={banner.tone}
          title={banner.title}
          message={banner.message}
          onDismiss={() => setBanner(null)}
        />
      ) : null}

      {/* Backend connection error */}
      {loadError ? (
        <AlertBanner
          tone="error"
          title="Could not fetch policy library"
          message={
            loadError.isNetwork
              ? `${loadError.message} Start FastAPI locally with: uvicorn app.main:app --reload --port 8001`
              : loadError.message
          }
          action={
            <Button variant="secondary" size="sm" onClick={() => void loadDocuments(false)}>
              Retry
            </Button>
          }
        />
      ) : null}

      {/* PDF upload zone */}
      <Card className="p-5">
        <PdfUploadZone
          uploading={uploading}
          onUpload={handleUpload}
          onValidationError={(msg) =>
            setBanner({
              tone: 'warning',
              title: 'Invalid file selected',
              message: msg,
            })
          }
        />
      </Card>

      {/* Search, filter & documents table */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Stored Policy Documents"
          description="Each uploaded PDF is parsed with PyPDF, split into chunks, and indexed in ChromaDB."
          action={
            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search policies..."
                  aria-label="Search policy documents"
                  className="h-9 w-full sm:w-56 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400"
                />
              </div>

              <div
                className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800/70"
                role="group"
                aria-label="Filter by policy source"
              >
                {(['all', 'sample', 'upload'] as const).map((filterKey) => (
                  <button
                    key={filterKey}
                    type="button"
                    onClick={() => setSourceFilter(filterKey)}
                    className={`rounded-md px-2.5 py-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 ${
                      sourceFilter === filterKey
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {filterKey === 'all'
                      ? 'All'
                      : filterKey === 'sample'
                        ? 'Sample'
                        : 'Uploaded'}
                  </button>
                ))}
              </div>
            </div>
          }
        />

        {loading ? (
          <TableSkeletonRows rows={6} />
        ) : loadError && documents.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
            title="Policy library unavailable"
            description="Could not retrieve stored PDF documents while the backend connection is unavailable."
            action={
              <Button variant="secondary" size="sm" onClick={() => void loadDocuments(false)}>
                Retry
              </Button>
            }
          />
        ) : documents.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
            title="No policy documents yet"
            description="Upload a text-selectable company policy PDF above to start indexing documents."
          />
        ) : filteredDocuments.length === 0 ? (
          <EmptyState
            icon={<Search className="h-5 w-5" aria-hidden="true" />}
            title="No matching policy documents"
            description="Try a different file name search or switch the source filter back to All."
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setSourceFilter('all');
                  }}
                >
                  Clear Filters
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-medium text-slate-500 border-b border-slate-100 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-3">Document Name</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3 text-right">Pages</th>
                  <th className="px-4 py-3 text-right">Chunks</th>
                  <th className="px-4 py-3 text-right hidden md:table-cell">File Size</th>
                  <th className="px-4 py-3 hidden lg:table-cell">Indexed At</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDocuments.map((doc) => (
                  <tr
                    key={doc.doc_id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-6 py-4">
                      <button
                        type="button"
                        onClick={() => void openDocumentDetails(doc)}
                        className="text-left font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400 focus-visible:outline-none focus-visible:underline cursor-pointer"
                      >
                        {doc.document_name}
                      </button>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                        {doc.doc_id}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {doc.source_type === 'sample' ? 'Sample Policy' : 'Uploaded'}
                    </td>
                    <td className="px-4 py-4 text-right text-slate-700 dark:text-slate-300 tabular-nums">
                      {doc.page_count}
                    </td>
                    <td className="px-4 py-4 text-right text-slate-700 dark:text-slate-300 tabular-nums">
                      {doc.chunk_count}
                    </td>
                    <td className="px-4 py-4 text-right text-slate-500 dark:text-slate-400 tabular-nums hidden md:table-cell whitespace-nowrap">
                      {formatBytes(doc.file_size_bytes)}
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums hidden lg:table-cell whitespace-nowrap">
                      {formatUtcDate(doc.uploaded_at)}
                    </td>
                    <td className="px-4 py-4 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      Indexed
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Tooltip label="Inspect extracted PDF chunks" side="top">
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => void openDocumentDetails(doc)}
                          >
                            Inspect
                          </Button>
                        </Tooltip>
                        <Tooltip label="Delete PDF & vectors" side="top">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Delete ${doc.document_name}`}
                            icon={
                              <Trash2
                                className="h-3.5 w-3.5 text-red-600 dark:text-red-400"
                                aria-hidden="true"
                              />
                            }
                            onClick={() => handleRequestDelete(doc)}
                          >
                            <span className="text-red-600 dark:text-red-400">Delete</span>
                          </Button>
                        </Tooltip>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Chunk inspection drawer */}
      <DocumentDetailsDrawer
        document={selectedDoc}
        chunks={chunks}
        loading={chunksLoading}
        error={chunksError}
        onClose={() => setSelectedDoc(null)}
        onRetry={() => {
          if (selectedDoc) void openDocumentDetails(selectedDoc);
        }}
      />

      {/* Delete confirmation dialog */}
      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Delete policy document?"
        description={
          pendingDelete
            ? `This will permanently remove "${pendingDelete.document_name}" along with its ${pendingDelete.chunk_count} extracted chunks and ChromaDB vectors.`
            : ''
        }
        confirmLabel="Delete Policy"
        loading={deleting}
        onCancel={() => {
          if (!deleting) setPendingDelete(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
