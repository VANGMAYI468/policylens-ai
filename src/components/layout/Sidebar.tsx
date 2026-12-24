import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  MessageSquareText,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Tooltip } from '../ui/Tooltip';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  note?: string;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/assistant', label: 'AI Assistant', icon: MessageSquareText },
  { to: '/library', label: 'Policy Library', icon: BookOpen },
  { to: '/evaluation', label: 'Evaluation', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const renderNavLinks = (isCollapsed: boolean) => (
    <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Primary navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const link = (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onCloseMobile}
            aria-label={isCollapsed ? item.label : undefined}
            className={({ isActive }) =>
              `group flex items-center ${
                isCollapsed ? 'justify-center px-2.5' : 'gap-3 px-3'
              } rounded-lg py-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 whitespace-nowrap ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300'
                  }`}
                  aria-hidden="true"
                />
                {!isCollapsed ? (
                  <span className="flex flex-1 items-center justify-between gap-2 min-w-0">
                    <span className="truncate">{item.label}</span>
                    {item.note ? (
                      <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500 shrink-0">
                        {item.note}
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </>
            )}
          </NavLink>
        );

        if (isCollapsed) {
          return (
            <div key={item.to} className="flex justify-center">
              <Tooltip label={item.label} side="right">
                {link}
              </Tooltip>
            </div>
          );
        }

        return link;
      })}
    </nav>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 bg-white border-r border-slate-200 dark:bg-slate-900 dark:border-slate-800 transition-[width] duration-150 ${
          collapsed ? 'lg:w-[72px]' : 'lg:w-64'
        }`}
      >
        <div
          className={`flex h-16 items-center border-b border-slate-200 dark:border-slate-800 ${
            collapsed ? 'justify-between px-2.5' : 'justify-between px-4'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white dark:bg-indigo-500">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            {!collapsed ? (
              <span className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                PolicyLens AI
              </span>
            ) : null}
          </div>
          <Tooltip label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} side="right">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 cursor-pointer"
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </Tooltip>
        </div>

        {renderNavLinks(collapsed)}

        {!collapsed ? (
          <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
            <p className="font-medium text-slate-700 dark:text-slate-200">TechNova Solutions</p>
            <p className="mt-0.5">Company Policy RAG Workspace</p>
          </div>
        ) : null}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-slate-900/40 dark:bg-slate-950/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-64 max-w-[80vw] flex-col bg-white border-r border-slate-200 shadow-xl dark:bg-slate-900 dark:border-slate-800">
            <div className="flex h-16 items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white dark:bg-indigo-500">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </div>
                <span className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  PolicyLens AI
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {renderNavLinks(false)}
            <div className="mt-auto border-t border-slate-100 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
              <p className="font-medium text-slate-700 dark:text-slate-200">TechNova Solutions</p>
              <p className="mt-0.5">Company Policy RAG Workspace</p>
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}
