import { useEffect, useRef, useState, type FormEvent } from 'react';
import { KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ApiClientError } from '../../services/api';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '../ui/Button';

export function AdminUnlockModal() {
  const {
    modalOpen,
    setupRequired,
    authSource,
    pendingActionLabel,
    closeAuthModal,
    unlockWithPasscode,
  } = useAuth();

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!modalOpen) {
      setPasscode('');
      setConfirmPasscode('');
      setError(null);
      return;
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 40);
    return () => clearTimeout(timer);
  }, [modalOpen]);

  useEffect(() => {
    if (!modalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        closeAuthModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalOpen, submitting, closeAuthModal]);

  if (!modalOpen) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmed = passcode.trim();
    if (trimmed.length < 6) {
      setError('Admin passcode must be at least 6 characters.');
      return;
    }

    if (setupRequired && trimmed !== confirmPasscode.trim()) {
      setError('Passcode confirmation does not match.');
      return;
    }

    setSubmitting(true);
    try {
      await unlockWithPasscode(trimmed);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to verify admin passcode.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-unlock-modal-title"
      onClick={() => {
        if (!submitting) closeAuthModal();
      }}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              {setupRequired ? (
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Lock className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2
                id="admin-unlock-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {setupRequired ? 'Configure Admin Passcode' : 'Unlock Admin Session'}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {pendingActionLabel
                  ? `Admin authorization required for: ${pendingActionLabel}.`
                  : setupRequired
                    ? 'No ADMIN_PASSCODE is set on the server. Claim a first-run passcode to protect document and evaluation mutations.'
                    : authSource === 'env'
                      ? 'Verified server-side against ADMIN_PASSCODE. Token stays strictly in browser memory.'
                      : 'Verified server-side against the configured admin passcode. Token stays strictly in browser memory.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeAuthModal}
            disabled={submitting}
            aria-label="Close admin unlock dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          {error ? <AlertBanner tone="error" title="Authentication error" message={error} /> : null}

          <div className="space-y-1.5">
            <label
              htmlFor="admin-passcode-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {setupRequired ? 'New Admin Passcode (min 6 characters)' : 'Admin Passcode'}
            </label>
            <input
              ref={inputRef}
              id="admin-passcode-input"
              type="password"
              autoComplete={setupRequired ? 'new-password' : 'current-password'}
              value={passcode}
              disabled={submitting}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter admin passcode..."
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          {setupRequired ? (
            <div className="space-y-1.5">
              <label
                htmlFor="admin-passcode-confirm"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Confirm Passcode
              </label>
              <input
                id="admin-passcode-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPasscode}
                disabled={submitting}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="Re-enter admin passcode..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>
          ) : null}

          <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400 flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>
              Passcode validation runs on FastAPI; session tokens are cleared when this tab reloads.
            </span>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <Button
              type="button"
              variant="secondary"
              disabled={submitting}
              onClick={closeAuthModal}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={passcode.trim().length < 6}
            >
              {setupRequired ? 'Set Passcode & Unlock' : 'Unlock Admin'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
