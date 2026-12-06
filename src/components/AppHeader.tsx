import React from 'react';
import { Menu, Moon, Sun, Trash2, X } from 'lucide-react';
import { NavTab } from '../types';
import { formatJalaliDate, getTodayISO } from '../utils/dateUtils';

interface AppHeaderProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenDataModal: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  hasSampleData: boolean;
  onClearSampleData: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'overview', label: 'نمای کلی' },
  { id: 'tasks', label: 'اهداف و تسک‌ها' },
  { id: 'planner', label: 'تایم‌لاین شناور' },
  { id: 'finance', label: 'مدیریت مالی' },
  { id: 'reports', label: 'گزارش' },
];

export const AppHeader: React.FC<AppHeaderProps> = ({
  activeTab,
  onSelectTab,
  onOpenDataModal,
  theme,
  onToggleTheme,
  hasSampleData,
  onClearSampleData,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const todayFormatted = formatJalaliDate(getTodayISO(), true);

  return (
    <>
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('overview')}
            className="shrink-0 whitespace-nowrap text-lg font-extrabold tracking-tight text-slate-900 transition-colors hover:text-blue-600 dark:text-white dark:hover:text-blue-400"
          >
            نظم‌یار
          </button>

          {/* Zone 2: 5 concise single-line text navigation links */}
          <nav className="hidden items-center gap-6 md:flex" aria-label="ناوبری اصلی">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative shrink-0 whitespace-nowrap py-4 text-sm font-medium transition-colors ${
                    isActive
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-blue-400" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action (plus mobile menu toggle only on small screens) */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenDataModal}
              className="hidden shrink-0 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 md:inline-flex dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              پشتیبان و خروجی
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 md:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              aria-label="باز کردن منو"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile dropdown nav */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`rounded-lg px-3 py-2.5 text-right text-sm font-medium ${
                      isActive
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenDataModal();
                }}
                className="mt-2 rounded-lg bg-slate-900 px-3 py-2.5 text-center text-sm font-medium text-white dark:bg-blue-600"
              >
                پشتیبان و خروجی (JSON / CSV)
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Workspace sub-toolbar below header (date, theme toggle, clear sample data) */}
      <div className="border-b border-slate-200/80 bg-slate-50/80 dark:border-slate-800/80 dark:bg-slate-950/80">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium text-slate-800 dark:text-slate-200">{todayFormatted}</span>
            {hasSampleData && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 dark:text-amber-400">
                  حالت داده‌های نمونه فعال است
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {hasSampleData && (
              <button
                type="button"
                onClick={onClearSampleData}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-50 dark:border-rose-900/60 dark:bg-slate-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                پاک کردن داده‌های نمونه
              </button>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              aria-label="تغییر تم روشن و تاریک"
            >
              {theme === 'light' ? (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span>حالت تاریک</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  <span>حالت روشن</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
