import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Menu, Monitor, Moon, Sun, Upload } from 'lucide-react';
import { useTheme, type ThemeMode } from '../../context/ThemeContext';
import { Button } from '../ui/Button';
import { Tooltip } from '../ui/Tooltip';
import { WorkspaceSelector } from '../workspace/WorkspaceSelector';
import { Sidebar } from './Sidebar';

const ROUTE_META: Record<string, { section: string; title: string }> = {
  '/': { section: 'Workspace', title: 'Overview' },
  '/assistant': { section: 'Workspace', title: 'AI Assistant' },
  '/library': { section: 'Knowledge Base', title: 'Policy Library' },
  '/evaluation': { section: 'Quality', title: 'Evaluation' },
  '/settings': { section: 'Configuration', title: 'Settings' },
};

const THEME_LABEL: Record<ThemeMode, string> = {
  light: 'Light theme',
  dark: 'Dark theme',
  system: 'System theme',
};

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, resolvedTheme, cycleTheme } = useTheme();

  const meta = ROUTE_META[location.pathname] ?? { section: 'Workspace', title: 'PolicyLens AI' };

  const ThemeIcon = theme === 'system' ? Monitor : resolvedTheme === 'dark' ? Moon : Sun;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-indigo-600 focus:px-3.5 focus:py-2 focus:text-xs focus:font-medium focus:text-white focus:shadow-lg focus:outline-none"
      >
        Skip to main content
      </a>

      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex flex-1 flex-col min-w-0">
        {/* Top bar following 3-zone SaaS header structure */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 lg:px-8 dark:bg-slate-900/95 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">
                {meta.section}
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {meta.title}
              </h1>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <WorkspaceSelector />

            <Tooltip label={`${THEME_LABEL[theme]} (${resolvedTheme})`} side="bottom-end">
              <button
                type="button"
                onClick={cycleTheme}
                aria-label={`Switch color theme (current: ${THEME_LABEL[theme]})`}
                data-testid="theme-cycle-button"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 transition-colors cursor-pointer"
              >
                <ThemeIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            </Tooltip>

            {location.pathname !== '/library' ? (
              <Button
                variant="primary"
                size="sm"
                icon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => navigate('/library')}
              >
                <span className="hidden sm:inline">Manage Policies</span>
                <span className="sm:hidden">Policies</span>
              </Button>
            ) : null}
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-6 sm:px-6 lg:px-8 focus:outline-none">
          <div className={`mx-auto ${location.pathname === '/assistant' ? 'max-w-7xl' : 'max-w-6xl'}`}>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
