import { useCallback, useEffect, useState } from 'react';
import {
  Lock,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useTheme, type ThemeMode } from '../context/ThemeContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { fetchHealth } from '../services/api';
import type { HealthResponse } from '../types/api';
import { clearLocalChatSessions, loadLocalChatSessions } from '../utils/chatStorage';
import { AlertBanner } from '../components/ui/AlertBanner';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { SkeletonLine } from '../components/ui/Skeleton';
import { Tooltip } from '../components/ui/Tooltip';

const THEME_OPTIONS: {
  value: ThemeMode;
  label: string;
  description: string;
  icon: typeof Sun;
}[] = [
  { value: 'light', label: 'Light', description: 'Crisp slate daylight palette', icon: Sun },
  { value: 'dark', label: 'Dark', description: 'Low-glare slate night surface', icon: Moon },
  {
    value: 'system',
    label: 'System',
    description: 'Matches OS appearance automatically',
    icon: Monitor,
  },
];

const TOP_K_OPTIONS = [3, 5, 8, 10] as const;

interface ToggleSwitchProps {
  id: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description: string;
}

function ToggleSwitch({ id, checked, onChange, label, description }: ToggleSwitchProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <label
          htmlFor={id}
          className="text-sm font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
        >
          {label}
        </label>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {description}
        </p>
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 dark:focus-visible:ring-indigo-400 dark:focus-visible:ring-offset-slate-900 cursor-pointer ${
          checked
            ? 'border-indigo-600 bg-indigo-600 dark:border-indigo-500 dark:bg-indigo-500'
            : 'border-slate-300 bg-slate-200 dark:border-slate-700 dark:bg-slate-800'
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-5.5' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsPage() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { settings, updateSettings, resetSettings } = useSettings();
  const {
    isAuthenticated,
    setupRequired,
    authSource,
    openAuthModal,
    lockSession,
  } = useAuth();

  const { activeWorkspaceId, activeWorkspace, workspaces } = useWorkspace();

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [savedSessionCount, setSavedSessionCount] = useState<number>(
    () => loadLocalChatSessions(activeWorkspaceId).filter((s) => s.turns.length > 0).length,
  );
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setSavedSessionCount(
      loadLocalChatSessions(activeWorkspaceId).filter((s) => s.turns.length > 0).length,
    );
  }, [activeWorkspaceId]);

  const loadHealth = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const data = await fetchHealth(activeWorkspaceId);
      setHealth(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch backend runtime status.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeWorkspaceId]);

  useEffect(() => {
    void loadHealth(false);
  }, [loadHealth]);

  const handleResetPreferences = () => {
    resetSettings();
    setTheme('system');
    setFeedback('Workspace theme and assistant preferences reset to defaults.');
  };

  const handleClearHistory = () => {
    clearLocalChatSessions(activeWorkspaceId);
    setSavedSessionCount(0);
    setConfirmClearHistory(false);
    setFeedback(`Cleared locally saved chat sessions for ${activeWorkspace?.name ?? activeWorkspaceId}.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Workspace Settings
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Customize theme, RAG retrieval Top-K, citation display, and local browser history.
          </p>
        </div>

        <Tooltip label="Restore default theme and retrieval preferences" side="bottom-end">
          <Button
            variant="secondary"
            size="sm"
            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleResetPreferences}
          >
            Reset Defaults
          </Button>
        </Tooltip>
      </div>

      {feedback ? (
        <AlertBanner
          tone="success"
          title="Settings updated"
          message={feedback}
          onDismiss={() => setFeedback(null)}
        />
      ) : null}

      {error ? (
        <AlertBanner
          tone="error"
          title="Could not read backend configuration"
          message={error}
          action={
            <Button variant="secondary" size="sm" onClick={() => void loadHealth(true)}>
              Retry
            </Button>
          }
        />
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Theme & Appearance */}
        <Card className="overflow-hidden">
          <CardHeader
            title="Appearance"
            description={`Active theme resolves to "${resolvedTheme}" and persists across reloads.`}
          />
          <div className="p-6 space-y-4">
            <div
              role="radiogroup"
              aria-label="Color theme preference"
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
            >
              {THEME_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = theme === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`theme-option-${opt.value}`}
                    onClick={() => setTheme(opt.value)}
                    className={`flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 cursor-pointer ${
                      active
                        ? 'border-indigo-500 bg-indigo-50/70 text-indigo-950 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <Icon
                        className={`h-4 w-4 ${
                          active
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                        aria-hidden="true"
                      />
                      {active ? (
                        <span className="h-2 w-2 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                      ) : null}
                    </div>
                    <div>
                      <p className="text-sm font-medium">{opt.label}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </Card>

        {/* AI Assistant & RAG Retrieval Preferences */}
        <Card className="overflow-hidden">
          <CardHeader
            title="AI Assistant Preferences"
            description="Applied live to POST /api/chat requests and citation inspection cards."
          />
          <div className="p-6 divide-y divide-slate-100 dark:divide-slate-800">
            <div className="pb-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal
                    className="h-4 w-4 text-indigo-600 dark:text-indigo-400"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Retrieved Chunks (Top-K)
                  </span>
                </div>
                <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {settings.topK} chunks
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Number of top matching ChromaDB passages sent to Gemini for each question.
              </p>

              <div
                role="group"
                aria-label="Top-K chunks per query"
                className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-800/70"
              >
                {TOP_K_OPTIONS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    data-testid={`topk-option-${k}`}
                    onClick={() => updateSettings({ topK: k })}
                    className={`rounded-md px-3 py-1.5 transition-colors tabular-nums cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 ${
                      settings.topK === k
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>

            <ToggleSwitch
              id="toggle-auto-expand"
              checked={settings.autoExpandCitations}
              onChange={(val) => updateSettings({ autoExpandCitations: val })}
              label="Auto-expand citation excerpts"
              description="Automatically open supporting passage cards underneath AI answers."
            />

            <ToggleSwitch
              id="toggle-similarity"
              checked={settings.showSimilarityScores}
              onChange={(val) => updateSettings({ showSimilarityScores: val })}
              label="Show cosine similarity scores"
              description="Display percentage and raw cosine match scores in citations and the inspector."
            />
          </div>
        </Card>

        {/* Backend Runtime (Read-Only from FastAPI) */}
        <Card className="overflow-hidden">
          <CardHeader
            title="Backend RAG & Vector Runtime"
            description="Read live from FastAPI app/config.py"
            action={
              <Tooltip label="Refresh backend health & model info" side="left">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={refreshing}
                  icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => void loadHealth(true)}
                >
                  Refresh
                </Button>
              </Tooltip>
            }
          />

          <div className="p-6">
            {loading ? (
              <div className="space-y-3">
                <SkeletonLine className="h-5 w-full" />
                <SkeletonLine className="h-5 w-4/5" />
                <SkeletonLine className="h-5 w-3/4" />
              </div>
            ) : (
              <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                    Active Workspace
                  </dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {activeWorkspace?.name ?? '—'} ({workspaces.length} visible)
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                    Application
                  </dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {health?.app_name ?? '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                    Backend Version
                  </dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200">
                    {health ? `v${health.version}` : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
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
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                    Gemini Model
                  </dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200 truncate">
                    {health?.gemini_model ?? '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                    Default Retrieval Top-K
                  </dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                    {health ? `Top-${health.default_top_k}` : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                    Cosine Relevance Threshold
                  </dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                    {health ? health.relevance_threshold.toFixed(2) : '—'}
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </Card>

        {/* Security Policy & Local Storage Management */}
        <Card className="p-6 flex flex-col justify-between space-y-6">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Security &amp; Local Storage
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Server-side secret isolation &amp; browser data control
                </p>
              </div>
            </div>

            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              The Gemini API key stays strictly server-side in{' '}
              <span className="font-mono">backend/.env</span> and is never entered or stored in the
              browser.
            </p>

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2.5 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">Server Gemini Key Status</span>
                <span
                  className={`font-medium ${
                    health?.gemini_configured
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : error
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {health
                    ? health.gemini_configured
                      ? 'Configured in backend/.env'
                      : 'Not detected in backend/.env'
                    : error
                      ? 'Unavailable (backend offline)'
                      : 'Checking...'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Admin Protection</span>
                <span
                  className={`font-medium ${
                    isAuthenticated
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : setupRequired
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {isAuthenticated
                    ? `Unlocked (${authSource === 'env' ? 'env passcode' : 'local passcode'})`
                    : setupRequired
                      ? 'Setup required'
                      : `Locked (${authSource === 'env' ? 'env passcode' : 'local passcode'})`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">
                  Saved Local Chat Sessions
                </span>
                <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                  {savedSessionCount}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Single-turn Q&amp;A threads saved in <span className="font-mono">localStorage</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {isAuthenticated ? (
                <Button variant="secondary" size="sm" onClick={lockSession}>
                  Lock Admin Session
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => openAuthModal('Manage protected documents and evaluations')}
                >
                  {setupRequired ? 'Set Admin Passcode' : 'Unlock Admin'}
                </Button>
              )}
              <Button
                variant="danger"
                size="sm"
                disabled={savedSessionCount === 0}
                icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => setConfirmClearHistory(true)}
              >
                Clear Chat History
              </Button>
            </div>
          </div>
        </Card>
      </div>

      <ConfirmModal
        open={confirmClearHistory}
        title="Clear local chat history?"
        description={`This removes all ${savedSessionCount} saved chat session(s) stored in this browser's localStorage. Policy PDFs and ChromaDB vectors on the backend are unaffected.`}
        confirmLabel="Clear History"
        onCancel={() => setConfirmClearHistory(false)}
        onConfirm={handleClearHistory}
      />
    </div>
  );
}
