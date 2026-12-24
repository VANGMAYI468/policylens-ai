import { useEffect } from 'react';
import { BookOpen, FileText, ShieldCheck, X } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import type { Citation } from '../../types/api';
import type { ChatTurn } from '../../types/chat';
import { Tooltip } from '../ui/Tooltip';

interface CitationInspectorPanelProps {
  turn: ChatTurn | null;
  citation: Citation | null;
  onSelectCitation: (citation: Citation) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function InspectorBody({
  turn,
  citation,
  onSelectCitation,
}: {
  turn: ChatTurn | null;
  citation: Citation | null;
  onSelectCitation: (citation: Citation) => void;
}) {
  const { settings } = useSettings();

  if (!turn || !turn.response || !citation) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          <BookOpen className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
          Citation Inspector
        </h3>
        <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Select any source citation in an AI answer to inspect the exact ChromaDB policy excerpt,
          page number, and chunk verification details.
        </p>
      </div>
    );
  }

  const citations = turn.response.citations;

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-5">
      {/* Query context */}
      <div className="space-y-1.5 pb-4 border-b border-slate-100 dark:border-slate-800">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
          Inspected Query
        </p>
        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
          {turn.question}
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          Model: <span className="font-mono">{turn.response.model}</span> · Top-K retrieved:{' '}
          {turn.response.retrieved_chunks_count} · Threshold:{' '}
          {(turn.response.relevance_threshold * 100).toFixed(0)}%
        </p>
      </div>

      {/* Multi-citation selector when an answer cites >1 chunk */}
      {citations.length > 1 ? (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Citations in Answer ({citations.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {citations.map((item, idx) => {
              const active = item.chunk_id === citation.chunk_id;
              return (
                <button
                  key={item.chunk_id}
                  type="button"
                  onClick={() => onSelectCitation(item)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 ${
                    active
                      ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  [{idx + 1}] p. {item.page_number}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Selected citation header */}
      <div className="space-y-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
              {citation.document_name}
            </h4>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Page {citation.page_number}
              {settings.showSimilarityScores
                ? ` · Similarity ${(citation.similarity_score * 100).toFixed(1)}%`
                : ''}
            </p>
          </div>
        </div>

        {/* Metadata table */}
        <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 text-xs dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
              Chunk ID
            </dt>
            <dd
              className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate"
              title={citation.chunk_id}
            >
              {citation.chunk_id}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
              Document ID
            </dt>
            <dd
              className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate"
              title={citation.doc_id}
            >
              {citation.doc_id}
            </dd>
          </div>
          {settings.showSimilarityScores ? (
            <div className="flex items-center justify-between gap-3 py-2">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                Cosine Similarity
              </dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                {citation.similarity_score.toFixed(4)}
              </dd>
            </div>
          ) : null}
        </dl>

        {/* Verbatim supporting text */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
              Verbatim Supporting Passage
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Verified Chunk
            </span>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 whitespace-pre-wrap">
            {citation.supporting_text}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CitationInspectorPanel({
  turn,
  citation,
  onSelectCitation,
  mobileOpen,
  onCloseMobile,
}: CitationInspectorPanelProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      {/* Desktop right-side inspector panel */}
      <aside
        aria-label="Citation Inspector"
        className="hidden xl:flex xl:w-[360px] xl:shrink-0 xl:flex-col rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex h-12 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
            Citation Inspector
          </h3>
          {citation ? (
            <span className="font-mono text-[11px] text-indigo-700 dark:text-indigo-400 tabular-nums">
              Page {citation.page_number}
            </span>
          ) : null}
        </div>
        <InspectorBody turn={turn} citation={citation} onSelectCitation={onSelectCitation} />
      </aside>

      {/* Mobile & tablet slide-over citation drawer */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 dark:bg-slate-950/70 backdrop-blur-[1px] xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Citation Inspector"
          onClick={onCloseMobile}
        >
          <div
            className="flex h-full w-full max-w-md flex-col bg-white border-l border-slate-200 shadow-2xl dark:bg-slate-900 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Citation Inspector
              </h3>
              <Tooltip label="Close inspector (Esc)" side="left">
                <button
                  type="button"
                  onClick={onCloseMobile}
                  aria-label="Close citation inspector"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </Tooltip>
            </div>
            <InspectorBody turn={turn} citation={citation} onSelectCitation={onSelectCitation} />
          </div>
        </div>
      ) : null}
    </>
  );
}
