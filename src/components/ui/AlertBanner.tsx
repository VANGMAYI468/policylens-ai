import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

type AlertTone = 'info' | 'success' | 'warning' | 'error';

interface AlertBannerProps {
  tone: AlertTone;
  title: string;
  message: string;
  action?: ReactNode;
  onDismiss?: () => void;
}

const TONE_STYLES: Record<
  AlertTone,
  { container: string; icon: typeof Info; iconColor: string; titleColor: string }
> = {
  info: {
    container:
      'bg-indigo-50/75 border-indigo-200 text-slate-700 dark:bg-indigo-950/40 dark:border-indigo-900/70 dark:text-slate-300',
    icon: Info,
    iconColor: 'text-indigo-600 dark:text-indigo-400',
    titleColor: 'text-slate-900 dark:text-slate-100',
  },
  success: {
    container:
      'bg-emerald-50/85 border-emerald-200 text-emerald-900 dark:bg-emerald-950/35 dark:border-emerald-900/70 dark:text-emerald-200',
    icon: CheckCircle2,
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    titleColor: 'text-emerald-950 dark:text-emerald-100',
  },
  warning: {
    container:
      'bg-amber-50/85 border-amber-200 text-amber-950 dark:bg-amber-950/35 dark:border-amber-900/70 dark:text-amber-200',
    icon: AlertTriangle,
    iconColor: 'text-amber-600 dark:text-amber-400',
    titleColor: 'text-amber-950 dark:text-amber-100',
  },
  error: {
    container:
      'bg-red-50/85 border-red-200 text-red-900 dark:bg-red-950/35 dark:border-red-900/70 dark:text-red-200',
    icon: AlertCircle,
    iconColor: 'text-red-600 dark:text-red-400',
    titleColor: 'text-red-950 dark:text-red-100',
  },
};

export function AlertBanner({ tone, title, message, action, onDismiss }: AlertBannerProps) {
  const style = TONE_STYLES[tone];
  const Icon = style.icon;

  return (
    <div
      role="alert"
      className={`flex flex-wrap items-start justify-between gap-4 rounded-xl border px-4 py-3.5 text-sm ${style.container}`}
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <Icon className={`h-5 w-5 shrink-0 mt-0.5 ${style.iconColor}`} aria-hidden="true" />
        <div className="min-w-0">
          <p className={`font-medium ${style.titleColor}`}>{title}</p>
          <p className="mt-0.5 text-sm leading-relaxed opacity-90">{message}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {action}
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss message"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
