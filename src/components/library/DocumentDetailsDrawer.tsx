import { useEffect, useMemo, useState } from 'react';
import { FileText, Search, X } from 'lucide-react';
import type { DocumentChunk, DocumentSummary } from '../../types/api';
import { formatBytes, formatUtcDate } from '../../utils/format';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '../ui/Button';
import { TableSkeletonRows } from '../ui/Skeleton';
import { Tooltip } from '../ui/Tooltip';

interface DocumentDetailsDrawerProps {
  document: DocumentSummary | null;
  chunks: DocumentChunk[];
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onRetry: () => void;
}

export function DocumentDetailsDrawer({
  document,
  chunks,
  loading,
  error,
  onClose,
  onRetry,
}: DocumentDetailsDrawerProps) {
  const [chunkQuery, setChunkQuery] = useState('');

  useEffect(() => {
    setChunkQuery('');
  }, [document?.doc_id]);

  useEffect(() => {
    if (!document) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [document, onClose]);

  const filteredChunks = useMemo(() => {
    const q = chunkQuery.trim().toLowerCase();
    if (!q) return chunks;
    return chunks.filter(
      (chunk) =>
        chunk.text.toLowerCase().includes(q) ||
        chunk.chunk_id.toLowerCase().includes(q) ||
        `page ${chunk.page_number}`.includes(q),
    );
  }, [chunks, chunkQuery]);

  if (!document) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 dark:bg-slate-950/70 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-doc-title"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col bg-white border-l border-slate-200 shadow-2xl dark:bg-slate-900 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5 dark:border-slate-800">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <FileText className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="drawer-doc-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                {document.document_name}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {document.page_count} pages · {document.chunk_count} chunks ·{' '}
                {formatBytes(document.file_size_bytes)} ·{' '}
                {document.source_type === 'sample' ? 'Sample Policy' : 'Uploaded'}
              </p>
            </div>
          </div>
          <Tooltip label="Close details (Esc)" side="left">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document details"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </Tooltip>
        </div>

        {/* Metadata strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/40">
          <div>
            <p className="text-slate-500 dark:text-slate-400">Document ID</p>
            <p
              className="mt-0.5 font-mono text-slate-800 dark:text-slate-200 truncate"
              title={document.doc_id}
            >
              {document.doc_id}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Processing Status</p>
            <p className="mt-0.5 font-medium text-emerald-700 dark:text-emerald-400">
              Indexed in ChromaDB
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Indexed At</p>
            <p className="mt-0.5 text-slate-800 dark:text-slate-200 tabular-nums">
              {formatUtcDate(document.uploaded_at)}
            </p>
          </div>
        </div>

        {/* Chunk search bar */}
        <div className="border-b border-slate-100 px-6 py-3 dark:border-slate-800">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={chunkQuery}
              onChange={(e) => setChunkQuery(e.target.value)}
              placeholder="Filter extracted chunks by keyword or page number..."
              aria-label="Filter extracted chunks"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400"
            />
          </div>
        </div>

        {/* Chunks body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          {loading ? (
            <TableSkeletonRows rows={4} />
          ) : error ? (
            <AlertBanner
              tone="error"
              title="Could not load extracted chunks"
              message={error}
              action={
                <Button variant="secondary" size="sm" onClick={onRetry}>
                  Retry
                </Button>
              }
            />
          ) : filteredChunks.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No extracted chunks match "{chunkQuery}".
            </p>
          ) : (
            filteredChunks.map((chunk) => (
              <article
                key={chunk.chunk_id}
                className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Page {chunk.page_number} · Chunk #{chunk.global_chunk_index + 1}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                    {chunk.char_count} chars · {chunk.chunk_id}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {chunk.text}
                </p>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
