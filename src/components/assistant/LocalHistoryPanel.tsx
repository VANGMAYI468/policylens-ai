import { useEffect } from 'react';
import { History, Plus, Trash2, X } from 'lucide-react';
import type { LocalChatSession } from '../../types/chat';
import { formatUtcDate } from '../../utils/format';
import { Button } from '../ui/Button';
import { Tooltip } from '../ui/Tooltip';

interface LocalHistoryPanelProps {
  open: boolean;
  sessions: LocalChatSession[];
  activeSessionId: string;
  onSelectSession: (sessionId: string) => void;
  onNewChat: () => void;
  onDeleteSession: (sessionId: string) => void;
  onClearAll: () => void;
  onClose: () => void;
}

export function LocalHistoryPanel({
  open,
  sessions,
  activeSessionId,
  onSelectSession,
  onNewChat,
  onDeleteSession,
  onClearAll,
  onClose,
}: LocalHistoryPanelProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const nonEmptySessions = sessions.filter((s) => s.turns.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 dark:bg-slate-950/70 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Local browser chat history"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-sm flex-col bg-white border-l border-slate-200 shadow-2xl dark:bg-slate-900 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <History
              className="h-4 w-4 text-indigo-600 dark:text-indigo-400"
              aria-hidden="true"
            />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Local Chat History
            </h3>
          </div>
          <Tooltip label="Close history (Esc)" side="left">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close history panel"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </Tooltip>
        </div>

        <div className="border-b border-slate-100 bg-slate-50/80 px-5 py-3 text-xs text-slate-600 leading-relaxed dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
          Saved strictly in <span className="font-mono">localStorage</span> on this browser. The
          backend remains <span className="font-medium text-slate-800 dark:text-slate-200">single-turn</span>{' '}
          without conversational memory across questions.
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3 dark:border-slate-800">
          <Button
            variant="primary"
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => {
              onNewChat();
              onClose();
            }}
          >
            New Chat
          </Button>
          {nonEmptySessions.length > 0 ? (
            <Button variant="ghost" size="sm" onClick={onClearAll}>
              Clear All
            </Button>
          ) : null}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {nonEmptySessions.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 px-4">
              No saved questions yet. Ask a policy question to store a local session here.
            </p>
          ) : (
            nonEmptySessions.map((session) => {
              const isActive = session.id === activeSessionId;
              return (
                <div
                  key={session.id}
                  className={`group flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 transition-colors ${
                    isActive
                      ? 'border-indigo-300 bg-indigo-50/60 dark:border-indigo-700 dark:bg-indigo-950/50'
                      : 'border-transparent hover:border-slate-200 hover:bg-slate-50 dark:hover:border-slate-800 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSession(session.id);
                      onClose();
                    }}
                    className="flex-1 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 rounded cursor-pointer"
                  >
                    <p
                      className={`text-xs font-medium truncate ${
                        isActive
                          ? 'text-indigo-900 dark:text-indigo-200'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {session.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {session.turns.length}{' '}
                      {session.turns.length === 1 ? 'question' : 'questions'} ·{' '}
                      {formatUtcDate(session.updatedAt)}
                    </p>
                  </button>

                  <Tooltip label="Delete session" side="left">
                    <button
                      type="button"
                      onClick={() => onDeleteSession(session.id)}
                      aria-label={`Delete saved session "${session.title}"`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:text-slate-500 dark:hover:bg-red-950/60 dark:hover:text-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </Tooltip>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
