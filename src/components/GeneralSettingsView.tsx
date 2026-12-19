import React, { useRef, useState } from 'react';
import { getElementOrigin, useOptionalSymbioteTheme } from '../features/symbiote-theme';
import {
  BarChart3,
  CalendarDays,
  Download,
  FileSpreadsheet,
  Laptop,
  LayoutDashboard,
  Palette,
  RotateCcw,
  Sliders,
  Smartphone,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { DeviceProfile } from '../hooks/useDeviceProfile';
import {
  AccentChoice,
  AppDatabase,
  AppSettings,
  DEFAULT_APP_SETTINGS,
  DensityChoice,
  FontChoice,
  LayoutModeChoice,
  TextSizeChoice,
} from '../types';
import {
  exportBlocksCSV,
  exportDatabaseJSON,
  exportFinanceCSV,
  exportTasksCSV,
  parseImportedDatabase,
} from '../utils/exportUtils';

interface GeneralSettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  deviceProfile: DeviceProfile;
  db: AppDatabase;
  isOnline?: boolean;
  onImportDatabase: (nextDb: AppDatabase) => void;
  onClearAllData: () => void;
  onRestoreSampleData: () => void;
}

const FONT_OPTIONS: Array<{ id: FontChoice; label: string; sample: string }> = [
  { id: 'vazirmatn', label: 'وزیرمتن (Vazirmatn)', sample: 'خوانایی بالا و مدرن برای وب فارسی' },
  { id: 'ibm_plex', label: 'IBM Plex Arabic', sample: 'ظرافت تایپوگرافی اداری و مهندسی' },
  { id: 'noto_naskh', label: 'نوتو نسخ (Noto Naskh)', sample: 'فرم کلاسیک و کتابی برای مطالعه طولانی' },
  { id: 'system', label: 'فونت پیش‌فرض سیستم', sample: 'تطبیق سریع با فونت دستگاه کاربر' },
];

const ACCENT_OPTIONS: Array<{ id: AccentChoice; label: string; hex: string }> = [
  { id: 'violet', label: 'بنفش مدرن', hex: '#6d28d9' },
  { id: 'blue', label: 'آبی کلاسیک', hex: '#2563eb' },
  { id: 'emerald', label: 'سبز زمردی', hex: '#059669' },
  { id: 'indigo', label: 'نیلی عمیق', hex: '#4f46e5' },
  { id: 'amber', label: 'کهربایی گرم', hex: '#d97706' },
];

const ACTIVE_ICON_COLOR_PRESETS: Array<{ hex: string; label: string }> = [
  { hex: '#6d28d9', label: 'بنفش مدرن' },
  { hex: '#2563eb', label: 'آبی روشن' },
  { hex: '#059669', label: 'سبز زمردی' },
  { hex: '#db2777', label: 'سرخابی' },
  { hex: '#ea580c', label: 'نارنجی' },
  { hex: '#0891b2', label: 'فیروزه‌ای' },
  { hex: '#e11d48', label: 'قرمز یاقوتی' },
];

export const GeneralSettingsView: React.FC<GeneralSettingsViewProps> = ({
  settings,
  onUpdateSettings,
  deviceProfile,
  db,
  isOnline = true,
  onImportDatabase,
  onClearAllData,
  onRestoreSampleData,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const symbiote = useOptionalSymbioteTheme();
  const activeThemeDisplay = symbiote ? symbiote.targetTheme : settings.theme;
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setFeedback({
        type: 'error',
        text: 'حجم فایل انتخاب‌شده بیش از حد مجاز (۱۰ مگابایت) است.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      setFeedback({ type: 'error', text: 'خواندن فایل پشتیبان با خطا مواجه شد.' });
    };
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const imported = parseImportedDatabase(content);
      if (!imported) {
        setFeedback({ type: 'error', text: 'فایل انتخاب‌شده ساختار معتبر پشتیبان نظم‌یار ندارد.' });
        return;
      }
      onImportDatabase(imported);
      setFeedback({ type: 'success', text: 'پشتیبان JSON با موفقیت بازیابی شد.' });
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            تنظیمات عمومی و مدیریت داده‌ها
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            شخصی‌سازی فونت، اندازه متن، تراکم سطرها، رنگ پوسته، تشخیص دستگاه و پشتیبان‌گیری اطلاعات
          </p>
        </div>

        <button
          type="button"
          onClick={() => onUpdateSettings({ ...DEFAULT_APP_SETTINGS })}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-200 dark:hover:bg-[#1A2436]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          بازگردانی تنظیمات پیش‌فرض
        </button>
      </div>

      {/* Automatic Device Detection & Layout Mode */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 dark:border-[#334155] dark:bg-[#1E293B]">
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
          {deviceProfile.detectedType === 'mobile' ? (
            <Smartphone className="h-5 w-5" style={{ color: 'var(--app-active-icon-color)' }} />
          ) : (
            <Laptop className="h-5 w-5" style={{ color: 'var(--app-active-icon-color)' }} />
          )}
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            تشخیص خودکار دستگاه و نوع قالب نمایش
          </h2>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F1F5F9]/70 p-4 dark:border-[#334155] dark:bg-[#1A2436] lg:col-span-5">
            <div className="text-xs text-slate-500 dark:text-slate-400">دستگاه شناسایی‌شده فعلی:</div>
            <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
              {deviceProfile.label}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              <span>عرض صفحه: {deviceProfile.width.toLocaleString('fa-IR')} پیکسل</span>
              <span aria-hidden="true">·</span>
              <span>ورودی: {deviceProfile.isTouch ? 'لمسی' : 'ماوس و کیبورد'}</span>
            </div>
          </div>

          <div className="lg:col-span-7">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              حالت چیدمان قالب
            </label>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  { id: 'auto', title: 'خودکار (پیشنهادی)', desc: 'تطبیق با موبایل یا لپ‌تاپ' },
                  { id: 'compact', title: 'قالب متمرکز', desc: 'تک‌ستونه و بدون سایدبار' },
                  { id: 'wide', title: 'قالب گسترده', desc: 'سایدبار + چندستونه' },
                ] as Array<{ id: LayoutModeChoice; title: string; desc: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, layoutMode: opt.id })}
                  className={`rounded-xl border p-3 text-right transition-all ${
                    settings.layoutMode === opt.id
                      ? 'border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)] text-slate-900 dark:text-white'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.title}</div>
                  <div
                    className={`mt-0.5 text-[11px] ${
                      settings.layoutMode === opt.id
                        ? 'text-slate-700 dark:text-slate-200'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Typography, Density & Appearance */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 dark:border-[#334155] dark:bg-[#1E293B]">
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
          <Sliders className="h-5 w-5" style={{ color: 'var(--app-active-icon-color)' }} />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            فونت فارسی، اندازه متن، تراکم، رنگ پوسته و آیکون‌های فعال
          </h2>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Font Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              انتخاب فونت فارسی
            </label>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {FONT_OPTIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, fontFamily: f.id })}
                  className={`rounded-xl border p-3 text-right transition-all ${
                    settings.fontFamily === f.id
                      ? 'border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)] text-slate-900 dark:text-white'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div className="text-xs font-bold">{f.label}</div>
                  <div
                    className={`mt-1 text-[11px] ${
                      settings.fontFamily === f.id
                        ? 'text-slate-700 dark:text-slate-200'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {f.sample}
                  </div>
                </button>
              ))}
            </div>
            {!isOnline && (settings.fontFamily === 'ibm_plex' || settings.fontFamily === 'noto_naskh') && (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                در حالت آفلاین، فونت خارجی بارگذاری نمی‌شود و برنامه به‌صورت خودکار از فونت محلی «وزیرمتن» استفاده می‌کند.
              </p>
            )}
          </div>

          <div className="space-y-5">
            {/* Text Size */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                اندازه متن برنامه
              </label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'small', label: 'کوچک (۱۴)' },
                    { id: 'medium', label: 'متوسط (۱۵)' },
                    { id: 'large', label: 'بزرگ (۱۷)' },
                  ] as Array<{ id: TextSizeChoice; label: string }>
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, textSize: s.id })}
                    className={`rounded-xl border py-2 text-xs font-semibold transition-all ${
                      settings.textSize === s.id
                        ? 'border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)] font-bold text-slate-900 dark:text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Row Height / Density */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                تراکم و ارتفاع سطرها
              </label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'compact', label: 'فشرده' },
                    { id: 'standard', label: 'استاندارد' },
                    { id: 'relaxed', label: 'راحت و باز' },
                  ] as Array<{ id: DensityChoice; label: string }>
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, density: d.id })}
                    className={`rounded-xl border py-2 text-xs font-semibold transition-all ${
                      settings.density === d.id
                        ? 'border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)] font-bold text-slate-900 dark:text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Theme Mode & Accent */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  پوسته روشن / تاریک
                </label>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      const origin = getElementOrigin(e.currentTarget);
                      if (symbiote) {
                        symbiote.setTheme('light', origin);
                      } else {
                        onUpdateSettings({ ...settings, theme: 'light' });
                      }
                    }}
                    className={`rounded-xl border py-2 text-xs font-semibold transition-all ${
                      activeThemeDisplay === 'light'
                        ? 'border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)] font-bold text-slate-900 dark:text-white'
                        : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    روشن
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      const origin = getElementOrigin(e.currentTarget);
                      if (symbiote) {
                        symbiote.setTheme('dark', origin);
                      } else {
                        onUpdateSettings({ ...settings, theme: 'dark' });
                      }
                    }}
                    className={`rounded-xl border py-2 text-xs font-semibold transition-all ${
                      activeThemeDisplay === 'dark'
                        ? 'border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)] font-bold text-slate-900 dark:text-white'
                        : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    تاریک
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  رنگ تاکیدی پوسته
                </label>
                <div className="mt-2 flex items-center gap-2">
                  {ACCENT_OPTIONS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, accent: a.id })}
                      title={a.label}
                      className={`flex h-9 flex-1 items-center justify-center rounded-lg border text-xs font-bold transition-transform ${
                        settings.accent === a.id
                          ? 'scale-105 border-slate-900 ring-2 ring-slate-900/20 dark:border-white'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                      style={{ backgroundColor: a.hex, color: '#ffffff' }}
                    >
                      {settings.accent === a.id ? '✓' : ''}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {/* Active Icon Fill Color Picker */}
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F1F5F9]/70 p-4 dark:border-[#334155] dark:bg-[#1A2436]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: settings.activeIconColor }}
                  >
                    <Palette className="h-3.5 w-3.5" />
                  </span>
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    رنگ پُرشدن آیکون و آیتم‌های فعال هنگام انتخاب
                  </label>
                </div>
                <span className="text-[11px] font-mono text-slate-500 uppercase dark:text-slate-400">
                  {settings.activeIconColor}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {ACTIVE_ICON_COLOR_PRESETS.map((preset) => {
                  const isChosen =
                    settings.activeIconColor.toLowerCase() === preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ ...settings, activeIconColor: preset.hex })
                      }
                      title={preset.label}
                      aria-label={preset.label}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border text-xs font-bold text-white transition-transform ${
                        isChosen
                          ? 'scale-110 border-slate-900 ring-2 ring-slate-900/20 dark:border-white'
                          : 'border-white/50 dark:border-slate-700'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    >
                      {isChosen ? '✓' : ''}
                    </button>
                  );
                })}

                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200">
                  <input
                    type="color"
                    value={settings.activeIconColor}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, activeIconColor: e.target.value })
                    }
                    className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                    aria-label="انتخاب رنگ دلخواه آیکون فعال"
                  />
                  <span>رنگ دلخواه</span>
                </label>
              </div>

              {/* Live Preview of Filled Active Icons */}
              <div className="mt-3 flex flex-wrap items-center gap-2.5 border-t border-slate-200 pt-3 text-xs dark:border-slate-700">
                <span className="text-slate-500 dark:text-slate-400">پیش‌نمایش زنده:</span>
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_10%,transparent)] px-2.5 py-1 font-bold text-slate-900 dark:text-white">
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-md text-white"
                    style={{ backgroundColor: settings.activeIconColor }}
                  >
                    <LayoutDashboard className="h-3 w-3" />
                  </span>
                  داشبورد
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_10%,transparent)] px-2.5 py-1 font-bold text-slate-900 dark:text-white">
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-md text-white"
                    style={{ backgroundColor: settings.activeIconColor }}
                  >
                    <CalendarDays className="h-3 w-3" />
                  </span>
                  برنامه
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_10%,transparent)] px-2.5 py-1 font-bold text-slate-900 dark:text-white">
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-md text-white"
                    style={{ backgroundColor: settings.activeIconColor }}
                  >
                    <Wallet className="h-3 w-3" />
                  </span>
                  مالی
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_10%,transparent)] px-2.5 py-1 font-bold text-slate-900 dark:text-white">
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-md text-white"
                    style={{ backgroundColor: settings.activeIconColor }}
                  >
                    <BarChart3 className="h-3 w-3" />
                  </span>
                  گزارش
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Data Backup, CSV Exports & Sample Data */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 dark:border-[#334155] dark:bg-[#1E293B]">
        <h2 className="border-b border-[#E2E8F0] pb-3 text-base font-bold text-slate-900 dark:border-[#334155] dark:text-white">
          پشتیبان‌گیری پایدار (LocalStorage)، خروجی اکسل و داده‌های نمونه
        </h2>

        {feedback && (
          <div
            className={`mt-4 rounded-lg border px-4 py-3 text-sm ${
              feedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              نسخه پشتیبان کامل (JSON) و خروجی جدولی (CSV)
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              فایل‌های CSV با فرمت UTF-8 برای باز شدن صحیح حروف فارسی در اکسل آماده می‌شوند.
            </p>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  exportDatabaseJSON(db);
                  setFeedback({ type: 'success', text: 'فایل پشتیبان JSON دانلود شد.' });
                }}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
              >
                <Download className="h-4 w-4" />
                دانلود پشتیبان JSON
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Upload className="h-4 w-4" />
                بازیابی فایل JSON
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => exportBlocksCSV(db)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                خروجی برنامه و پایش (CSV)
              </button>
              <button
                type="button"
                onClick={() => exportFinanceCSV(db)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-blue-600" />
                خروجی مالی (CSV)
              </button>
              <button
                type="button"
                onClick={() => exportTasksCSV(db)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-amber-600" />
                خروجی وظایف (CSV)
              </button>

            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              مدیریت داده‌های نمونه فارسی
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              پاک‌کردن کامل داده‌های نمونه برای شروع شخصی یا بارگذاری مجدد داده‌های نمونه جهت تست.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  <Trash2 className="h-4 w-4" />
                  پاک کردن تمام داده‌ها
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-rose-600">تایید حذف کامل؟</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllData();
                      setConfirmClear(false);
                      setFeedback({ type: 'success', text: 'تمام داده‌ها پاک شدند.' });
                    }}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
                  >
                    بله، پاک شود
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    انصراف
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  onRestoreSampleData();
                  setConfirmClear(false);
                  setFeedback({ type: 'success', text: 'داده‌های نمونه فارسی بارگذاری شدند.' });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <RotateCcw className="h-4 w-4" />
                بارگذاری مجدد داده‌های نمونه
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
