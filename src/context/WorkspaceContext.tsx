import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { fetchWorkspaces } from '../services/api';
import type { WorkspaceSummary } from '../types/api';
import { useAuth } from './AuthContext';

export const DEFAULT_WORKSPACE_ID = 'ws-technova-default';
const SELECTED_WORKSPACE_KEY = 'policylens.selected_workspace_id.v1';

interface WorkspaceContextValue {
  workspaces: WorkspaceSummary[];
  defaultWorkspaceId: string;
  activeWorkspaceId: string;
  activeWorkspace: WorkspaceSummary | null;
  loading: boolean;
  error: string | null;
  manageModalOpen: boolean;
  setActiveWorkspaceId: (workspaceId: string) => void;
  refreshWorkspaces: (preferredWorkspaceId?: string) => Promise<void>;
  openManageModal: () => void;
  closeManageModal: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function readStoredWorkspaceId(): string {
  if (typeof window === 'undefined') return DEFAULT_WORKSPACE_ID;
  try {
    return window.localStorage.getItem(SELECTED_WORKSPACE_KEY) || DEFAULT_WORKSPACE_ID;
  } catch {
    return DEFAULT_WORKSPACE_ID;
  }
}

function writeStoredWorkspaceId(workspaceId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SELECTED_WORKSPACE_KEY, workspaceId);
  } catch {
    // Ignore storage errors silently
  }
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [defaultWorkspaceId, setDefaultWorkspaceId] = useState(DEFAULT_WORKSPACE_ID);
  const [activeWorkspaceId, setActiveWorkspaceIdState] = useState<string>(readStoredWorkspaceId);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [manageModalOpen, setManageModalOpen] = useState(false);

  const setActiveWorkspaceId = useCallback((workspaceId: string) => {
    setActiveWorkspaceIdState(workspaceId);
    writeStoredWorkspaceId(workspaceId);
  }, []);

  const refreshWorkspaces = useCallback(
    async (preferredWorkspaceId?: string) => {
      setError(null);
      try {
        const res = await fetchWorkspaces();
        setWorkspaces(res.workspaces);
        const fallbackId = res.default_workspace_id || DEFAULT_WORKSPACE_ID;
        setDefaultWorkspaceId(fallbackId);

        setActiveWorkspaceIdState((current) => {
          const candidate = preferredWorkspaceId || current;
          const exists = res.workspaces.some((w) => w.workspace_id === candidate);
          const next = exists ? candidate : (res.workspaces[0]?.workspace_id ?? fallbackId);
          writeStoredWorkspaceId(next);
          return next;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load workspaces.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // Refresh workspaces on mount and whenever admin auth changes so private workspaces appear/disappear immediately
  useEffect(() => {
    void refreshWorkspaces();
  }, [refreshWorkspaces, isAuthenticated]);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.workspace_id === activeWorkspaceId) ?? workspaces[0] ?? null,
    [workspaces, activeWorkspaceId],
  );

  const openManageModal = useCallback(() => setManageModalOpen(true), []);
  const closeManageModal = useCallback(() => setManageModalOpen(false), []);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      workspaces,
      defaultWorkspaceId,
      activeWorkspaceId: activeWorkspace?.workspace_id ?? activeWorkspaceId,
      activeWorkspace,
      loading,
      error,
      manageModalOpen,
      setActiveWorkspaceId,
      refreshWorkspaces,
      openManageModal,
      closeManageModal,
    }),
    [
      workspaces,
      defaultWorkspaceId,
      activeWorkspace,
      activeWorkspaceId,
      loading,
      error,
      manageModalOpen,
      setActiveWorkspaceId,
      refreshWorkspaces,
      openManageModal,
      closeManageModal,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
