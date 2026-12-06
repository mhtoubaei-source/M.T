import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lightbulb,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { AppDatabase, NavTab } from '../types';
import {
  analyzeDatabaseOffline,
  AssistantCategory,
  AssistantSeverity,
} from '../utils/assistantEngine';

interface SmartAssistantViewProps {
  db: AppDatabase;
  onNavigate: (tab: NavTab) => void;
}

const CATEGORIES: Array<'همه' | AssistantCategory> = [
  'همه',
  'تداخل زمانی',
  'الگوی تمرکز و زمان',
  'بار کاری و استراحت',
  'نظم اجرایی',
  'مدیریت مالی',
];

export const SmartAssistantView: React.FC<SmartAssistantViewProps> = ({
  db,
  onNavigate,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'همه' | AssistantCategory>('همه');

  const insights = useMemo(() => analyzeDatabaseOffline(db), [db]);

  const filtered = useMemo(
    () =>
      selectedCategory === 'همه'
        ? insights
        : insights.filter((i) => i.category === selectedCategory),
    [insights, selectedCategory]
  );

  const countBySeverity = (sev: AssistantSeverity) =>
    insights.filter((i) => i.severity === sev).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)]">
              <Sparkles
                className="h-5 w-5"
                style={{ color: 'var(--app-active-icon-color)' }}
              />
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              دستیار هوشمند آفلاین
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            تحلیل محلی و کاملاً آفلاین داده‌های برنامه، تمرکز، الگوی «عدم تحقق برنامه» و تراز مالی برای ارائه پیشنهادهای اصلاحی
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums dark:text-slate-400">
          <span className="font-semibold text-rose-600 dark:text-rose-400">
            {countBySeverity('alert').toLocaleString('fa-IR')} هشدار فوری
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-amber-700 dark:text-amber-400">
            {countBySeverity('warning').toLocaleString('fa-IR')} مراقبتی
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-blue-700 dark:text-blue-400">
            {countBySeverity('suggestion').toLocaleString('fa-IR')} پیشنهاد بهینه‌سازی
          </span>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#E2E8F0] bg-white p-2 dark:border-[#334155] dark:bg-[#1E293B]">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              selectedCategory === cat
                ? 'bg-[var(--app-accent)] text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1A2436]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Insights List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2E8F0] bg-white p-10 text-center text-sm text-slate-500 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-400">
          در این دسته‌بندی موردی برای نمایش وجود ندارد.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const Icon =
              item.severity === 'alert'
                ? ShieldAlert
                : item.severity === 'warning'
                ? AlertTriangle
                : item.severity === 'positive'
                ? CheckCircle2
                : Lightbulb;

            const iconColor =
              item.severity === 'alert'
                ? 'text-rose-600 dark:text-rose-400'
                : item.severity === 'warning'
                ? 'text-amber-600 dark:text-amber-400'
                : item.severity === 'positive'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-blue-600 dark:text-blue-400';

            const severityLabel =
              item.severity === 'alert'
                ? 'هشدار تداخل / اولویت'
                : item.severity === 'warning'
                ? 'هشدار مراقبتی'
                : item.severity === 'positive'
                ? 'وضعیت مطلوب'
                : 'پیشنهاد اصلاحی';

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-6 dark:border-[#334155] dark:bg-[#1E293B]"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="flex items-start gap-3">
                    <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} />
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className={`font-bold ${iconColor}`}>{severityLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.category}</span>
                      </div>

                      <h2 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </h2>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                        {item.message}
                      </p>
                      <p className="mt-2.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                        <strong className="text-slate-900 dark:text-slate-200">پیشنهاد عملی: </strong>
                        {item.suggestion}
                      </p>
                    </div>
                  </div>

                  {item.actionTab && item.actionLabel && (
                    <button
                      type="button"
                      onClick={() => onNavigate(item.actionTab!)}
                      className="inline-flex shrink-0 items-center gap-1.5 self-end whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:self-center dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
