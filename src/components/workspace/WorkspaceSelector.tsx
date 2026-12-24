import { useEffect, useRef, useState } from 'react';
import { Building2, Check, ChevronDown, Lock, Settings2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';

export function WorkspaceSelector() {
  const {
    workspaces,
    activeWorkspace,
    activeWorkspaceId,
    loading,
    setActiveWorkspaceId,
    openManageModal,
  } = useWorkspace();
  const { isAuthenticated, openAuthModal } = useAuth();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleManageClick = () => {
    setOpen(false);
    if (!isAuthenticated) {
      openAuthModal('Manage company workspaces', () => {
        openManageModal();
      });
      return;
    }
    openManageModal();
  };

  const displayName = activeWorkspace?.name ?? (loading ? 'Loading...' : 'TechNova Solutions');

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Select company workspace"
        data-testid="workspace-selector-button"
        className="inline-flex h-8 max-w-[210px] sm:max-w-[240px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 shadow-xs transition-colors hover:bg-slate-50 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 cursor-pointer"
      >
        <Building2
          className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400"
          aria-hidden="true"
        />
        <span className="truncate">{displayName}</span>
        {activeWorkspace?.visibility === 'private' ? (
          <Lock
            className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400"
            aria-label="Private workspace"
          />
        ) : null}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label="Company workspaces"
          className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg z-50 dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Company Workspaces ({workspaces.length})
          </div>

          <div className="max-h-64 overflow-y-auto space-y-0.5">
            {workspaces.map((ws) => {
              const selected = ws.workspace_id === activeWorkspaceId;
              return (
                <button
                  key={ws.workspace_id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  data-testid={`workspace-option-${ws.workspace_id}`}
                  onClick={() => {
                    setActiveWorkspaceId(ws.workspace_id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-indigo-50/90 text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-100'
                      : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-medium">{ws.name}</span>
                      {ws.visibility === 'private' ? (
                        <Lock
                          className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400"
                          aria-label="Private"
                        />
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {ws.document_count} doc{ws.document_count === 1 ? '' : 's'} · {ws.vector_count}{' '}
                      vectors{ws.is_default ? ' · Default' : ''}
                    </p>
                  </div>
                  {selected ? (
                    <Check
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="mt-1.5 border-t border-slate-100 pt-1.5 dark:border-slate-800">
            <button
              type="button"
              onClick={handleManageClick}
              data-testid="workspace-manage-trigger"
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>Manage Workspaces...</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
