export function SkeletonLine({ className = 'h-4 w-full' }: { className?: string }) {
  return (
    <div
      className={`rounded bg-slate-200/75 dark:bg-slate-800 animate-pulse ${className}`}
      aria-hidden="true"
    />
  );
}

export function TableSkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center justify-between gap-4 px-6 py-4">
          <div className="flex-1 space-y-2">
            <SkeletonLine className="h-4 w-64 max-w-full" />
            <SkeletonLine className="h-3 w-40" />
          </div>
          <SkeletonLine className="h-8 w-24" />
        </div>
      ))}
    </div>
  );
}
