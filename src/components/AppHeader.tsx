import React from 'react';
import {
  BarChart3,
  CalendarDays,
  CheckSquare,
  Layers,
  LayoutDashboard,
  LucideIcon,
  Menu,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { DeviceProfile } from '../hooks/useDeviceProfile';
import { NavTab } from '../types';
import { formatJalaliDate, getTodayISO } from '../utils/dateUtils';

interface AppHeaderProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  hasSampleData: boolean;
  onClearSampleData: () => void;
  deviceProfile: DeviceProfile;
}

const TOP_NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'overview', label: 'نمای کلی' },
  { id: 'schedule', label: 'برنامه' },
  { id: 'monitor', label: 'پایش برنامه' },
  { id: 'finance', label: 'مدیریت مالی' },
  { id: 'reports', label: 'گزارش' },
];

export const ALL_NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  group: string;
  icon: LucideIcon;
}> = [
  { id: 'overview', label: 'داشبورد مرکزی', group: 'اصلی', icon: LayoutDashboard },
  { id: 'tasks', label: 'اهداف و تسک‌ها', group: 'اصلی', icon: CheckSquare },
  { id: 'schedule', label: 'برنامه (هفتگی)', group: 'زمان و اجرا', icon: CalendarDays },
  { id: 'monitor', label: 'پایش برنامه (کارت‌ها)', group: 'زمان و اجرا', icon: Layers },
  { id: 'assistant', label: 'دستیار هوشمند آفلاین', group: 'تحلیل', icon: Sparkles },
  { id: 'finance', label: 'مدیریت مالی', group: 'مالی و گزارش', icon: Wallet },
  { id: 'reports', label: 'گزارش', group: 'مالی و گزارش', icon: BarChart3 },
  { id: 'settings', label: 'تنظیمات عمومی', group: 'سیستم', icon: Settings },
];

export const AppHeader: React.FC<AppHeaderProps> = ({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  hasSampleData,
  onClearSampleData,
  deviceProfile,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const todayFormatted = formatJalaliDate(getTodayISO(), true);

  return (
    <>
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('overview')}
            className="shrink-0 whitespace-nowrap text-lg font-extrabold tracking-tight text-slate-900 transition-colors hover:text-[var(--app-accent)] dark:text-white"
          >
            نظم‌یار
          </button>

          {/* Zone 2: 5 concise single-line text navigation links */}
          <nav className="hidden items-center gap-6 md:flex" aria-label="ناوبری سریع">
            {TOP_NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative shrink-0 whitespace-nowrap py-4 text-sm font-medium transition-colors ${
                    isActive
                      ? 'font-bold text-[var(--app-accent)]'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[var(--app-accent)]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action (+ mobile menu toggle on small screens) */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectTab('settings')}
              className={`hidden shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-medium transition-all md:inline-flex ${
                activeTab === 'settings'
                  ? 'border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_10%,transparent)] font-bold text-slate-900 dark:text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-md transition-colors ${
                  activeTab === 'settings'
                    ? 'text-white'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
                style={
                  activeTab === 'settings'
                    ? { backgroundColor: 'var(--app-active-icon-color)' }
                    : undefined
                }
              >
                <Settings className="h-3.5 w-3.5" />
              </span>
              تنظیمات عمومی
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 md:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              aria-label="باز کردن منو"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile dropdown drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="grid grid-cols-1 gap-1.5">
              {ALL_NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-right text-sm transition-colors ${
                      isActive
                        ? 'border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_10%,transparent)] font-bold text-slate-900 dark:text-white'
                        : 'border-transparent font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                        isActive
                          ? 'text-white'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                      style={
                        isActive
                          ? { backgroundColor: 'var(--app-active-icon-color)' }
                          : undefined
                      }
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Workspace Sub-Toolbar (Date, Detected Device Mode, Clear Sample Data, Theme Toggle) */}
      <div className="border-b border-slate-200/80 bg-slate-50/90 dark:border-slate-800/80 dark:bg-slate-950/80">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-800 dark:text-slate-200">{todayFormatted}</span>
            <span aria-hidden="true">·</span>
            <span>نمای {deviceProfile.effectiveLayout === 'compact' ? 'موبایل / متمرکز' : 'دسکتاپ گسترده'}</span>
            {hasSampleData && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 dark:text-amber-400">داده‌های نمونه فعال</span>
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

      {/* Mobile Compact Horizontal Quick Switcher for touch convenience */}
      <div className="border-b border-slate-200 bg-white px-3 py-2 md:hidden dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {ALL_NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)] font-bold text-slate-900 dark:text-white'
                    : 'border-transparent bg-slate-50 text-slate-600 dark:bg-slate-800/50 dark:text-slate-300'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${
                    active ? 'text-white' : 'text-slate-500 dark:text-slate-400'
                  }`}
                  style={
                    active
                      ? { backgroundColor: 'var(--app-active-icon-color)' }
                      : undefined
                  }
                >
                  <Icon className="h-3 w-3" />
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
};
