import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { History, PanelRightOpen, Plus, SendHorizontal } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  classifyChatError,
  fetchDocuments,
  fetchHealth,
  sendChatQuestion,
} from '../services/api';
import type { Citation, DocumentSummary, HealthResponse } from '../types/api';
import type { ChatTurn, LocalChatSession } from '../types/chat';
import {
  createEmptySession,
  deriveSessionTitle,
  generateLocalId,
  loadLocalChatSessions,
  saveLocalChatSessions,
} from '../utils/chatStorage';
import { ChatTurnCard } from '../components/assistant/ChatTurnCard';
import { ChatWelcome } from '../components/assistant/ChatWelcome';
import { CitationInspectorPanel } from '../components/assistant/CitationInspectorPanel';
import { LocalHistoryPanel } from '../components/assistant/LocalHistoryPanel';
import { AlertBanner } from '../components/ui/AlertBanner';
import { Button } from '../components/ui/Button';
import { Tooltip } from '../components/ui/Tooltip';

export function AssistantPage() {
  const { settings } = useSettings();
  const { activeWorkspaceId, activeWorkspace } = useWorkspace();

  const [sessions, setSessions] = useState<LocalChatSession[]>(() => {
    const loaded = loadLocalChatSessions(activeWorkspaceId);
    return loaded.length > 0 ? loaded : [createEmptySession()];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    const loaded = loadLocalChatSessions(activeWorkspaceId);
    return loaded.length > 0 ? loaded[0].id : '';
  });

  const lastWorkspaceRef = useRef<string>(activeWorkspaceId);

  // When switching workspaces, swap isolated chat sessions & reset doc filter/inspector
  useEffect(() => {
    if (lastWorkspaceRef.current === activeWorkspaceId) return;
    lastWorkspaceRef.current = activeWorkspaceId;
    const loaded = loadLocalChatSessions(activeWorkspaceId);
    const nextSessions = loaded.length > 0 ? loaded : [createEmptySession()];
    setSessions(nextSessions);
    setActiveSessionId(nextSessions[0].id);
    setSelectedDocId('');
    setInspectedSelection(null);
    setQuestionInput('');
  }, [activeWorkspaceId]);

  // Sync initial activeSessionId when starting fresh
  useEffect(() => {
    if (!activeSessionId && sessions.length > 0) {
      setActiveSessionId(sessions[0].id);
    }
  }, [activeSessionId, sessions]);

  useEffect(() => {
    if (lastWorkspaceRef.current !== activeWorkspaceId) return;
    saveLocalChatSessions(sessions, activeWorkspaceId);
  }, [sessions, activeWorkspaceId]);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [questionInput, setQuestionInput] = useState('');
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [isSending, setIsSending] = useState(false);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [inspectedSelection, setInspectedSelection] = useState<{
    turnId: string;
    chunkId: string;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const loadWorkspaceStatus = useCallback(async () => {
    setStatusError(null);
    try {
      const [healthRes, docsRes] = await Promise.all([
        fetchHealth(activeWorkspaceId),
        fetchDocuments(activeWorkspaceId),
      ]);
      setHealth(healthRes);
      setDocuments(docsRes.documents);
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : 'Unable to reach FastAPI backend.',
      );
    }
  }, [activeWorkspaceId]);

  useEffect(() => {
    void loadWorkspaceStatus();
  }, [loadWorkspaceStatus]);

  const activeSession = useMemo(() => {
    return sessions.find((s) => s.id === activeSessionId) ?? sessions[0];
  }, [sessions, activeSessionId]);

  const savedSessionCount = useMemo(
    () => sessions.filter((s) => s.turns.length > 0).length,
    [sessions],
  );

  // Auto-scroll when turns update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeSession?.id, activeSession?.turns.length]);

  // Reset inspector selection when switching chats to the latest grounded turn if any
  useEffect(() => {
    if (!activeSession) {
      setInspectedSelection(null);
      return;
    }
    const latestGrounded = [...activeSession.turns]
      .reverse()
      .find((t) => t.status === 'success' && t.response?.grounded && t.response.citations.length > 0);
    if (latestGrounded && latestGrounded.response?.citations[0]) {
      setInspectedSelection({
        turnId: latestGrounded.id,
        chunkId: latestGrounded.response.citations[0].chunk_id,
      });
    } else {
      setInspectedSelection(null);
    }
  }, [activeSessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  const inspectedTurn = useMemo(() => {
    if (!activeSession || !inspectedSelection) return null;
    return activeSession.turns.find((t) => t.id === inspectedSelection.turnId) ?? null;
  }, [activeSession, inspectedSelection]);

  const inspectedCitation = useMemo(() => {
    if (!inspectedTurn?.response || !inspectedSelection) return null;
    return (
      inspectedTurn.response.citations.find((c) => c.chunk_id === inspectedSelection.chunkId) ??
      inspectedTurn.response.citations[0] ??
      null
    );
  }, [inspectedTurn, inspectedSelection]);

  const handleSubmitQuestion = useCallback(
    async (rawQuestion: string) => {
      const trimmed = rawQuestion.trim();
      if (trimmed.length < 2 || isSending || !activeSession) return;

      const docFilter = selectedDocId || null;
      const docName =
        docFilter ? documents.find((d) => d.doc_id === docFilter)?.document_name ?? null : null;

      const turnId = generateLocalId('turn');
      const now = new Date().toISOString();
      const targetSessionId = activeSession.id;

      const pendingTurn: ChatTurn = {
        id: turnId,
        question: trimmed,
        docId: docFilter,
        docName,
        createdAt: now,
        status: 'loading',
      };

      setQuestionInput('');
      setIsSending(true);

      setSessions((prev) =>
        prev.map((session) => {
          if (session.id !== targetSessionId) return session;
          const isFirstTurn = session.turns.length === 0;
          return {
            ...session,
            title: isFirstTurn ? deriveSessionTitle(trimmed) : session.title,
            updatedAt: now,
            turns: [...session.turns, pendingTurn],
          };
        }),
      );

      try {
        const response = await sendChatQuestion({
          question: trimmed,
          top_k: settings.topK,
          doc_id: docFilter,
          workspace_id: activeWorkspaceId,
        });

        const completedAt = new Date().toISOString();
        setSessions((prev) =>
          prev.map((session) =>
            session.id !== targetSessionId
              ? session
              : {
                  ...session,
                  updatedAt: completedAt,
                  turns: session.turns.map((t) =>
                    t.id === turnId
                      ? { ...t, status: 'success', response, error: undefined }
                      : t,
                  ),
                },
          ),
        );

        if (response.grounded && response.citations.length > 0) {
          setInspectedSelection({
            turnId,
            chunkId: response.citations[0].chunk_id,
          });
        }
      } catch (err) {
        const errorInfo = classifyChatError(err);
        setSessions((prev) =>
          prev.map((session) =>
            session.id !== targetSessionId
              ? session
              : {
                  ...session,
                  updatedAt: new Date().toISOString(),
                  turns: session.turns.map((t) =>
                    t.id === turnId
                      ? { ...t, status: 'error', error: errorInfo, response: undefined }
                      : t,
                  ),
                },
          ),
        );
      } finally {
        setIsSending(false);
        textareaRef.current?.focus();
      }
    },
    [activeSession, activeWorkspaceId, documents, isSending, selectedDocId, settings.topK],
  );

  const handleRetryTurn = useCallback(
    async (turn: ChatTurn) => {
      if (isSending || !activeSession) return;
      const targetSessionId = activeSession.id;

      setIsSending(true);
      setSessions((prev) =>
        prev.map((session) =>
          session.id !== targetSessionId
            ? session
            : {
                ...session,
                updatedAt: new Date().toISOString(),
                turns: session.turns.map((t) =>
                  t.id === turn.id
                    ? { ...t, status: 'loading', error: undefined, response: undefined }
                    : t,
                ),
              },
        ),
      );

      try {
        const response = await sendChatQuestion({
          question: turn.question,
          top_k: settings.topK,
          doc_id: turn.docId,
          workspace_id: activeWorkspaceId,
        });

        setSessions((prev) =>
          prev.map((session) =>
            session.id !== targetSessionId
              ? session
              : {
                  ...session,
                  updatedAt: new Date().toISOString(),
                  turns: session.turns.map((t) =>
                    t.id === turn.id
                      ? { ...t, status: 'success', response, error: undefined }
                      : t,
                  ),
                },
          ),
        );

        if (response.grounded && response.citations.length > 0) {
          setInspectedSelection({
            turnId: turn.id,
            chunkId: response.citations[0].chunk_id,
          });
        }
      } catch (err) {
        const errorInfo = classifyChatError(err);
        setSessions((prev) =>
          prev.map((session) =>
            session.id !== targetSessionId
              ? session
              : {
                  ...session,
                  updatedAt: new Date().toISOString(),
                  turns: session.turns.map((t) =>
                    t.id === turn.id
                      ? { ...t, status: 'error', error: errorInfo, response: undefined }
                      : t,
                  ),
                },
          ),
        );
      } finally {
        setIsSending(false);
      }
    },
    [activeSession, activeWorkspaceId, isSending, settings.topK],
  );

  const handleNewChat = () => {
    if (isSending) return;
    if (activeSession && activeSession.turns.length === 0) {
      textareaRef.current?.focus();
      return;
    }
    const empty = createEmptySession();
    setSessions((prev) => [empty, ...prev.filter((s) => s.turns.length > 0)]);
    setActiveSessionId(empty.id);
    setInspectedSelection(null);
    textareaRef.current?.focus();
  };

  const handleDeleteSession = (sessionId: string) => {
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== sessionId);
      if (remaining.length === 0) {
        const fresh = createEmptySession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (sessionId === activeSessionId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleClearAllHistory = () => {
    const fresh = createEmptySession();
    setSessions([fresh]);
    setActiveSessionId(fresh.id);
    setInspectedSelection(null);
    setHistoryOpen(false);
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSubmitQuestion(questionInput);
    }
  };

  const handleInspectCitation = (turn: ChatTurn, citation: Citation) => {
    setInspectedSelection({ turnId: turn.id, chunkId: citation.chunk_id });
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      setMobileInspectorOpen(true);
    }
  };

  const trimmedLength = questionInput.trim().length;

  return (
    <div className="space-y-4">
      {/* Compact workspace toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            AI Policy Assistant
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Single-turn grounded Q&amp;A via <span className="font-mono">POST /api/chat</span> ·
            History saved locally in browser
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {inspectedCitation ? (
            <Tooltip label="Open Citation Inspector drawer" side="bottom">
              <Button
                variant="secondary"
                size="sm"
                className="xl:hidden"
                icon={<PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => setMobileInspectorOpen(true)}
              >
                Inspector
              </Button>
            </Tooltip>
          ) : null}

          <Tooltip label="View locally saved question sessions" side="bottom">
            <Button
              variant="secondary"
              size="sm"
              icon={<History className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setHistoryOpen(true)}
            >
              <span className="tabular-nums">History ({savedSessionCount})</span>
            </Button>
          </Tooltip>

          <Tooltip label="Start a clean single-turn thread" side="bottom-end">
            <Button
              variant="primary"
              size="sm"
              disabled={isSending}
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleNewChat}
            >
              New Chat
            </Button>
          </Tooltip>
        </div>
      </div>

      {/* Non-blocking backend/API key warnings */}
      {statusError ? (
        <AlertBanner
          tone="error"
          title="FastAPI backend unreachable"
          message={`${statusError} Ensure FastAPI is running on port 8001 (locally: uvicorn app.main:app --reload --port 8001).`}
          action={
            <Button variant="secondary" size="sm" onClick={() => void loadWorkspaceStatus()}>
              Retry
            </Button>
          }
        />
      ) : health && !health.gemini_configured ? (
        <AlertBanner
          tone="warning"
          title="Gemini API key not configured on backend"
          message="Add GEMINI_API_KEY in backend/.env and restart FastAPI before asking policy questions. Out-of-scope guardrail checks still run locally."
        />
      ) : null}

      {/* Main split workspace: Chat column + Right-side Citation Inspector */}
      <div className="flex flex-col xl:flex-row gap-5 xl:h-[calc(100vh-13rem)] min-h-[560px]">
        {/* Chat panel */}
        <section
          aria-label="Policy assistant conversation"
          className="flex flex-1 flex-col rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden min-w-0 min-h-[520px] dark:border-slate-800 dark:bg-slate-900"
        >
          {/* Scrollable thread */}
          <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            {!activeSession || activeSession.turns.length === 0 ? (
              <ChatWelcome
                companyName={activeWorkspace?.name ?? 'TechNova Solutions'}
                isDefaultWorkspace={activeWorkspace?.is_default ?? true}
                documentCount={health?.document_count ?? documents.length}
                vectorCount={health?.vector_count ?? 0}
                disabled={isSending}
                onSelectQuestion={(q) => void handleSubmitQuestion(q)}
              />
            ) : (
              <div className="mx-auto max-w-3xl space-y-6">
                {activeSession.turns.map((turn) => (
                  <ChatTurnCard
                    key={turn.id}
                    turn={turn}
                    selectedTurnId={inspectedSelection?.turnId ?? null}
                    selectedChunkId={inspectedSelection?.chunkId ?? null}
                    isBusy={isSending}
                    onInspectCitation={handleInspectCitation}
                    onRetry={(targetTurn) => void handleRetryTurn(targetTurn)}
                    onSelectQuestion={(followUp) => void handleSubmitQuestion(followUp)}
                  />
                ))}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Multiline composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmitQuestion(questionInput);
            }}
            className="border-t border-slate-200 bg-slate-50/75 px-4 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-950/60"
          >
            <div className="mx-auto max-w-3xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <label
                    htmlFor="policy-scope-select"
                    className="text-slate-500 dark:text-slate-400 whitespace-nowrap"
                  >
                    Scope:
                  </label>
                  <select
                    id="policy-scope-select"
                    value={selectedDocId}
                    disabled={isSending}
                    onChange={(e) => setSelectedDocId(e.target.value)}
                    className="h-8 max-w-[220px] sm:max-w-[260px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:focus:border-indigo-400"
                  >
                    <option value="">All indexed policies ({documents.length})</option>
                    {documents.map((doc) => (
                      <option key={doc.doc_id} value={doc.doc_id}>
                        {doc.document_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
                  <Link
                    to="/settings"
                    className="font-mono hover:text-indigo-600 dark:hover:text-indigo-400 focus-visible:outline-none focus-visible:underline tabular-nums"
                  >
                    Top-K: {settings.topK}
                  </Link>
                  <span className="hidden sm:inline">
                    Single-turn query · Enter to send, Shift+Enter for new line
                  </span>
                </div>
              </div>

              <div className="flex items-end gap-2.5">
                <textarea
                  ref={textareaRef}
                  rows={2}
                  maxLength={1000}
                  value={questionInput}
                  disabled={isSending}
                  onChange={(e) => setQuestionInput(e.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  placeholder={`Ask a question about ${activeWorkspace?.name ?? 'company'} policies...`}
                  aria-label="Ask a company policy question"
                  className="min-h-[52px] max-h-36 flex-1 resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-800 dark:focus:border-indigo-400"
                />

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={isSending}
                  disabled={trimmedLength < 2 || isSending}
                  icon={<SendHorizontal className="h-4 w-4" aria-hidden="true" />}
                  className="h-[52px] px-4"
                >
                  Send
                </Button>
              </div>
            </div>
          </form>
        </section>

        {/* Right-side Citation Inspector Panel (Desktop + Mobile Drawer) */}
        <CitationInspectorPanel
          turn={inspectedTurn}
          citation={inspectedCitation}
          onSelectCitation={(citation) => {
            if (!inspectedTurn) return;
            setInspectedSelection({ turnId: inspectedTurn.id, chunkId: citation.chunk_id });
          }}
          mobileOpen={mobileInspectorOpen}
          onCloseMobile={() => setMobileInspectorOpen(false)}
        />
      </div>

      {/* Local browser history drawer */}
      <LocalHistoryPanel
        open={historyOpen}
        sessions={sessions}
        activeSessionId={activeSession?.id ?? ''}
        onSelectSession={(id) => setActiveSessionId(id)}
        onNewChat={handleNewChat}
        onDeleteSession={handleDeleteSession}
        onClearAll={handleClearAllHistory}
        onClose={() => setHistoryOpen(false)}
      />
    </div>
  );
}
