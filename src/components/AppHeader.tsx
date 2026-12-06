import React from 'react';
import {
  BarChart3,
  CalendarDays,
  CheckSquare,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  LucideIcon,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Wallet,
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

export const ALL_NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  group: string;
  icon: LucideIcon;
}> = [
  { id: 'overview', label: 'داشبورد مرکزی', group: 'اصلی', icon: LayoutDashboard },
  { id: 'tasks', label: 'اهداف و تسک‌ها', group: 'اصلی', icon: CheckSquare },
  { id: 'schedule', label: 'برنامه', group: 'زمان و اجرا', icon: CalendarDays },
  { id: 'monitor', label: 'پایش برنامه', group: 'زمان و اجرا', icon: Layers },
  { id: 'assistant', label: 'دستیار هوشمند', group: 'تحلیل', icon: Sparkles },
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
  const todayFormatted = formatJalaliDate(getTodayISO(), false);
  const isWide = deviceProfile.effectiveLayout === 'wide';

  return (
    <aside
      aria-label="منوی اصلی نظم‌یار"
      className={`shrink-0 border-b border-[#E2E8F0] bg-white p-4 flex flex-col justify-between gap-4 dark:border-[#334155] dark:bg-[#1E293B] ${
        isWide
          ? 'w-full lg:w-[256px] lg:border-b-0 lg:border-l lg:sticky lg:top-0 lg:h-screen'
          : 'w-full'
      }`}
    >
      <div className="flex flex-col gap-6">
        {/* Brand Header + Theme Toggle */}
        <div className="flex items-center justify-between gap-2 px-1.5">
          <button
            type="button"
            onClick={() => onSelectTab('overview')}
            className="flex items-center gap-2.5 text-right text-[#0F172A] transition-opacity hover:opacity-90 dark:text-[#F1F5F9]"
          >
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: 'var(--app-active-icon-color)' }}
            >
              <LayoutGrid className="h-5 w-5" />
            </span>
            <span className="flex flex-col">
              <span className="font-headline text-base font-bold leading-tight">نظم‌یار</span>
              <span className="text-xs text-[#475569] tabular-nums dark:text-[#94A3B8]">
                {todayFormatted}
              </span>
            </span>
          </button>

          <div className="flex items-center gap-2">
            {hasSampleData && (
              <button
                type="button"
                onClick={onClearSampleData}
                className={`rounded-full bg-[#FFEDD5] px-2.5 py-1 text-[11px] font-semibold text-[#7C2D12] transition-opacity hover:opacity-90 ${
                  isWide ? 'lg:hidden' : ''
                }`}
              >
                پاک کردن نمونه
              </button>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="تغییر حالت تاریک و روشن"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F1F5F9] text-[#475569] transition-colors duration-150 hover:text-[#0F172A] dark:bg-[#1A2436] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
            >
              {theme === 'light' ? (
                <Moon className="h-[18px] w-[18px]" />
              ) : (
                <Sun className="h-[18px] w-[18px]" />
              )}
            </button>
          </div>
        </div>

        {/* Clean Navigation List */}
        <nav
          aria-label="بخش‌های سامانه"
          className={`flex gap-1 overflow-x-auto pb-1 ${
            isWide ? 'flex-row lg:flex-col lg:overflow-visible lg:pb-0' : 'flex-row'
          }`}
        >
          {ALL_NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition-colors duration-150 ${
                  isActive
                    ? 'text-white shadow-xs'
                    : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:bg-[#1A2436] dark:hover:text-[#F1F5F9]'
                }`}
                style={
                  isActive
                    ? { backgroundColor: 'var(--app-active-icon-color)' }
                    : undefined
                }
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Compact Sample Data Status */}
      {isWide && (
        <div className="hidden border-t border-[#E2E8F0] pt-4 lg:flex lg:flex-col lg:gap-2 dark:border-[#334155]">
          {hasSampleData ? (
            <div className="flex items-center justify-between px-1">
              <span className="rounded bg-[#FFEDD5] px-2 py-1 text-xs font-medium text-[#7C2D12]">
                داده‌های نمونه فعال
              </span>
              <button
                type="button"
                onClick={onClearSampleData}
                className="text-[11px] font-semibold text-[#B91C1C] hover:underline dark:text-[#FCA5A5]"
              >
                پاک کردن
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between px-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              <span>ذخیره‌سازی محلی فعال</span>
              <span className="tabular-nums">آفلاین</span>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
