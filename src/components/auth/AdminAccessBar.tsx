import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../ui/Button';

interface AdminAccessBarProps {
  scopeDescription: string;
}

export function AdminAccessBar({ scopeDescription }: AdminAccessBarProps) {
  const { loading, isAuthenticated, setupRequired, authSource, openAuthModal, lockSession } =
    useAuth();

  if (loading) {
    return null;
  }

  if (isAuthenticated) {
    return (
      <div
        data-testid="admin-access-bar"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/75 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-100"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldCheck
            className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <p className="min-w-0 leading-relaxed">
            <span className="font-semibold">Admin Session Unlocked</span>
            <span className="mx-2 opacity-50" aria-hidden="true">
              ·
            </span>
            <span className="opacity-90">
              In-memory Bearer token active ({authSource === 'env' ? 'server env passcode' : 'local passcode'}).
            </span>
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={lockSession}>
          Lock Admin
        </Button>
      </div>
    );
  }

  return (
    <div
      data-testid="admin-access-bar"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700 shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {setupRequired ? (
          <KeyRound
            className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
        ) : (
          <Lock
            className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400"
            aria-hidden="true"
          />
        )}
        <p className="min-w-0 leading-relaxed">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {setupRequired ? 'Admin Setup Required' : 'Admin Actions Protected'}
          </span>
          <span className="mx-2 text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span>{scopeDescription}</span>
        </p>
      </div>

      <Button
        variant="primary"
        size="sm"
        onClick={() => openAuthModal(scopeDescription)}
      >
        {setupRequired ? 'Set Admin Passcode' : 'Unlock Admin'}
      </Button>
    </div>
  );
}
