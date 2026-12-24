import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, FileText, PanelRightOpen } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import type { Citation } from '../../types/api';
import { Tooltip } from '../ui/Tooltip';

interface CitationCardProps {
  citation: Citation;
  index: number;
  selected: boolean;
  onInspect: (citation: Citation) => void;
}

export function CitationCard({ citation, index, selected, onInspect }: CitationCardProps) {
  const { settings } = useSettings();
  const [expanded, setExpanded] = useState(settings.autoExpandCitations);

  useEffect(() => {
    setExpanded(settings.autoExpandCitations);
  }, [settings.autoExpandCitations]);

  return (
    <div
      className={`rounded-lg border transition-colors duration-150 ${
        selected
          ? 'border-indigo-400 bg-indigo-50/30 dark:border-indigo-500 dark:bg-indigo-950/35'
          : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-slate-700'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="flex flex-1 items-center gap-2.5 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 rounded cursor-pointer"
        >
          <FileText
            className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
              [{index + 1}] {citation.document_name}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>Page {citation.page_number}</span>
              {settings.showSimilarityScores ? (
                <>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono">
                    {(citation.similarity_score * 100).toFixed(1)}% match
                  </span>
                </>
              ) : null}
            </div>
          </div>
          {expanded ? (
            <ChevronUp
              className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
          )}
        </button>

        <Tooltip label="Open full passage in Citation Inspector" side="top">
          <button
            type="button"
            onClick={() => onInspect(citation)}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 ${
              selected
                ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-800'
            }`}
          >
            <PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />
            {selected ? 'Inspecting' : 'Inspect'}
          </button>
        </Tooltip>
      </div>

      {expanded ? (
        <div className="border-t border-slate-200/80 bg-white px-3.5 py-3 rounded-b-lg dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
            {citation.supporting_text}
          </p>
          <p className="mt-2 font-mono text-[11px] text-slate-400 dark:text-slate-500">
            Chunk ID: {citation.chunk_id}
          </p>
        </div>
      ) : null}
    </div>
  );
}
