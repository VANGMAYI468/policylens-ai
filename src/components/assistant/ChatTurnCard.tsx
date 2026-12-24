import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
  Loader2,
  MessageCircle,
  RotateCcw,
} from 'lucide-react';
import type { Citation, RefusalReason } from '../../types/api';
import type { ChatTurn } from '../../types/chat';
import { formatUtcDate } from '../../utils/format';
import { Button } from '../ui/Button';
import { SkeletonLine } from '../ui/Skeleton';
import { Tooltip } from '../ui/Tooltip';
import { CitationCard } from './CitationCard';

const REFUSAL_LABELS: Record<string, string> = {
  below_relevance_threshold: 'No close policy match (below relevance threshold)',
  empty_knowledge_base: 'Knowledge base has no indexed documents',
  prompt_injection_blocked: 'Prompt-override pattern blocked by safety guardrail',
  insufficient_context: 'Insufficient or ambiguous policy evidence',
  unverified_citations: 'Citation verification failed closed',
  conversational_greeting: 'Conversational greeting handled locally',
};

function formatRefusalLabel(reason: RefusalReason | null): string {
  if (!reason) return 'Unsupported or out-of-scope question';
  return REFUSAL_LABELS[reason] ?? reason.replace(/_/g, ' ');
}

interface ChatTurnCardProps {
  turn: ChatTurn;
  selectedChunkId: string | null;
  selectedTurnId: string | null;
  isBusy: boolean;
  onInspectCitation: (turn: ChatTurn, citation: Citation) => void;
  onRetry: (turn: ChatTurn) => void;
  onSelectQuestion?: (question: string) => void;
}

export function ChatTurnCard({
  turn,
  selectedChunkId,
  selectedTurnId,
  isBusy,
  onInspectCitation,
  onRetry,
  onSelectQuestion,
}: ChatTurnCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!turn.response) return;
    const citationsSuffix =
      turn.response.citations.length > 0
        ? `\n\nSources:\n${turn.response.citations
            .map((c) => `- ${c.document_name} (Page ${c.page_number})`)
            .join('\n')}`
        : '';

    try {
      await navigator.clipboard.writeText(`${turn.response.answer}${citationsSuffix}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  const isGreeting = turn.response?.refusal_reason === 'conversational_greeting';
  const clarifyingQuestions = turn.response?.clarifying_questions ?? [];
  const hasClarifications =
    Boolean(turn.response?.clarification_needed) || clarifyingQuestions.length > 0;

  return (
    <div className="space-y-4">
      {/* User message bubble */}
      <div className="flex justify-end">
        <div className="max-w-2xl rounded-xl bg-indigo-600 px-4 py-3 text-sm text-white shadow-xs dark:bg-indigo-500">
          <p className="whitespace-pre-wrap leading-relaxed">{turn.question}</p>
          <div className="mt-1.5 flex flex-wrap items-center justify-end gap-2 text-[11px] text-indigo-100 tabular-nums">
            <span>{formatUtcDate(turn.createdAt)}</span>
            {turn.docName ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[220px]">Scoped to {turn.docName}</span>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {/* Assistant / loading / error card */}
      <div className="flex justify-start">
        {turn.status === 'loading' ? (
          <div className="w-full max-w-3xl rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2.5 text-xs font-medium text-indigo-700 dark:text-indigo-400">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Searching policy chunks &amp; generating grounded answer...</span>
            </div>
            <SkeletonLine className="h-4 w-11/12" />
            <SkeletonLine className="h-4 w-4/5" />
            <SkeletonLine className="h-4 w-2/3" />
          </div>
        ) : turn.status === 'error' && turn.error ? (
          <div
            role="alert"
            className="w-full max-w-3xl rounded-xl border border-red-200 bg-red-50/75 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-100"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertCircle
                  className="h-5 w-5 shrink-0 mt-0.5 text-red-600 dark:text-red-400"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-red-950 dark:text-red-100">{turn.error.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-red-900/90 dark:text-red-200/90">
                    {turn.error.message}
                  </p>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={isBusy}
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => onRetry(turn)}
              >
                Retry
              </Button>
            </div>
          </div>
        ) : turn.response ? (
          <article
            className={`w-full max-w-3xl rounded-xl border p-5 shadow-xs space-y-4 ${
              isGreeting
                ? 'border-indigo-200 bg-indigo-50/40 dark:border-indigo-900/60 dark:bg-indigo-950/20'
                : turn.response.grounded
                  ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                  : 'border-amber-200 bg-amber-50/50 dark:border-amber-900/60 dark:bg-amber-950/25'
            }`}
          >
            {/* Metadata & actions header */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                {isGreeting ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-indigo-700 dark:text-indigo-400">
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    Conversational Greeting
                  </span>
                ) : turn.response.grounded ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    {turn.response.clarification_needed
                      ? 'Grounded Summary + Clarification'
                      : 'Grounded Policy Answer'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-medium text-amber-800 dark:text-amber-300">
                    <AlertTriangle
                      className="h-4 w-4 text-amber-600 dark:text-amber-400"
                      aria-hidden="true"
                    />
                    Unsupported / Refused
                  </span>
                )}
                {!isGreeting ? (
                  <>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {turn.response.citations.length}{' '}
                      {turn.response.citations.length === 1 ? 'citation' : 'citations'}
                    </span>
                  </>
                ) : null}
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {turn.response.response_time_ms} ms
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <Tooltip label="Copy answer and citation sources" side="top">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check
                          className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy
                          className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400"
                          aria-hidden="true"
                        />
                        Copy
                      </>
                    )}
                  </button>
                </Tooltip>
                <Tooltip label="Re-run this question against the policy index" side="top">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRetry(turn)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw
                      className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400"
                      aria-hidden="true"
                    />
                    Retry
                  </button>
                </Tooltip>
              </div>
            </div>

            {/* Main answer text */}
            <div className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
              {turn.response.answer}
            </div>

            {/* Clarifying follow-up prompts / greeting quick questions */}
            {hasClarifications && clarifyingQuestions.length > 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <HelpCircle
                    className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400"
                    aria-hidden="true"
                  />
                  <span>
                    {isGreeting ? 'Try Asking About' : 'Need a Specific Rule? Ask a Follow-Up'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {clarifyingQuestions.map((followUp) => (
                    <button
                      key={followUp}
                      type="button"
                      disabled={isBusy || !onSelectQuestion}
                      onClick={() => onSelectQuestion?.(followUp)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left text-xs font-medium text-slate-700 shadow-xs transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 hover:text-indigo-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-600 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300 disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
                    >
                      <span>{followUp}</span>
                      <ArrowUpRight className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Unsupported detail note when grounded=false (skip for friendly conversational greetings) */}
            {!turn.response.grounded && !isGreeting ? (
              <div className="rounded-lg border border-amber-200/80 bg-white/80 px-3.5 py-2.5 text-xs text-slate-600 space-y-1 dark:border-amber-900/50 dark:bg-slate-900/80 dark:text-slate-300">
                <p>
                  <span className="font-medium text-slate-800 dark:text-slate-100">Reason:</span>{' '}
                  {formatRefusalLabel(turn.response.refusal_reason)}
                </p>
                {turn.response.top_similarity !== null ? (
                  <p className="tabular-nums text-slate-500 dark:text-slate-400">
                    Top similarity: {(turn.response.top_similarity * 100).toFixed(1)}% (required{' '}
                    {(turn.response.relevance_threshold * 100).toFixed(0)}%)
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Expandable citation cards */}
            {turn.response.citations.length > 0 ? (
              <div className="pt-2 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Verified Source Citations
                </p>
                <div className="space-y-2">
                  {turn.response.citations.map((citation, idx) => (
                    <CitationCard
                      key={`${turn.id}_${citation.chunk_id}`}
                      citation={citation}
                      index={idx}
                      selected={
                        selectedTurnId === turn.id && selectedChunkId === citation.chunk_id
                      }
                      onInspect={(selectedCitation) =>
                        onInspectCitation(turn, selectedCitation)
                      }
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </article>
        ) : null}
      </div>
    </div>
  );
}
