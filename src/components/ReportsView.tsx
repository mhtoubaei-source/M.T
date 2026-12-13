import React, { lazy, Suspense, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Clock,
  FileSpreadsheet,
  ListChecks,
  Wallet,
} from 'lucide-react';
import {
  AppDatabase,
  DailyBlock,
  DURATION_PRESETS,
  ReportTimeframe,
} from '../types';
import {
  addDaysISO,
  formatJalaliDate,
  formatJalaliMonthYear,
  formatJalaliShort,
  getCommitmentAlertState,
  getJalaliParts,
  getPersianWeekStartISO,
  getTodayISO,
  isDateInRange,
  isValidISODate,
  timeToMinutes,
} from '../utils/dateUtils';
import {
  exportBlocksCSV,
  exportFinanceCSV,
} from '../utils/exportUtils';
import { computePerformanceKPIs } from '../utils/performanceAnalytics';
import { computeTaskProgressAnalytics } from '../utils/taskProgressAnalytics';

import { ChunkErrorBoundary } from './ChunkErrorBoundary';
import {
  formatCurrency,
  formatMinutesToPersian,
  formatPercent,
  formatScore,
} from '../utils/formatters';

interface ReportsViewProps {
  db: AppDatabase;
  onOpenMonitorForDate: (isoDate: string) => void;
}

const TIMEFRAME_OPTIONS: Array<{ id: ReportTimeframe; label: string }> = [
  { id: 'daily', label: 'روزانه' },
  { id: 'weekly', label: 'هفتگی' },
  { id: 'monthly', label: 'ماهانه' },
  { id: 'yearly', label: 'سالانه' },
];

export function getHourlySlotNumber(startTime: string): number | null {
  const sM = timeToMinutes(startTime);
  if (sM === null) return null;
  const startHour = Math.floor(sM / 60);
  return startHour === 0 ? 24 : startHour;
}

export function getSlotMinuteWindow(slotHour: number): [number, number] {
  if (slotHour === 24) return [0, 60];
  return [slotHour * 60, (slotHour + 1) * 60];
}

function computeUnionMinutes(intervals: ReadonlyArray<{ start: number; end: number }>): number {
  if (intervals.length === 0) return 0;
  const sorted = [...intervals].sort((a, b) => a.start - b.start || a.end - b.end);
  let total = 0;
  let curStart = sorted[0].start;
  let curEnd = sorted[0].end;
  for (let i = 1; i < sorted.length; i += 1) {
    const iv = sorted[i];
    if (iv.start <= curEnd) {
      curEnd = Math.max(curEnd, iv.end);
    } else {
      total += Math.max(0, curEnd - curStart);
      curStart = iv.start;
      curEnd = iv.end;
    }
  }
  total += Math.max(0, curEnd - curStart);
  return Math.min(60, Math.max(0, total));
}

export function buildHourlyReportSlots(blocks: DailyBlock[], referenceDate: string) {
  const dayBlocks = blocks.filter((b) => b.date === referenceDate);
  const validTimedBlocks: Array<{ block: DailyBlock; startM: number; endM: number }> = [];
  for (const b of dayBlocks) {
    const sM = timeToMinutes(b.startTime, { allow24AsEnd: false });
    const eM = timeToMinutes(b.endTime, { allow24AsEnd: true });
    if (sM === null || eM === null || eM <= sM) continue;
    validTimedBlocks.push({ block: b, startM: sM, endM: eM });
  }

  return Array.from({ length: 24 }, (_, i) => {
    const h = i + 1;
    const hhStr = String(h).padStart(2, '0');
    const [slotStart, slotEnd] = getSlotMinuteWindow(h);
    const matched: DailyBlock[] = [];
    const clippedIntervals: Array<{ start: number; end: number }> = [];

    for (const item of validTimedBlocks) {
      const overlapStart = Math.max(item.startM, slotStart);
      const overlapEnd = Math.min(item.endM, slotEnd);
      if (overlapEnd > overlapStart) {
        matched.push(item.block);
        clippedIntervals.push({ start: overlapStart, end: overlapEnd });
      }
    }

    const occupiedMinutes = computeUnionMinutes(clippedIntervals);
    const occupancyPercentage = Math.min(100, Math.max(0, Math.round((occupiedMinutes / 60) * 100)));

    let colorClass =
      'border-[#E2E8F0] bg-[#F1F5F9]/50 text-slate-600 hover:border-slate-400 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-400';
    let fillClass = '';

    if (matched.length > 0) {
      if (matched.some((b) => b.state === 'missed')) {
        colorClass =
          'border-rose-200 bg-[#F1F5F9]/40 text-rose-950 dark:border-rose-900/60 dark:bg-[#0F172A] dark:text-rose-100';
        fillClass = 'bg-rose-200/85 dark:bg-rose-900/65';
      } else if (matched.some((b) => b.state === 'done' && (b.focusScore ?? 4) < 3)) {
        colorClass =
          'border-amber-200 bg-[#F1F5F9]/40 text-amber-950 dark:border-amber-900/60 dark:bg-[#0F172A] dark:text-amber-100';
        fillClass = 'bg-amber-200/85 dark:bg-amber-900/60';
      } else if (matched.every((b) => b.state === 'done' && (b.focusScore ?? 4) >= 3)) {
        colorClass =
          'border-emerald-200 bg-[#F1F5F9]/40 text-emerald-950 dark:border-emerald-900/60 dark:bg-[#0F172A] dark:text-emerald-100';
        fillClass = 'bg-emerald-200/85 dark:bg-emerald-900/65';
      } else {
        colorClass =
          'border-[#E2E8F0] bg-[#F1F5F9]/50 text-slate-700 hover:border-slate-400 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200';
        fillClass = 'bg-slate-200/80 dark:bg-slate-700/60';
      }
    }

    const hourFa = h.toLocaleString('fa-IR');
    const rangeLabel = h === 24 ? '00:00 تا 01:00' : `${hhStr}:00 تا ${String(h + 1).padStart(2, '0')}:00`;
    const titleText =
      matched.length === 0
        ? `ساعت ${hourFa} (${rangeLabel})\n۰ دقیقه فعالیت · ۰٪ اشغال\nساعت خالی`
        : `ساعت ${hourFa} (${rangeLabel})\n${matched.length.toLocaleString('fa-IR')} فعالیت · ${occupiedMinutes.toLocaleString('fa-IR')} دقیقه فعالیت · ${occupancyPercentage.toLocaleString('fa-IR')}٪ اشغال\n${matched.map((b) => b.title).join('، ')}`;

    return {
      h,
      hhStr,
      count: matched.length,
      occupiedMinutes,
      occupancyPercentage,
      titles: matched.map((b) => b.title),
      colorClass,
      fillClass,
      titleText,
    };
  });
}

export const ReportsView: React.FC<ReportsViewProps> = ({ db, onOpenMonitorForDate }) => {
  const [timeframe, setTimeframe] = useState<ReportTimeframe>('weekly');
  const [referenceDate, setReferenceDate] = useState<string>(getTodayISO());
  const [blockListTab, setBlockListTab] = useState<'all' | 'done' | 'missed'>('all');
  const [heatmapRetryNonce, setHeatmapRetryNonce] = useState(0);
  const LazyHeatmapCalendar = useMemo(
    () =>
      lazy(() =>
        import('./HeatmapCalendarView').then((m) => ({ default: m.HeatmapCalendarView }))
      ),
    [heatmapRetryNonce]
  );

  const todayISO = getTodayISO();
  const domainMap = useMemo(
    () => new Map(db.domains.map((d) => [d.id, d.name])),
    [db.domains]
  );

  // Period description label
  const periodLabel = useMemo(() => {
    if (timeframe === 'daily') {
      return formatJalaliDate(referenceDate, true);
    }
    if (timeframe === 'weekly') {
      const start = getPersianWeekStartISO(referenceDate);
      const end = addDaysISO(start, 6);
      return `هفته ${formatJalaliShort(start)} تا ${formatJalaliShort(end)}`;
    }
    if (timeframe === 'monthly') {
      return `ماه ${formatJalaliMonthYear(referenceDate)}`;
    }
    const jYear = getJalaliParts(referenceDate).year;
    return `سال ${jYear.toLocaleString('fa-IR', { useGrouping: false })} شمسی`;
  }, [timeframe, referenceDate]);

  // Filter blocks in timeframe
  const rangeBlocks = useMemo(
    () => db.blocks.filter((b) => isDateInRange(b.date, timeframe, referenceDate)),
    [db.blocks, timeframe, referenceDate]
  );
  const performanceKPIs = useMemo(() => computePerformanceKPIs(rangeBlocks), [rangeBlocks]);
  const doneBlocks = useMemo(
    () =>
      rangeBlocks
        .filter((b) => b.state === 'done')
        .sort((a, b) => b.date.localeCompare(a.date)),
    [rangeBlocks]
  );
  const missedBlocks = useMemo(
    () =>
      rangeBlocks
        .filter((b) => b.state === 'missed')
        .sort((a, b) => b.date.localeCompare(a.date)),
    [rangeBlocks]
  );

  const resolvedTotal = doneBlocks.length + missedBlocks.length;
  const completionRate =
    resolvedTotal > 0 ? Math.round((doneBlocks.length / resolvedTotal) * 100) : 0;

  const {
    totalTargetMinutes,
    totalActualMinutes,
    focusScores,
    avgFocus,
    unplannedDoneCount,
    unplannedDoneMinutes,
  } = useMemo(() => {
    let targetSum = 0;
    for (const b of rangeBlocks) {
      if ((b.state !== 'pending' || b.date <= todayISO) && !b.isUnplanned) {
        targetSum += b.targetMinutes;
      }
    }
    let actualSum = 0;
    let unplannedCount = 0;
    let unplannedMins = 0;
    const scores: number[] = [];
    for (const b of doneBlocks) {
      const mins = b.actualMinutes ?? 0;
      actualSum += mins;
      if (b.isUnplanned) {
        unplannedCount += 1;
        unplannedMins += mins;
      }
      if (typeof b.focusScore === 'number' && b.focusScore > 0) {
        scores.push(b.focusScore);
      }
    }
    const avg =
      scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
    return {
      totalTargetMinutes: targetSum,
      totalActualMinutes: actualSum,
      focusScores: scores,
      avgFocus: avg,
      unplannedDoneCount: unplannedCount,
      unplannedDoneMinutes: unplannedMins,
    };
  }, [rangeBlocks, doneBlocks, todayISO]);

  const hourlySlots = useMemo(
    () => buildHourlyReportSlots(rangeBlocks, referenceDate),
    [rangeBlocks, referenceDate]
  );

  const filteredResolvedBlocks = useMemo(
    () =>
      rangeBlocks
        .filter((b) => {
          if (b.state === 'pending') return false;
          if (blockListTab === 'all') return true;
          return b.state === blockListTab;
        })
        .sort((a, b) => b.date.localeCompare(a.date)),
    [rangeBlocks, blockListTab]
  );

  // Breakdown by Domain
  const domainStats = useMemo(() => {
    return db.domains.map((dom) => {
      const domBlocks = rangeBlocks.filter((b) => b.domainId === dom.id);
      const domDone = domBlocks.filter((b) => b.state === 'done');
      const domMissed = domBlocks.filter((b) => b.state === 'missed');
      const domFocusScores = domDone
        .map((b) => b.focusScore)
        .filter((s): s is number => typeof s === 'number' && s > 0);
      const domAvgFocus =
        domFocusScores.length > 0
          ? domFocusScores.reduce((a, b) => a + b, 0) / domFocusScores.length
          : 0;
      const domTarget = domBlocks.reduce(
        (s, b) => s + (b.isUnplanned ? 0 : b.targetMinutes),
        0
      );
      const domActual = domDone.reduce((s, b) => s + (b.actualMinutes ?? 0), 0);
      return {
        domain: dom,
        doneCount: domDone.length,
        missedCount: domMissed.length,
        avgFocus: domAvgFocus,
        focusCount: domFocusScores.length,
        targetMinutes: domTarget,
        actualMinutes: domActual,
      };
    });
  }, [db.domains, rangeBlocks]);

  // Miss Reasons Aggregation ("عدم تحقق برنامه")
  const missReasonSummary = useMemo(() => {
    const counts = new Map<string, number>();
    missedBlocks.forEach((b) => {
      const key = b.missReasonTag?.trim() || 'بدون توضیح';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);
  }, [missedBlocks]);

  // Success Duration Presets Breakdown (10..60+ min)
  const durationBucketStats = useMemo(() => {
    const buckets: Array<{ id: string; label: string; count: number; totalFocus: number; focusN: number }> = [
      ...DURATION_PRESETS.map((p) => ({
        id: String(p.minutes),
        label: p.minutes === 60 ? '۱ ساعت (۶۰ دقیقه)' : p.label,
        count: 0,
        totalFocus: 0,
        focusN: 0,
      })),
      { id: 'over60', label: 'بیش از ۱ ساعت', count: 0, totalFocus: 0, focusN: 0 },
    ];

    doneBlocks.forEach((b) => {
      const mins = b.actualMinutes ?? b.targetMinutes;
      let idx = 6;
      if (mins <= 15) idx = 0;
      else if (mins <= 25) idx = 1;
      else if (mins <= 35) idx = 2;
      else if (mins <= 45) idx = 3;
      else if (mins <= 55) idx = 4;
      else if (mins <= 65) idx = 5;
      buckets[idx].count += 1;
      if (typeof b.focusScore === 'number' && b.focusScore > 0) {
        buckets[idx].totalFocus += b.focusScore;
        buckets[idx].focusN += 1;
      }
    });

    return buckets;
  }, [doneBlocks]);

  // Financial filtering in timeframe
  const rangeIncomes = useMemo(
    () => db.incomes.filter((i) => isDateInRange(i.date, timeframe, referenceDate)),
    [db.incomes, timeframe, referenceDate]
  );
  const rangeVariable = useMemo(
    () =>
      db.variableExpenses.filter((e) =>
        isDateInRange(e.date, timeframe, referenceDate)
      ),
    [db.variableExpenses, timeframe, referenceDate]
  );

  const {
    totalIncomeRange,
    totalVariableRange,
    essentialRange,
    discretionaryRange,
    essentialCount,
    discretionaryCount,
  } = useMemo(() => {
    const inc = rangeIncomes.reduce((s, i) => s + i.amount, 0);
    let varSum = 0;
    let essSum = 0;
    let discSum = 0;
    let essCnt = 0;
    let discCnt = 0;
    for (const e of rangeVariable) {
      varSum += e.amount;
      if (e.necessity === 'essential') {
        essSum += e.amount;
        essCnt += 1;
      } else {
        discSum += e.amount;
        discCnt += 1;
      }
    }
    return {
      totalIncomeRange: inc,
      totalVariableRange: varSum,
      essentialRange: essSum,
      discretionaryRange: discSum,
      essentialCount: essCnt,
      discretionaryCount: discCnt,
    };
  }, [rangeIncomes, rangeVariable]);

  const { totalFixedPaid, totalFixedPending } = useMemo(() => {
    let paid = 0;
    let pending = 0;
    for (const f of db.fixedCommitments) {
      if (f.status === 'paid') paid += f.amount;
      else pending += f.amount;
    }
    return { totalFixedPaid: paid, totalFixedPending: pending };
  }, [db.fixedCommitments]);

  // Category Breakdown for Variable Expenses
  const categoryBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { category: string; total: number; essential: number; discretionary: number; count: number }
    >();
    rangeVariable.forEach((exp) => {
      const current = map.get(exp.category) ?? {
        category: exp.category,
        total: 0,
        essential: 0,
        discretionary: 0,
        count: 0,
      };
      current.total += exp.amount;
      current.count += 1;
      if (exp.necessity === 'essential') {
        current.essential += exp.amount;
      } else {
        current.discretionary += exp.amount;
      }
      map.set(exp.category, current);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [rangeVariable]);

  const netPeriodFlow =
    totalIncomeRange -
    totalVariableRange -
    (timeframe === 'daily' ? 0 : totalFixedPaid);

  return (
    <div className="space-y-8">
      {/* Header + Timeframe Controls */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)]">
              <BarChart3
                className="h-5 w-5"
                style={{ color: 'var(--app-active-icon-color)' }}
              />
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              گزارش (تحلیل عملکرد، تقویم حرارتی و مالی)
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            جمع‌بندی دقیق برنامه‌های انجام‌شده و نشده، کیفیت تمرکز، علت‌یابی و تحلیل کامل مالی در بازه{' '}
            <strong className="text-slate-900 dark:text-white">{periodLabel}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* 4 Timeframe Segmented Buttons */}
          <div
            className="flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white p-1 dark:border-[#334155] dark:bg-[#1E293B]"
            role="tablist"
            aria-label="بازه زمانی گزارش"
          >
            {TIMEFRAME_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={timeframe === opt.id}
                onClick={() => setTimeframe(opt.id)}
                className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  timeframe === opt.id
                    ? 'bg-[var(--app-accent)] text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1A2436]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <input
            type="date"
            value={referenceDate}
            onChange={(e) => isValidISODate(e.target.value) && setReferenceDate(e.target.value)}
            className="rounded-full border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-200"
            aria-label="تاریخ مبنا برای بازه گزارش"
          />

          <button
            type="button"
            onClick={() => exportBlocksCSV(db)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-200 dark:hover:bg-[#1A2436]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            خروجی CSV زمان
          </button>

          <button
            type="button"
            onClick={() => exportFinanceCSV(db)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-200 dark:hover:bg-[#1A2436]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--app-accent)]" />
            خروجی CSV مالی
          </button>
        </div>
      </div>



      {/* SECTION 1: TIME & PERFORMANCE DETAILS */}
      <section className="space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
          <Clock className="h-5 w-5" style={{ color: 'var(--app-active-icon-color)' }} />
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            ۰۱. جزئیات عملکرد برنامه‌ها، زمان و کیفیت تمرکز
          </h2>
        </div>

        {/* Daily Circular Monitoring Timeline (1 to 24) with Soft Non-Blaming Colors */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm dark:border-[#334155] dark:bg-[#1E293B]">
          <div className="flex flex-col justify-between gap-3 border-b border-[#E2E8F0] pb-3 sm:flex-row sm:items-center dark:border-[#334155]">
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-[var(--app-accent)]" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  دایره پایش و تحلیل ساعتی روزانه (بازه ۱ تا ۲۴)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  تشخیص ساعت‌های خالی و وضعیت اجرا با تناژ ملایم و چشم‌نواز
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-emerald-200 border border-emerald-400" />
                <span className="text-slate-600 dark:text-slate-300">موفق (تمرکز ۳+)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-amber-200 border border-amber-400" />
                <span className="text-slate-600 dark:text-slate-300">تمرکز زیر ۳</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-rose-200 border border-rose-400" />
                <span className="text-slate-600 dark:text-slate-300">عدم انجام</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-slate-100 border border-slate-300 dark:bg-slate-800" />
                <span className="text-slate-600 dark:text-slate-300">ساعت خالی</span>
              </span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-6 gap-2 sm:grid-cols-8 lg:grid-cols-12">
            {hourlySlots.map((slot) => (
              <div
                key={slot.h}
                className={`relative flex min-h-[60px] flex-col items-center justify-center overflow-hidden rounded-xl border p-2 text-center tabular-nums ${slot.colorClass}`}
                title={slot.titleText}
                aria-label={slot.titleText}
                data-occupancy={slot.occupancyPercentage}
              >
                {slot.occupancyPercentage > 0 && slot.fillClass && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-0 bottom-0 transition-all duration-300 ${slot.fillClass}`}
                    style={{ height: `${slot.occupancyPercentage}%` }}
                  />
                )}
                <div className="relative z-10 flex flex-col items-center">
                  <span className="text-xs font-bold">{slot.hhStr}</span>
                  <span className="mt-0.5 text-[10px] opacity-85">
                    {slot.count === 0 ? 'خالی' : `${slot.count.toLocaleString('fa-IR')} کاره`}
                  </span>
                  {slot.occupancyPercentage > 0 && (
                    <span className="text-[10px] font-semibold leading-tight opacity-90">
                      {slot.occupancyPercentage.toLocaleString('fa-IR')}٪
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              موفقیت در برابر عدم تحقق برنامه
            </span>
            <div className="mt-2 flex items-baseline gap-2.5 tabular-nums">
              <span className="text-xl font-bold text-emerald-700 dark:text-emerald-400">
                {doneBlocks.length.toLocaleString('fa-IR')} موفقیت
              </span>
              <span className="text-slate-300 dark:text-slate-700">/</span>
              <span className="text-xl font-bold text-rose-600 dark:text-rose-300">
                {missedBlocks.length.toLocaleString('fa-IR')} عدم تحقق
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              نرخ تحقق برنامه‌ها: {completionRate.toLocaleString('fa-IR')}٪
            </p>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              زمان هدف در برابر زمان واقعی
            </span>
            <div className="mt-2 text-xl font-bold text-slate-900 tabular-nums dark:text-white">
              {formatMinutesToPersian(totalActualMinutes)}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              از مجموع هدف {formatMinutesToPersian(totalTargetMinutes)}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              میانگین امتیاز تمرکز در بازه
            </span>
            <div className="mt-2 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-xl font-bold text-slate-900 dark:text-white">
                {focusScores.length > 0 ? formatScore(avgFocus) : '—'}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">از ۵</span>
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              ثبت‌شده در {focusScores.length.toLocaleString('fa-IR')} برنامه تکمیل‌شده
            </p>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              فعالیت‌های خارج از برنامه
            </span>
            <div className="mt-2 text-xl font-bold text-slate-900 tabular-nums dark:text-white">
              {unplannedDoneCount.toLocaleString('fa-IR')} مورد
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              مجموعاً {formatMinutesToPersian(unplannedDoneMinutes)}
            </p>
          </div>
        </div>

        {/* Domain Breakdown & Miss Reasons Analysis */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Focus & Time by Domain */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B] lg:col-span-7">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              عملکرد زمان و امتیاز تمرکز به تفکیک حوزه
            </h3>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-right text-xs sm:text-sm">
                <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="pb-2.5">حوزه</th>
                    <th className="pb-2.5">موفقیت / عدم تحقق</th>
                    <th className="pb-2.5">زمان هدف / واقعی</th>
                    <th className="pb-2.5 text-left">میانگین تمرکز</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {domainStats.map((row) => (
                    <tr key={row.domain.id}>
                      <td className="py-3 font-semibold text-slate-900 dark:text-white">
                        {row.domain.name}
                      </td>
                      <td className="py-3 tabular-nums">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {row.doneCount.toLocaleString('fa-IR')}
                        </span>
                        <span className="mx-1 text-slate-400">/</span>
                        <span className="font-semibold text-rose-600 dark:text-rose-300">
                          {row.missedCount.toLocaleString('fa-IR')}
                        </span>
                      </td>
                      <td className="py-3 text-xs text-slate-600 tabular-nums dark:text-slate-300">
                        {row.targetMinutes.toLocaleString('fa-IR')} د هدف ·{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {row.actualMinutes.toLocaleString('fa-IR')} د واقعی
                        </strong>
                      </td>
                      <td className="py-3 text-left font-bold text-slate-900 tabular-nums dark:text-white">
                        {row.focusCount > 0 ? `${formatScore(row.avgFocus)} / ۵` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Unfulfilled Reasons Analysis (Constructive) */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B] lg:col-span-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              مرور دلایل «عدم تحقق برنامه»
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              شناسایی الگوهای تداخل و موانع اجرایی برای تنظیم واقع‌بینانه‌تر برنامه
            </p>
            {missReasonSummary.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                در این بازه زمانی موردی با وضعیت «عدم تحقق برنامه» ثبت نشده است.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {missReasonSummary.map((item) => {
                  const pct = Math.round((item.count / missedBlocks.length) * 100);
                  return (
                    <div key={item.reason}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {item.reason}
                        </span>
                        <span className="text-slate-500 tabular-nums dark:text-slate-400">
                          {item.count.toLocaleString('fa-IR')} مورد ({pct.toLocaleString('fa-IR')}٪)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-rose-500/80 dark:bg-rose-400/80"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Success Duration Buckets (10 to 60 minutes) */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                تفکیک بازه‌های زمانی ثبت‌شده در «موفقیت» (۱۰ تا ۶۰ دقیقه)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                تعداد فعالیت‌های موفق و میانگین تمرکز در هر بازه زمانی
              </p>
            </div>
            <span className="text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
              مجموع موفقیت: {doneBlocks.length.toLocaleString('fa-IR')} مورد
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {durationBucketStats.map((bucket) => {
              const bucketAvgFocus =
                bucket.focusN > 0 ? bucket.totalFocus / bucket.focusN : 0;
              return (
                <div
                  key={bucket.id}
                  className="rounded-xl border border-[#E2E8F0] bg-[#F1F5F9]/70 p-3 dark:border-[#334155] dark:bg-[#1A2436]"
                >
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {bucket.label}
                  </div>
                  <div className="mt-1.5 text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                    {bucket.count.toLocaleString('fa-IR')}{' '}
                    <span className="text-xs font-normal text-slate-500">مورد</span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    {bucket.focusN > 0
                      ? `تمرکز ${formatScore(bucketAvgFocus)} / ۵`
                      : 'بدون ثبت'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Full List of Success (Right) and Unfulfilled (Left) Cards */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4 dark:border-[#334155]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              فهرست کامل «موفقیت» و «عدم تحقق برنامه»
            </h3>

            <div className="flex items-center gap-1 rounded-full bg-[#F1F5F9] p-1 dark:bg-[#0F172A]">
              {(
                [
                  { id: 'all', label: `همه (${resolvedTotal.toLocaleString('fa-IR')})` },
                  {
                    id: 'done',
                    label: `موفقیت (${doneBlocks.length.toLocaleString('fa-IR')})`,
                  },
                  {
                    id: 'missed',
                    label: `عدم تحقق برنامه (${missedBlocks.length.toLocaleString('fa-IR')})`,
                  },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setBlockListTab(t.id)}
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    blockListTab === t.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E293B] dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {resolvedTotal === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              در بازه زمانی انتخاب‌شده، کارت تکمیل‌شده یا ردشده‌ای ثبت نشده است.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F1F5F9]/80 text-xs font-semibold text-slate-600 dark:border-[#334155] dark:bg-[#1A2436] dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">وضعیت پرتاب</th>
                    <th className="px-4 py-3">عنوان برنامه</th>
                    <th className="px-4 py-3">حوزه</th>
                    <th className="px-4 py-3">تاریخ</th>
                    <th className="px-4 py-3">زمان هدف / واقعی</th>
                    <th className="px-4 py-3">تمرکز یا علت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredResolvedBlocks.map((b) => {
                      const isDone = b.state === 'done';
                      const delta = (b.actualMinutes ?? 0) - b.targetMinutes;
                      return (
                        <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="px-4 py-3 text-xs font-bold">
                            {isDone ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                <ArrowRight className="h-3.5 w-3.5" />
                                موفقیت
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-300">
                                <ArrowLeft className="h-3.5 w-3.5" />
                                عدم تحقق برنامه
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {b.title}
                            </div>
                            {b.isUnplanned && (
                              <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                                خارج از برنامه
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                            {domainMap.get(b.domainId) ?? 'سایر'}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                            {formatJalaliDate(b.date)}
                          </td>
                          <td className="px-4 py-3 text-xs tabular-nums">
                            {isDone ? (
                              <div>
                                <span className="font-bold text-slate-900 dark:text-white">
                                  {(b.actualMinutes ?? 0).toLocaleString('fa-IR')} د واقعی
                                </span>
                                {!b.isUnplanned && (
                                  <span className="mr-1.5 text-slate-500 dark:text-slate-400">
                                    (هدف {b.targetMinutes.toLocaleString('fa-IR')} د
                                    {delta !== 0 &&
                                      ` · ${delta > 0 ? `+${delta.toLocaleString('fa-IR')}` : delta.toLocaleString('fa-IR')}`}
                                    )
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">
                                هدف: {b.targetMinutes.toLocaleString('fa-IR')} دقیقه
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {isDone ? (
                              <span className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                                تمرکز: {(b.focusScore ?? 0).toLocaleString('fa-IR')} از ۵
                              </span>
                            ) : (
                              <span className="text-rose-700 dark:text-rose-300">
                                {[b.missReasonTag, b.missReasonText].filter(Boolean).join(' — ') ||
                                  'ثبت بدون توضیح'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2: EMBEDDED JALALI HEATMAP CALENDAR */}
      <section aria-label="تقویم حرارتی عملکرد">
        <ChunkErrorBoundary
          sectionTitle="تقویم حرارتی عملکرد"
          resetKey={String(heatmapRetryNonce)}
          onRetry={() => setHeatmapRetryNonce((n) => n + 1)}
        >
          <Suspense
            fallback={
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 text-center text-xs text-slate-500 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-400">
                در حال بارگذاری تقویم حرارتی...
              </div>
            }
          >
            <LazyHeatmapCalendar
              db={db}
              onOpenMonitorForDate={onOpenMonitorForDate}
              embedded
            />
          </Suspense>
        </ChunkErrorBoundary>
      </section>

      {/* SECTION 3: FINANCIAL REPORT DETAILS */}
      <section className="space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
          <Wallet className="h-5 w-5" style={{ color: 'var(--app-active-icon-color)' }} />
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            ۰۳. جزئیات گزارش مالی، دسته‌بندی‌ها و ضروری در برابر اختیاری
          </h2>
        </div>

        {/* 4 Financial Summary Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
            <span className="text-xs text-slate-500 dark:text-slate-400">جمع درآمدهای بازه</span>
            <div className="mt-2 text-xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              {formatCurrency(totalIncomeRange)}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {rangeIncomes.length.toLocaleString('fa-IR')} تراکنش ورودی
            </p>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              جمع هزینه‌های متغیر بازه
            </span>
            <div className="mt-2 text-xl font-bold text-slate-900 tabular-nums dark:text-white">
              {formatCurrency(totalVariableRange)}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {rangeVariable.length.toLocaleString('fa-IR')} هزینه ثبت‌شده
            </p>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              وضعیت اقساط و تعهدات ثابت
            </span>
            <div className="mt-2 text-xl font-bold text-slate-900 tabular-nums dark:text-white">
              {formatCurrency(totalFixedPaid)}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              پرداخت‌شده · مانده: {formatCurrency(totalFixedPending)}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
            <span className="text-xs text-slate-500 dark:text-slate-400">خالص تراز بازه</span>
            <div
              className={`mt-2 text-xl font-bold tabular-nums ${
                netPeriodFlow >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatCurrency(netPeriodFlow)}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              تفاضل ورودی و خروجی‌های بازه
            </p>
          </div>
        </div>

        {/* Essential vs Discretionary + Category Chart */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Essential vs Discretionary Deep Comparison */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B] lg:col-span-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              مقایسه دقیق هزینه‌های ضروری در برابر اختیاری
            </h3>

            <div className="mt-4 h-3.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#0F172A]">
              {totalVariableRange > 0 && (
                <div className="flex h-full w-full">
                  <div
                    className="h-full bg-[var(--app-accent)]"
                    style={{
                      width: `${Math.round((essentialRange / totalVariableRange) * 100)}%`,
                    }}
                  />
                  <div
                    className="h-full bg-amber-500 dark:bg-amber-400"
                    style={{
                      width: `${Math.round((discretionaryRange / totalVariableRange) * 100)}%`,
                    }}
                  />
                </div>
              )}
            </div>

            <div className="mt-5 divide-y divide-[#E2E8F0] dark:divide-[#334155]">
              <div className="flex items-center justify-between py-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[var(--app-accent)]" />
                    <span>هزینه‌های ضروری</span>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {essentialCount.toLocaleString('fa-IR')} مورد · سهم{' '}
                    {formatPercent(essentialRange, totalVariableRange)}
                  </span>
                </div>
                <span className="text-base font-bold text-slate-900 tabular-nums dark:text-white">
                  {formatCurrency(essentialRange)}
                </span>
              </div>

              <div className="flex items-center justify-between py-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
                    <span>هزینه‌های اختیاری</span>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {discretionaryCount.toLocaleString('fa-IR')} مورد · سهم{' '}
                    {formatPercent(discretionaryRange, totalVariableRange)}
                  </span>
                </div>
                <span className="text-base font-bold text-slate-900 tabular-nums dark:text-white">
                  {formatCurrency(discretionaryRange)}
                </span>
              </div>
            </div>
          </div>

          {/* Category Breakdown Chart + Table */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B] lg:col-span-7">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              نمودار و جدول میزان و درصد هزینه در هر دسته‌بندی
            </h3>

            {categoryBreakdown.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                در این بازه زمانی هزینه متغیری ثبت نشده است.
              </p>
            ) : (
              <>
                {/* Visual Proportional Bar Chart */}
                <div className="mt-4 space-y-3">
                  {categoryBreakdown.map((cat) => {
                    const pct =
                      totalVariableRange > 0
                        ? Math.round((cat.total / totalVariableRange) * 100)
                        : 0;
                    return (
                      <div key={cat.category}>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {cat.category}
                          </span>
                          <span className="text-slate-600 tabular-nums dark:text-slate-300">
                            {formatCurrency(cat.total)} ({pct.toLocaleString('fa-IR')}٪)
                          </span>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#0F172A]">
                          <div
                            className="h-full rounded-full bg-[var(--app-accent)]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Detailed Category Table */}
                <div className="mt-6 overflow-x-auto border-t border-[#E2E8F0] pt-4 dark:border-[#334155]">
                  <table className="w-full text-right text-xs">
                    <thead className="text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="pb-2">دسته‌بندی</th>
                        <th className="pb-2">تعداد</th>
                        <th className="pb-2">ضروری</th>
                        <th className="pb-2">اختیاری</th>
                        <th className="pb-2 text-left">جمع و درصد</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#334155]">
                      {categoryBreakdown.map((cat) => (
                        <tr key={cat.category}>
                          <td className="py-2 font-semibold text-slate-900 dark:text-white">
                            {cat.category}
                          </td>
                          <td className="py-2 tabular-nums text-slate-600 dark:text-slate-300">
                            {cat.count.toLocaleString('fa-IR')}
                          </td>
                          <td className="py-2 tabular-nums text-violet-700 dark:text-violet-300">
                            {formatCurrency(cat.essential)}
                          </td>
                          <td className="py-2 tabular-nums text-amber-700 dark:text-amber-400">
                            {formatCurrency(cat.discretionary)}
                          </td>
                          <td className="py-2 text-left font-bold tabular-nums text-slate-900 dark:text-white">
                            {formatCurrency(cat.total)} (
                            {formatPercent(cat.total, totalVariableRange)})
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Fixed Commitments Status Table */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]">
          <div className="border-b border-[#E2E8F0] px-5 py-3.5 dark:border-[#334155]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              وضعیت اقساط و تعهدات ثابت ماهانه
            </h3>
          </div>
          {db.fixedCommitments.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              تعهد ثابتی ثبت نشده است.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs sm:text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F1F5F9]/70 text-xs font-semibold text-slate-600 dark:border-[#334155] dark:bg-[#1A2436] dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-2.5">عنوان</th>
                    <th className="px-4 py-2.5">دسته‌بندی</th>
                    <th className="px-4 py-2.5">روز سررسید</th>
                    <th className="px-4 py-2.5">وضعیت</th>
                    <th className="px-4 py-2.5 text-left">مبلغ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {db.fixedCommitments.map((c) => {
                    const alert = getCommitmentAlertState(c, todayISO);
                    return (
                      <tr key={c.id}>
                        <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                          {c.title}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                          {c.category}
                        </td>
                        <td className="px-4 py-2.5 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                          روز {c.dueDay.toLocaleString('fa-IR')} ماه
                        </td>
                        <td className="px-4 py-2.5 text-xs font-semibold">
                          <span
                            className={
                              alert.severity === 'paid'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : alert.severity === 'overdue'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {alert.label}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-left font-bold tabular-nums text-slate-900 dark:text-white">
                          {formatCurrency(c.amount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 4: GOALS & TASKS PROGRESS REPORT */}
      <section className="space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
          <ListChecks className="h-5 w-5" style={{ color: 'var(--app-active-icon-color)' }} />
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            ۰۴. وضعیت پیشرفت اهداف، مراحل اجرایی و زمان ثبت‌شده تسک‌ها
          </h2>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]">
          {db.tasks.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              هنوز هدف یا تسکی ثبت نشده است.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs sm:text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F1F5F9]/70 text-xs font-semibold text-slate-600 dark:border-[#334155] dark:bg-[#1A2436] dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-2.5">عنوان هدف / تسک</th>
                    <th className="px-4 py-2.5">حوزه</th>
                    <th className="px-4 py-2.5">پیشرفت مراحل</th>
                    <th className="px-4 py-2.5">هدف روزانه</th>
                    <th className="px-4 py-2.5">کل زمان واقعی</th>
                    <th className="px-4 py-2.5 text-left">آخرین فعالیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {db.tasks.map((task) => {
                    const taskSummary = computeTaskProgressAnalytics({
                      task,
                      taskTimeLogs: db.taskTimeLogs,
                      blocks: db.blocks,
                      selectedDate: referenceDate,
                    });
                    return (
                      <tr key={task.id}>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {task.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {task.status === 'completed'
                              ? 'تکمیل‌شده'
                              : task.status === 'in_progress'
                              ? 'در حال انجام'
                              : 'در انتظار'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {domainMap.get(task.domainId) ?? 'سایر'}
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums">
                          {taskSummary.milestoneStats.completionPercent !== null ? (
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {taskSummary.milestoneStats.completedCount.toLocaleString('fa-IR')} از{' '}
                              {taskSummary.milestoneStats.totalCount.toLocaleString('fa-IR')} (
                              {taskSummary.milestoneStats.completionPercent.toLocaleString('fa-IR')}٪)
                            </span>
                          ) : (
                            <span className="text-slate-400">اطلاعات کافی ثبت نشده</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {taskSummary.dailyTargetMinutes !== null
                            ? formatMinutesToPersian(taskSummary.dailyTargetMinutes)
                            : 'نامشخص'}
                        </td>
                        <td className="px-4 py-3 text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {taskSummary.totalActualMinutes > 0
                            ? formatMinutesToPersian(taskSummary.totalActualMinutes)
                            : 'اطلاعات کافی ثبت نشده'}
                        </td>
                        <td className="px-4 py-3 text-left text-xs text-slate-500 dark:text-slate-400">
                          {taskSummary.latestActivityDate
                            ? formatJalaliDate(taskSummary.latestActivityDate)
                            : 'اطلاعات کافی ثبت نشده'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
