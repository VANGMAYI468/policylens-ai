import { useId, type ReactNode } from 'react';

interface TooltipProps {
  label: string;
  children: ReactNode;
  side?: 'top' | 'top-end' | 'bottom' | 'bottom-end' | 'right' | 'left';
}

export function Tooltip({ label, children, side = 'top' }: TooltipProps) {
  const id = useId();

  const positionClasses =
    side === 'bottom'
      ? 'top-full left-1/2 -translate-x-1/2 mt-1.5'
      : side === 'bottom-end'
        ? 'top-full right-0 mt-1.5'
        : side === 'top-end'
          ? 'bottom-full right-0 mb-1.5'
          : side === 'right'
            ? 'left-full top-1/2 -translate-y-1/2 ml-2'
            : side === 'left'
              ? 'right-full top-1/2 -translate-y-1/2 mr-2'
              : 'bottom-full left-1/2 -translate-x-1/2 mb-1.5';

  return (
    <span className="group/tip relative inline-flex">
      <span aria-describedby={id} className="inline-flex">
        {children}
      </span>
      <span
        id={id}
        role="tooltip"
        className={`pointer-events-none invisible absolute z-50 hidden whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white shadow-md opacity-0 transition-opacity duration-150 group-hover/tip:visible group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100 sm:block dark:bg-slate-800 dark:text-slate-100 dark:border dark:border-slate-700 ${positionClasses}`}
      >
        {label}
      </span>
    </span>
  );
}
