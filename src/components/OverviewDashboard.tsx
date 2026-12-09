import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  Clock,
  Eye,
  EyeOff,
  Play,
  Sparkles,
  Target,
  Wallet,
  Zap,
} from 'lucide-react';
import { AppDatabase, FixedCommitment, NavTab } from '../types';
import { analyzeDatabaseOffline } from '../utils/assistantEngine';
import {
  formatJalaliDate,
  formatJalaliShort,
  getCommitmentAlertState,
  getTodayISO,
} from '../utils/dateUtils';
import {
  formatCurrency,
  formatMinutesToPersian,
  formatPercent,
  formatScore,
} from '../utils/formatters';

interface OverviewDashboardProps {
  db: AppDatabase;
  onNavigate: (tab: NavTab) => void;
  onMarkCommitmentPaid: (id: string) => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = React.memo(({
  db,
  onNavigate,
  onMarkCommitmentPaid,
}) => {
  // Unified Financial Section defaults to HIDDEN ("پنهان") for privacy & decluttered UI
  const [isFinanceVisible, setIsFinanceVisible] = useState(false);

  // Tree branches open/close state
  const [treeOpen, setTreeOpen] = useState<{
    incomes: boolean;
    commitments: boolean;
    variable: boolean;
  }>({
    incomes: true,
    commitments: true,
    variable: false,
  });

  const today = getTodayISO();
  const domainMap = useMemo(
    () => new Map(db.domains.map((d) => [d.id, d.name])),
    [db.domains]
  );

  // Today's blocks metrics
  const {
    todayBlocks,
    doneToday,
    missedToday,
    pendingToday,
    focusScoresToday,
    avgFocusToday,
    targetMinutesToday,
    actualMinutesToday,
    timeProgressPct,
  } = useMemo(() => {
    const blocksToday = db.blocks.filter((b) => b.date === today);
    const done = blocksToday.filter((b) => b.state === 'done');
    const missed = blocksToday.filter((b) => b.state === 'missed');
    const pending = blocksToday.filter((b) => b.state === 'pending');

    const scores = done
      .map((b) => b.focusScore)
      .filter((s): s is number => typeof s === 'number' && s > 0);
    const avg =
      scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;

    const targetMins = blocksToday.reduce((sum, b) => sum + b.targetMinutes, 0);
    const actualMins = done.reduce((sum, b) => sum + (b.actualMinutes ?? 0), 0);
    const progressPct =
      targetMins > 0 ? Math.min(100, Math.round((actualMins / targetMins) * 100)) : 0;

    return {
      todayBlocks: blocksToday,
      doneToday: done,
      missedToday: missed,
      pendingToday: pending,
      focusScoresToday: scores,
      avgFocusToday: avg,
      targetMinutesToday: targetMins,
      actualMinutesToday: actualMins,
      timeProgressPct: progressPct,
    };
  }, [db.blocks, today]);

  // Finance metrics
  const {
    totalIncome,
    allCommitmentsTotal,
    variableTotal,
    cashBalance,
    essentialTotal,
    discretionaryTotal,
    essentialPct,
    discretionaryPct,
  } = useMemo(() => {
    const incTotal = db.incomes.reduce((sum, i) => sum + i.amount, 0);
    const paidCommitments = db.fixedCommitments
      .filter((c) => c.status === 'paid')
      .reduce((sum, c) => sum + c.amount, 0);
    const allCommitments = db.fixedCommitments.reduce((sum, c) => sum + c.amount, 0);
    const varTotal = db.variableExpenses.reduce((sum, e) => sum + e.amount, 0);
    const balance = incTotal - paidCommitments - varTotal;

    const essTotal = db.variableExpenses
      .filter((e) => e.necessity === 'essential')
      .reduce((sum, e) => sum + e.amount, 0);
    const discTotal = db.variableExpenses
      .filter((e) => e.necessity === 'discretionary')
      .reduce((sum, e) => sum + e.amount, 0);
    const essPct = varTotal > 0 ? Math.round((essTotal / varTotal) * 100) : 0;
    const discPct = varTotal > 0 ? 100 - essPct : 0;

    return {
      totalIncome: incTotal,
      allCommitmentsTotal: allCommitments,
      variableTotal: varTotal,
      cashBalance: balance,
      essentialTotal: essTotal,
      discretionaryTotal: discTotal,
      essentialPct: essPct,
      discretionaryPct: discPct,
    };
  }, [db.incomes, db.fixedCommitments, db.variableExpenses]);

  // Commitment alerts sorted by urgency
  const commitmentRows: Array<{
    commitment: FixedCommitment;
    severity: 'overdue' | 'due_today' | 'due_soon' | 'upcoming' | 'paid';
    label: string;
    daysDelta: number;
  }> = useMemo(
    () =>
      db.fixedCommitments
        .map((commitment) => ({
          commitment,
          ...getCommitmentAlertState(commitment, today),
        }))
        .sort((a, b) => a.daysDelta - b.daysDelta),
    [db.fixedCommitments, today]
  );

  const urgentTasks = useMemo(() => {
    const pWeight = { high: 0, medium: 1, low: 2 };
    return db.tasks
      .filter((t) => t.status !== 'completed')
      .sort((a, b) => {
        if (pWeight[a.priority] !== pWeight[b.priority]) {
          return pWeight[a.priority] - pWeight[b.priority];
        }
        return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
      })
      .slice(0, 4);
  }, [db.tasks]);

  const assistantHighlights = useMemo(() => analyzeDatabaseOffline(db).slice(0, 3), [db]);

  const toggleBranch = (key: keyof typeof treeOpen) => {
    setTreeOpen((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Modern Minimal Header */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[26px] font-bold leading-tight text-[#0F172A] text-balance dark:text-[#F1F5F9]">
            داشبورد مرکزی
          </h1>
          <p className="text-sm text-[#475569] text-pretty dark:text-[#94A3B8]">
            {formatJalaliDate(today, true)} · خلاصه تمرکز، پایش امروز و وضعیت مالی
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('monitor')}
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[var(--app-accent)] px-5 py-2 text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
          >
            <Play className="h-4 w-4 fill-current" />
            <span className="tabular-nums">
              پایش برنامه ({pendingToday.length.toLocaleString('fa-IR')} در صف)
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('schedule')}
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-semibold text-[#0F172A] transition-colors duration-150 hover:bg-[#F1F5F9] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#F1F5F9] dark:hover:bg-[#1A2436]"
          >
            <CalendarDays className="h-4 w-4 text-[#475569] dark:text-[#94A3B8]" />
            <span>برنامه هفته</span>
          </button>
        </div>
      </header>

      {/* Bento Row 1: 3 Modern KPI Cards */}
      <section aria-label="شاخص‌های امروز" className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-3">
        {/* KPI 1: Monitoring Status */}
        <article className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-6 dark:border-[#334155] dark:bg-[#1E293B]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
              پایش امروز
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#D1FAE5] text-[#064E3B]">
              <Target className="h-4 w-4" />
            </span>
          </div>
          <div className="flex items-baseline gap-3">
            <span className="font-mono-num text-[28px] font-semibold leading-tight text-[#047857] tabular-nums dark:text-[#6EE7B7]">
              {doneToday.length.toLocaleString('fa-IR')}{' '}
              <span className="font-sans text-xs font-semibold">موفقیت</span>
            </span>
            <span className="text-[#E2E8F0] dark:text-[#334155]" aria-hidden="true">
              /
            </span>
            <span className="font-mono-num text-[28px] font-semibold leading-tight text-[#B91C1C] tabular-nums dark:text-[#FCA5A5]">
              {missedToday.length.toLocaleString('fa-IR')}{' '}
              <span className="font-sans text-xs font-semibold">عدم تحقق</span>
            </span>
          </div>
          <span className="text-xs text-[#475569] tabular-nums dark:text-[#94A3B8]">
            {pendingToday.length.toLocaleString('fa-IR')} کارت در صف · کل{' '}
            {todayBlocks.length.toLocaleString('fa-IR')} برنامه
          </span>
        </article>

        {/* KPI 2: Focus Score (Vibrant Featured Bento Card) */}
        <article className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-[#EDE9FE] p-6 dark:border-[#334155] dark:bg-[#3730A3]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#4C1D95] dark:text-[#E0E7FF]">
              میانگین تمرکز
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#6D28D9] text-white dark:bg-[#A5B4FC] dark:text-[#1E1B4B]">
              <Zap className="h-4 w-4" />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono-num text-[28px] font-semibold leading-tight text-[#6D28D9] tabular-nums dark:text-[#A5B4FC]">
              {focusScoresToday.length > 0 ? formatScore(avgFocusToday) : '—'}
            </span>
            <span className="text-sm text-[#4C1D95] tabular-nums dark:text-[#E0E7FF]">از ۵</span>
          </div>
          <span className="text-xs text-[#4C1D95] tabular-nums dark:text-[#E0E7FF]">
            بر اساس {focusScoresToday.length.toLocaleString('fa-IR')} فعالیت موفق امروز
          </span>
        </article>

        {/* KPI 3: Target vs Actual Time */}
        <article className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-6 dark:border-[#334155] dark:bg-[#1E293B]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
              زمان واقعی / هدف
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FFEDD5] text-[#7C2D12]">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono-num text-[28px] font-semibold leading-tight text-[#0F172A] tabular-nums dark:text-[#F1F5F9]">
              {actualMinutesToday.toLocaleString('fa-IR')}
            </span>
            <span className="text-sm text-[#475569] tabular-nums dark:text-[#94A3B8]">
              / {targetMinutesToday.toLocaleString('fa-IR')} دقیقه
            </span>
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-[#FFEDD5]"
            role="progressbar"
            aria-valuenow={timeProgressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="پیشرفت زمان هدف"
          >
            <div
              className="h-full rounded-full bg-[#C2410C] transition-all"
              style={{ width: `${timeProgressPct}%` }}
            />
          </div>
        </article>
      </section>

      {/* Bento Row 2: Sleek Financial Privacy Strip + Collapsible Tree */}
      <section
        aria-label="وضعیت مالی یکپارچه"
        className="flex flex-col gap-4 rounded-2xl border border-[#E2E8F0] bg-[#D1FAE5] p-6 dark:border-[#334155] dark:bg-[#065F46]"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#047857] text-white dark:bg-[#6EE7B7] dark:text-[#022C22]">
              <Wallet className="h-5 w-5" />
            </span>
            <div className="flex flex-col gap-0.5">
              <h2 className="font-headline text-base font-bold text-[#064E3B] dark:text-[#D1FAE5]">
                وضعیت مالی یکپارچه
              </h2>
              <p className="text-xs text-[#064E3B]/90 dark:text-[#D1FAE5]/90">
                {isFinanceVisible
                  ? 'ساختار درختی درآمدها، تعهدات ثابت و هزینه‌های متغیر'
                  : 'مبالغ برای حفظ حریم شخصی پنهان هستند'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isFinanceVisible && (
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="rounded-full bg-white/80 px-3.5 py-2 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-white dark:bg-[#1E293B] dark:text-[#D1FAE5]"
              >
                ورود به مدیریت مالی
              </button>
            )}

            <button
              type="button"
              role="switch"
              aria-checked={isFinanceVisible}
              onClick={() => setIsFinanceVisible((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#047857] px-4 py-2 text-xs font-semibold text-white transition-opacity duration-150 hover:opacity-90 dark:bg-[#6EE7B7] dark:text-[#022C22]"
            >
              {isFinanceVisible ? (
                <>
                  <EyeOff className="h-4 w-4" />
                  <span>پنهان کردن اطلاعات مالی</span>
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4" />
                  <span>نمایش اطلاعات مالی</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Clean Expandable Financial Tree */}
        {isFinanceVisible && (
          <div className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
              <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                مانده نقدینگی و تراز خالص
              </span>
              <span
                className={`font-mono-num text-sm font-semibold tabular-nums ${
                  cashBalance >= 0
                    ? 'text-[#047857] dark:text-[#6EE7B7]'
                    : 'text-[#B91C1C] dark:text-[#FCA5A5]'
                }`}
              >
                {cashBalance >= 0 ? '+' : ''}
                {formatCurrency(cashBalance)}
              </span>
            </div>

            {/* Branch 1: Incomes */}
            <div>
              <button
                type="button"
                onClick={() => toggleBranch('incomes')}
                aria-expanded={treeOpen.incomes}
                className="flex w-full items-center justify-between py-1.5 text-[#0F172A] dark:text-[#F1F5F9]"
              >
                <span className="flex items-center gap-2">
                  {treeOpen.incomes ? (
                    <ChevronDown className="h-4 w-4 text-[#475569] dark:text-[#94A3B8]" />
                  ) : (
                    <ChevronLeft className="h-4 w-4 text-[#475569] dark:text-[#94A3B8]" />
                  )}
                  <span className="text-xs font-semibold">درآمدهای ثبت‌شده</span>
                </span>
                <span className="font-mono-num text-xs font-semibold text-[#047857] tabular-nums dark:text-[#6EE7B7]">
                  +{formatCurrency(totalIncome)}
                </span>
              </button>

              {treeOpen.incomes && (
                <div className="flex flex-col gap-1 pr-6 pt-1.5">
                  {db.incomes.length === 0 ? (
                    <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
                      درآمدی ثبت نشده است.
                    </span>
                  ) : (
                    db.incomes.map((inc) => (
                      <div key={inc.id} className="flex items-center justify-between py-1">
                        <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
                          {inc.source}
                        </span>
                        <span className="font-mono-num text-xs font-medium text-[#0F172A] tabular-nums dark:text-[#F1F5F9]">
                          {formatCurrency(inc.amount)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Branch 2: Fixed Commitments & Reminders */}
            <div className="border-t border-[#E2E8F0] pt-3 dark:border-[#334155]">
              <button
                type="button"
                onClick={() => toggleBranch('commitments')}
                aria-expanded={treeOpen.commitments}
                className="flex w-full items-center justify-between py-1.5 text-[#0F172A] dark:text-[#F1F5F9]"
              >
                <span className="flex items-center gap-2">
                  {treeOpen.commitments ? (
                    <ChevronDown className="h-4 w-4 text-[#475569] dark:text-[#94A3B8]" />
                  ) : (
                    <ChevronLeft className="h-4 w-4 text-[#475569] dark:text-[#94A3B8]" />
                  )}
                  <span className="text-xs font-semibold">هزینه‌های ثابت و یادآور اقساط</span>
                </span>
                <span className="font-mono-num text-xs font-semibold text-[#B91C1C] tabular-nums dark:text-[#FCA5A5]">
                  -{formatCurrency(allCommitmentsTotal)}
                </span>
              </button>

              {treeOpen.commitments && (
                <div className="flex flex-col gap-1.5 pr-6 pt-1.5">
                  {commitmentRows.length === 0 ? (
                    <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
                      تعهد ثابتی ثبت نشده است.
                    </span>
                  ) : (
                    commitmentRows.map(({ commitment, severity, label }) => {
                      const isUrgent =
                        severity === 'overdue' ||
                        severity === 'due_today' ||
                        severity === 'due_soon';
                      return (
                        <div
                          key={commitment.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-1"
                        >
                          <div className="flex items-center gap-2 text-xs">
                            <span
                              className={
                                isUrgent
                                  ? 'font-medium text-[#B91C1C] dark:text-[#FCA5A5]'
                                  : 'text-[#475569] dark:text-[#94A3B8]'
                              }
                            >
                              {commitment.title} ({label})
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`font-mono-num text-xs font-medium tabular-nums ${
                                isUrgent
                                  ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                                  : 'text-[#0F172A] dark:text-[#F1F5F9]'
                              }`}
                            >
                              {formatCurrency(commitment.amount)}
                            </span>
                            {commitment.status !== 'paid' && (
                              <button
                                type="button"
                                onClick={() => onMarkCommitmentPaid(commitment.id)}
                                className="rounded-full bg-[#047857] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:opacity-90 dark:bg-[#6EE7B7] dark:text-[#022C22]"
                              >
                                ثبت پرداخت
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Branch 3: Variable Expenses (Essential vs Discretionary) */}
            <div className="border-t border-[#E2E8F0] pt-3 dark:border-[#334155]">
              <button
                type="button"
                onClick={() => toggleBranch('variable')}
                aria-expanded={treeOpen.variable}
                className="flex w-full items-center justify-between py-1.5 text-[#0F172A] dark:text-[#F1F5F9]"
              >
                <span className="flex items-center gap-2">
                  {treeOpen.variable ? (
                    <ChevronDown className="h-4 w-4 text-[#475569] dark:text-[#94A3B8]" />
                  ) : (
                    <ChevronLeft className="h-4 w-4 text-[#475569] dark:text-[#94A3B8]" />
                  )}
                  <span className="text-xs font-semibold">هزینه‌های متغیر (ضروری و اختیاری)</span>
                </span>
                <span className="font-mono-num text-xs font-semibold text-[#0F172A] tabular-nums dark:text-[#F1F5F9]">
                  -{formatCurrency(variableTotal)}
                </span>
              </button>

              {treeOpen.variable && (
                <div className="flex flex-col gap-2 pr-6 pt-2">
                  {variableTotal > 0 && (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9] dark:bg-[#1A2436]">
                      <div className="flex h-full w-full">
                        <div
                          className="h-full bg-[#0369A1]"
                          style={{ width: `${essentialPct}%` }}
                        />
                        <div
                          className="h-full bg-[#C2410C]"
                          style={{ width: `${discretionaryPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between py-1">
                    <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
                      ضروری ({formatPercent(essentialTotal, variableTotal)})
                    </span>
                    <span className="font-mono-num text-xs font-medium text-[#0F172A] tabular-nums dark:text-[#F1F5F9]">
                      {formatCurrency(essentialTotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
                      اختیاری ({formatPercent(discretionaryTotal, variableTotal)})
                    </span>
                    <span className="font-mono-num text-xs font-medium text-[#0F172A] tabular-nums dark:text-[#F1F5F9]">
                      {formatCurrency(discretionaryTotal)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Bento Row 3: Two Clean Bento Panels (Divide-y Rows) */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {/* Right Panel (7 cols): Offline Smart Assistant */}
        <section
          aria-label="دستیار هوشمند آفلاین"
          className="flex flex-col gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-6 lg:col-span-7 dark:border-[#334155] dark:bg-[#1E293B]"
        >
          <header className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EDE9FE] text-[#6D28D9] dark:bg-[#3730A3] dark:text-[#A5B4FC]">
                <Sparkles className="h-4 w-4" />
              </span>
              <h2 className="font-headline text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                پیام‌های دستیار هوشمند آفلاین
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="text-xs font-semibold text-[#6D28D9] hover:underline dark:text-[#A5B4FC]"
            >
              همه تحلیل‌ها
            </button>
          </header>

          <div className="divide-y divide-[#E2E8F0] dark:divide-[#334155]">
            {assistantHighlights.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm">
                    <span
                      className={`text-xs font-semibold ${
                        item.severity === 'alert'
                          ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                          : item.severity === 'warning'
                          ? 'text-[#C2410C] dark:text-[#FDBA74]'
                          : item.severity === 'positive'
                          ? 'text-[#047857] dark:text-[#6EE7B7]'
                          : 'text-[#6D28D9] dark:text-[#A5B4FC]'
                      }`}
                    >
                      {item.category}
                    </span>
                    <span className="text-[#CBD5E1] dark:text-[#475569]" aria-hidden="true">
                      ·
                    </span>
                    <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                      {item.title}
                    </h3>
                  </div>
                  <p className="text-xs text-[#475569] text-pretty dark:text-[#94A3B8]">
                    {item.message}
                  </p>
                </div>
                {item.actionTab && item.actionLabel && (
                  <button
                    type="button"
                    onClick={() => onNavigate(item.actionTab!)}
                    className="shrink-0 whitespace-nowrap rounded-full bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition-colors duration-150 hover:bg-[#E2E8F0] dark:bg-[#1A2436] dark:text-[#F1F5F9] dark:hover:bg-[#263349]"
                  >
                    {item.actionLabel}
                  </button>
                )}
              </article>
            ))}
          </div>
        </section>

        {/* Left Panel (5 cols): Priority Deliverables */}
        <section
          aria-label="خروجی‌ها و تسک‌های اولویت‌دار"
          className="flex flex-col gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-6 lg:col-span-5 dark:border-[#334155] dark:bg-[#1E293B]"
        >
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
              خروجی‌های اولویت‌دار
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-semibold text-[#6D28D9] hover:underline dark:text-[#A5B4FC]"
            >
              همه وظایف
            </button>
          </header>

          {urgentTasks.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm font-medium text-[#475569] dark:text-[#94A3B8]">
                همه وظایف تکمیل شده‌اند یا تسکی ثبت نشده است.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="mt-3 rounded-full bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                ثبت هدف یا تسک جدید
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#334155]">
              {urgentTasks.map((task) => (
                <article
                  key={task.id}
                  className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                      {task.title}
                    </h3>
                    <span
                      className={`shrink-0 text-[11px] font-semibold ${
                        task.priority === 'high'
                          ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                          : task.priority === 'medium'
                          ? 'text-[#C2410C] dark:text-[#FDBA74]'
                          : 'text-[#475569] dark:text-[#94A3B8]'
                      }`}
                    >
                      {task.priority === 'high'
                        ? 'بالا'
                        : task.priority === 'medium'
                        ? 'متوسط'
                        : 'پایین'}
                    </span>
                  </div>
                  <p className="text-xs text-[#475569] text-pretty dark:text-[#94A3B8]">
                    خروجی: {task.deliverable}
                  </p>
                  <div className="flex items-center gap-2 text-[11px] text-[#475569] tabular-nums dark:text-[#94A3B8]">
                    <span className="font-semibold text-[#0369A1] dark:text-[#7DD3FC]">
                      {domainMap.get(task.domainId) ?? 'سایر'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{task.dueDate ? formatJalaliShort(task.dueDate) : 'بدون تاریخ'}</span>
                  </div>
                </article>
              ))}
            </div>
          )}

          <footer className="flex items-center justify-between border-t border-[#E2E8F0] pt-3 text-xs dark:border-[#334155]">
            <span className="text-[#475569] dark:text-[#94A3B8]">برنامه‌ریزی‌شده امروز:</span>
            <span className="font-semibold text-[#0F172A] tabular-nums dark:text-[#F1F5F9]">
              {formatMinutesToPersian(targetMinutesToday)}
            </span>
          </footer>
        </section>
      </div>
    </div>
  );
});
