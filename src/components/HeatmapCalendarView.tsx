import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { AppDatabase } from '../types';
import {
  formatJalaliDate,
  getJalaliMonthDays,
  getJalaliParts,
  getTodayISO,
  isValidISODate,
  PERSIAN_MONTH_NAMES,
  PERSIAN_WEEKDAYS,
} from '../utils/dateUtils';
import {
  formatCurrency,
  formatMinutesToPersian,
  formatScore,
} from '../utils/formatters';

interface HeatmapCalendarViewProps {
  db: AppDatabase;
  onOpenMonitorForDate: (isoDate: string) => void;
  embedded?: boolean;
}

type HeatmapMetric = 'minutes' | 'focus' | 'ratio' | 'expense';

interface DayStats {
  iso: string;
  successMinutes: number;
  doneCount: number;
  missedCount: number;
  pendingCount: number;
  avgFocus: number;
  focusCount: number;
  successRatio: number; // 0..100
  expenseTotal: number;
}

export const HeatmapCalendarView: React.FC<HeatmapCalendarViewProps> = React.memo(({
  db,
  onOpenMonitorForDate,
  embedded = false,
}) => {
  const todayISO = getTodayISO();
  const todayJalali = getJalaliParts(todayISO);

  const [jalaliYear, setJalaliYear] = useState<number>(todayJalali.year);
  const [jalaliMonth, setJalaliMonth] = useState<number>(todayJalali.month);
  const [metric, setMetric] = useState<HeatmapMetric>('minutes');
  const [selectedDayISO, setSelectedDayISO] = useState<string>(todayISO);
  const [hoveredDayISO, setHoveredDayISO] = useState<string | null>(null);

  const monthDays = useMemo(
    () => getJalaliMonthDays(jalaliYear, jalaliMonth),
    [jalaliYear, jalaliMonth]
  );

  // Aggregate daily stats across entire database for quick lookup
  const statsByDate = useMemo(() => {
    const map = new Map<string, DayStats>();
    const ensure = (iso: string): DayStats => {
      let existing = map.get(iso);
      if (!existing) {
        existing = {
          iso,
          successMinutes: 0,
          doneCount: 0,
          missedCount: 0,
          pendingCount: 0,
          avgFocus: 0,
          focusCount: 0,
          successRatio: 0,
          expenseTotal: 0,
        };
        map.set(iso, existing);
      }
      return existing;
    };

    const focusAccum = new Map<string, { sum: number; n: number }>();

    db.blocks.forEach((b) => {
      if (!isValidISODate(b.date)) return;
      const st = ensure(b.date);
      if (b.state === 'done') {
        st.doneCount += 1;
        st.successMinutes += b.actualMinutes ?? b.targetMinutes;
        if (typeof b.focusScore === 'number' && b.focusScore > 0) {
          const fc = focusAccum.get(b.date) ?? { sum: 0, n: 0 };
          fc.sum += b.focusScore;
          fc.n += 1;
          focusAccum.set(b.date, fc);
        }
      } else if (b.state === 'missed') {
        st.missedCount += 1;
      } else {
        st.pendingCount += 1;
      }
    });

    db.variableExpenses.forEach((e) => {
      if (!isValidISODate(e.date)) return;
      const st = ensure(e.date);
      st.expenseTotal += e.amount;
    });

    map.forEach((st, iso) => {
      const fc = focusAccum.get(iso);
      if (fc && fc.n > 0) {
        st.avgFocus = fc.sum / fc.n;
        st.focusCount = fc.n;
      }
      const resolved = st.doneCount + st.missedCount;
      st.successRatio = resolved > 0 ? Math.round((st.doneCount / resolved) * 100) : 0;
    });

    return map;
  }, [db.blocks, db.variableExpenses]);

  const maxExpenseInMonth = useMemo(() => {
    let maxVal = 0;
    monthDays.forEach((d) => {
      const val = statsByDate.get(d.iso)?.expenseTotal ?? 0;
      if (val > maxVal) maxVal = val;
    });
    return maxVal || 1000000;
  }, [monthDays, statsByDate]);

  const cellIntensityByIso = useMemo(() => {
    const result = new Map<string, string>();
    const defaultClass = 'bg-slate-100 text-slate-500 dark:bg-slate-800/70 dark:text-slate-400';

    for (const day of monthDays) {
      const st = statsByDate.get(day.iso);
      if (!st) {
        result.set(day.iso, defaultClass);
        continue;
      }

      let level = 0;
      if (metric === 'minutes') {
        if (st.successMinutes === 0) level = 0;
        else if (st.successMinutes < 45) level = 1;
        else if (st.successMinutes < 100) level = 2;
        else if (st.successMinutes < 180) level = 3;
        else level = 4;

        result.set(
          day.iso,
          [
            defaultClass,
            'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
            'bg-emerald-300 text-emerald-950 dark:bg-emerald-800/70 dark:text-emerald-100',
            'bg-emerald-500 text-white dark:bg-emerald-600 dark:text-white',
            'bg-emerald-700 text-white dark:bg-emerald-500 dark:text-slate-950',
          ][level]
        );
      } else if (metric === 'focus') {
        if (st.focusCount === 0) level = 0;
        else if (st.avgFocus < 2.5) level = 1;
        else if (st.avgFocus < 3.5) level = 2;
        else if (st.avgFocus < 4.4) level = 3;
        else level = 4;

        result.set(
          day.iso,
          [
            defaultClass,
            'bg-blue-100 text-blue-900 dark:bg-blue-950/60 dark:text-blue-300',
            'bg-blue-300 text-blue-950 dark:bg-blue-800/70 dark:text-blue-100',
            'bg-blue-500 text-white dark:bg-blue-600 dark:text-white',
            'bg-blue-700 text-white dark:bg-blue-500 dark:text-slate-950',
          ][level]
        );
      } else if (metric === 'ratio') {
        const resolved = st.doneCount + st.missedCount;
        if (resolved === 0) level = 0;
        else if (st.successRatio < 35) level = 1;
        else if (st.successRatio < 65) level = 2;
        else if (st.successRatio < 85) level = 3;
        else level = 4;

        result.set(
          day.iso,
          [
            defaultClass,
            'bg-rose-200 text-rose-950 dark:bg-rose-950/60 dark:text-rose-200',
            'bg-amber-200 text-amber-950 dark:bg-amber-900/50 dark:text-amber-200',
            'bg-emerald-400 text-slate-950 dark:bg-emerald-600 dark:text-white',
            'bg-emerald-700 text-white dark:bg-emerald-500 dark:text-slate-950',
          ][level]
        );
      } else {
        if (st.expenseTotal === 0) level = 0;
        else {
          const ratio = st.expenseTotal / maxExpenseInMonth;
          if (ratio < 0.25) level = 1;
          else if (ratio < 0.5) level = 2;
          else if (ratio < 0.75) level = 3;
          else level = 4;
        }
        result.set(
          day.iso,
          [
            defaultClass,
            'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
            'bg-amber-300 text-amber-950 dark:bg-amber-800/70 dark:text-amber-100',
            'bg-amber-500 text-white dark:bg-amber-600 dark:text-white',
            'bg-rose-600 text-white dark:bg-rose-500 dark:text-white',
          ][level]
        );
      }
    }
    return result;
  }, [monthDays, statsByDate, metric, maxExpenseInMonth]);

  const handleMonthStep = (delta: number) => {
    let m = jalaliMonth + delta;
    let y = jalaliYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setJalaliYear(y);
    setJalaliMonth(m);
  };

  const activeInspectISO = hoveredDayISO ?? selectedDayISO;
  const activeStats: DayStats = statsByDate.get(activeInspectISO) ?? {
    iso: activeInspectISO,
    successMinutes: 0,
    doneCount: 0,
    missedCount: 0,
    pendingCount: 0,
    avgFocus: 0,
    focusCount: 0,
    successRatio: 0,
    expenseTotal: 0,
  };

  const leadingEmptySlots = monthDays[0]?.weekdayIndex ?? 0;

  return (
    <div className="space-y-6">
      {/* Header & Metric Switcher */}
      <div
        className={`flex flex-col justify-between gap-4 lg:flex-row lg:items-end ${
          embedded ? 'border-b border-slate-200 pb-3 dark:border-slate-800' : ''
        }`}
      >
        <div>
          {embedded ? (
            <div className="flex items-center gap-2">
              <CalendarDays
                className="h-5 w-5"
                style={{ color: 'var(--app-active-icon-color)' }}
              />
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                ۰۲. تقویم حرارتی عملکرد (جلالی)
              </h2>
            </div>
          ) : (
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              تقویم حرارتی عملکرد (جلالی)
            </h1>
          )}
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            مشاهده تراکم و کیفیت روزهای ماه در تقویم شمسی؛ با هاور یا کلیک روی هر روز جزئیات کامل آن را ببینید.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white p-1 dark:border-[#334155] dark:bg-[#1E293B]">
          {(
            [
              { id: 'minutes', label: 'زمان موفقیت' },
              { id: 'focus', label: 'میانگین تمرکز' },
              { id: 'ratio', label: 'نسبت موفقیت' },
              { id: 'expense', label: 'هزینه‌های روزانه' },
            ] as Array<{ id: HeatmapMetric; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMetric(m.id)}
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                metric === m.id
                  ? 'bg-[var(--app-accent)] text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1A2436]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Calendar Grid + Day Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Jalali Calendar Grid */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 dark:border-[#334155] dark:bg-[#1E293B] lg:col-span-8">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4 dark:border-[#334155]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleMonthStep(-1)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] text-slate-600 hover:bg-slate-100 dark:border-[#334155] dark:text-slate-300 dark:hover:bg-[#1A2436]"
                aria-label="ماه قبل"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <h2 className="px-2 text-base font-extrabold text-slate-900 dark:text-white">
                {PERSIAN_MONTH_NAMES[jalaliMonth - 1]}{' '}
                {jalaliYear.toLocaleString('fa-IR', { useGrouping: false })}
              </h2>
              <button
                type="button"
                onClick={() => handleMonthStep(1)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] text-slate-600 hover:bg-slate-100 dark:border-[#334155] dark:text-slate-300 dark:hover:bg-[#1A2436]"
                aria-label="ماه بعد"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setJalaliYear(todayJalali.year);
                setJalaliMonth(todayJalali.month);
                setSelectedDayISO(todayISO);
              }}
              className="rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200"
            >
              ماه جاری
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="mt-4 grid grid-cols-7 gap-2 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
            {PERSIAN_WEEKDAYS.map((wd) => (
              <div key={wd} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          {/* Days Matrix */}
          <div className="mt-2 grid grid-cols-7 gap-2">
            {Array.from({ length: leadingEmptySlots }).map((_, idx) => (
              <div key={`empty-${idx}`} className="aspect-square rounded-lg" />
            ))}

            {monthDays.map((day) => {
              const isSelected = selectedDayISO === day.iso;
              const isToday = day.iso === todayISO;
              const st = statsByDate.get(day.iso);

              return (
                <button
                  key={day.iso}
                  type="button"
                  onClick={() => setSelectedDayISO(day.iso)}
                  onMouseEnter={() => setHoveredDayISO(day.iso)}
                  onMouseLeave={() => setHoveredDayISO(null)}
                  className={`relative flex aspect-square flex-col items-center justify-center rounded-lg text-sm font-bold transition-transform tabular-nums hover:scale-[1.03] ${
                    cellIntensityByIso.get(day.iso) ??
                    'bg-slate-100 text-slate-500 dark:bg-slate-800/70 dark:text-slate-400'
                  } ${
                    isSelected
                      ? 'ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-[#1E293B]'
                      : ''
                  }`}
                >
                  <span>{day.jalaliDay.toLocaleString('fa-IR')}</span>
                  {st && (st.doneCount > 0 || st.missedCount > 0) && (
                    <span className="mt-0.5 text-[10px] font-medium opacity-85">
                      {metric === 'minutes'
                        ? `${st.successMinutes.toLocaleString('fa-IR')}د`
                        : metric === 'focus'
                        ? st.focusCount > 0
                          ? formatScore(st.avgFocus)
                          : '—'
                        : metric === 'ratio'
                        ? `${st.successRatio.toLocaleString('fa-IR')}٪`
                        : st.expenseTotal > 0
                        ? `${Math.round(st.expenseTotal / 1000).toLocaleString('fa-IR')}ه`
                        : '—'}
                    </span>
                  )}
                  {isToday && (
                    <span className="mt-0.5 text-[9px] font-extrabold underline">امروز</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span>
              شاخص فعال:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {metric === 'minutes'
                  ? 'مجموع دقایق موفقیت'
                  : metric === 'focus'
                  ? 'میانگین امتیاز تمرکز (۱ تا ۵)'
                  : metric === 'ratio'
                  ? 'درصد موفقیت به عدم تحقق برنامه'
                  : 'مجموع هزینه‌های متغیر روز'}
              </strong>
            </span>
            <div className="flex items-center gap-1.5">
              <span>کمتر</span>
              <span className="h-3.5 w-3.5 rounded-xs bg-slate-100 dark:bg-slate-800" />
              <span className="h-3.5 w-3.5 rounded-xs bg-emerald-200 dark:bg-emerald-950" />
              <span className="h-3.5 w-3.5 rounded-xs bg-emerald-400 dark:bg-emerald-700" />
              <span className="h-3.5 w-3.5 rounded-xs bg-emerald-600 dark:bg-emerald-500" />
              <span>بیشتر</span>
            </div>
          </div>
        </section>

        {/* Day Inspector Panel */}
        <aside className="flex flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-white p-6 dark:border-[#334155] dark:bg-[#1E293B] lg:col-span-4">
          <div>
            <div className="border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                جزئیات روز انتخاب‌شده
              </span>
              <h2 className="mt-1 text-lg font-extrabold text-slate-900 dark:text-white">
                {formatJalaliDate(activeInspectISO, true)}
              </h2>
            </div>

            <div className="mt-4 divide-y divide-[#E2E8F0] dark:divide-[#334155]">
              <div className="flex items-center justify-between py-3 text-sm">
                <span className="text-slate-600 dark:text-slate-400">زمان موفقیت</span>
                <span className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {formatMinutesToPersian(activeStats.successMinutes)}
                </span>
              </div>

              <div className="flex items-center justify-between py-3 text-sm">
                <span className="text-slate-600 dark:text-slate-400">میانگین تمرکز</span>
                <span className="font-bold text-slate-900 tabular-nums dark:text-white">
                  {activeStats.focusCount > 0
                    ? `${formatScore(activeStats.avgFocus)} از ۵`
                    : '—'}
                </span>
              </div>

              <div className="flex items-center justify-between py-3 text-sm">
                <span className="text-slate-600 dark:text-slate-400">
                  نسبت موفقیت / عدم تحقق
                </span>
                <span className="font-bold text-slate-900 tabular-nums dark:text-white">
                  {activeStats.doneCount.toLocaleString('fa-IR')} /{' '}
                  {activeStats.missedCount.toLocaleString('fa-IR')} (
                  {activeStats.successRatio.toLocaleString('fa-IR')}٪)
                </span>
              </div>

              <div className="flex items-center justify-between py-3 text-sm">
                <span className="text-slate-600 dark:text-slate-400">برنامه‌های در انتظار</span>
                <span className="font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                  {activeStats.pendingCount.toLocaleString('fa-IR')} مورد
                </span>
              </div>

              <div className="flex items-center justify-between py-3 text-sm">
                <span className="text-slate-600 dark:text-slate-400">هزینه‌های متغیر روز</span>
                <span className="font-bold text-amber-700 tabular-nums dark:text-amber-400">
                  {formatCurrency(activeStats.expenseTotal)}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenMonitorForDate(activeInspectISO)}
            className="mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--app-accent)] px-4 py-2.5 text-xs font-bold text-white transition-opacity hover:opacity-90"
          >
            <span>مشاهده و پایش کارت‌های این روز</span>
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
        </aside>
      </div>
    </div>
  );
});
