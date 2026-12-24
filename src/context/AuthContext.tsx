import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchAuthStatus,
  loginAdmin,
  setApiAdminToken,
  setupAdminPasscode,
} from '../services/api';
import type { AuthSource, AuthStatusResponse } from '../types/api';

interface AuthContextValue {
  status: AuthStatusResponse | null;
  loading: boolean;
  isAuthenticated: boolean;
  setupRequired: boolean;
  authSource: AuthSource;
  modalOpen: boolean;
  pendingActionLabel: string | null;
  refreshStatus: () => Promise<AuthStatusResponse | null>;
  openAuthModal: (actionLabel?: string, onAuthenticated?: () => void) => void;
  closeAuthModal: () => void;
  unlockWithPasscode: (passcode: string) => Promise<void>;
  lockSession: () => void;
  handleUnauthorizedError: (actionLabel?: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasToken, setHasToken] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [pendingActionLabel, setPendingActionLabel] = useState<string | null>(null);
  const pendingCallbackRef = useRef<(() => void) | null>(null);

  const refreshStatus = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchAuthStatus();
      setStatus(next);
      if (!next.authenticated) {
        setApiAdminToken(null);
        setHasToken(false);
      }
      return next;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const openAuthModal = useCallback((actionLabel?: string, onAuthenticated?: () => void) => {
    setPendingActionLabel(actionLabel ?? null);
    pendingCallbackRef.current = onAuthenticated ?? null;
    setModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setModalOpen(false);
    setPendingActionLabel(null);
    pendingCallbackRef.current = null;
  }, []);

  const unlockWithPasscode = useCallback(
    async (passcode: string) => {
      const latest = status ?? (await refreshStatus());
      const res = latest?.setup_required
        ? await setupAdminPasscode(passcode)
        : await loginAdmin(passcode);

      setApiAdminToken(res.access_token);
      setHasToken(true);
      setStatus({
        authenticated: true,
        setup_required: false,
        auth_source: res.auth_source,
      });

      const cb = pendingCallbackRef.current;
      pendingCallbackRef.current = null;
      setPendingActionLabel(null);
      setModalOpen(false);
      if (cb) {
        cb();
      }
    },
    [refreshStatus, status],
  );

  const lockSession = useCallback(() => {
    setApiAdminToken(null);
    setHasToken(false);
    setStatus((prev) =>
      prev
        ? {
            ...prev,
            authenticated: false,
          }
        : null,
    );
  }, []);

  const handleUnauthorizedError = useCallback(
    (actionLabel?: string) => {
      setApiAdminToken(null);
      setHasToken(false);
      void refreshStatus();
      setPendingActionLabel(actionLabel ?? null);
      pendingCallbackRef.current = null;
      setModalOpen(true);
    },
    [refreshStatus],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      loading,
      isAuthenticated: Boolean(hasToken && status?.authenticated),
      setupRequired: Boolean(status?.setup_required),
      authSource: status?.auth_source ?? 'unclaimed',
      modalOpen,
      pendingActionLabel,
      refreshStatus,
      openAuthModal,
      closeAuthModal,
      unlockWithPasscode,
      lockSession,
      handleUnauthorizedError,
    }),
    [
      status,
      loading,
      hasToken,
      modalOpen,
      pendingActionLabel,
      refreshStatus,
      openAuthModal,
      closeAuthModal,
      unlockWithPasscode,
      lockSession,
      handleUnauthorizedError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
