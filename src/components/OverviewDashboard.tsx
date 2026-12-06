import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Clock,
  Eye,
  EyeOff,
  Layers,
  LayoutDashboard,
  Lightbulb,
  Target,
  Wallet,
} from 'lucide-react';
import { AppDatabase, FixedCommitment, NavTab } from '../types';
import { analyzeDatabaseOffline } from '../utils/assistantEngine';
import {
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

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  db,
  onNavigate,
  onMarkCommitmentPaid,
}) => {
  // Unified Financial Section defaults to HIDDEN ("پنهان") for privacy & decluttered UI
  const [isFinanceVisible, setIsFinanceVisible] = useState(false);

  // Tree branches open/close state
  const [treeOpen, setTreeOpen] = useState<{
    root: boolean;
    liquidity: boolean;
    commitments: boolean;
    necessity: boolean;
  }>({
    root: true,
    liquidity: true,
    commitments: true,
    necessity: true,
  });

  const today = getTodayISO();
  const domainMap = new Map(db.domains.map((d) => [d.id, d.name]));

  // Today's blocks metrics
  const todayBlocks = db.blocks.filter((b) => b.date === today);
  const doneToday = todayBlocks.filter((b) => b.state === 'done');
  const missedToday = todayBlocks.filter((b) => b.state === 'missed');
  const pendingToday = todayBlocks.filter((b) => b.state === 'pending');

  const focusScoresToday = doneToday
    .map((b) => b.focusScore)
    .filter((s): s is number => typeof s === 'number' && s > 0);
  const avgFocusToday =
    focusScoresToday.length > 0
      ? focusScoresToday.reduce((a, b) => a + b, 0) / focusScoresToday.length
      : 0;

  const targetMinutesToday = todayBlocks.reduce((sum, b) => sum + b.targetMinutes, 0);
  const actualMinutesToday = doneToday.reduce((sum, b) => sum + (b.actualMinutes ?? 0), 0);

  // Finance metrics
  const totalIncome = db.incomes.reduce((sum, i) => sum + i.amount, 0);
  const paidCommitmentsTotal = db.fixedCommitments
    .filter((c) => c.status === 'paid')
    .reduce((sum, c) => sum + c.amount, 0);
  const variableTotal = db.variableExpenses.reduce((sum, e) => sum + e.amount, 0);
  const cashBalance = totalIncome - paidCommitmentsTotal - variableTotal;

  const essentialTotal = db.variableExpenses
    .filter((e) => e.necessity === 'essential')
    .reduce((sum, e) => sum + e.amount, 0);
  const discretionaryTotal = db.variableExpenses
    .filter((e) => e.necessity === 'discretionary')
    .reduce((sum, e) => sum + e.amount, 0);
  const essentialPct =
    variableTotal > 0 ? Math.round((essentialTotal / variableTotal) * 100) : 0;
  const discretionaryPct = variableTotal > 0 ? 100 - essentialPct : 0;

  // Commitment alerts (overdue, due today, due within 5 days)
  const commitmentAlerts: Array<{
    commitment: FixedCommitment;
    severity: 'overdue' | 'due_today' | 'due_soon' | 'upcoming' | 'paid';
    label: string;
    daysDelta: number;
  }> = db.fixedCommitments
    .map((commitment) => ({
      commitment,
      ...getCommitmentAlertState(commitment, today),
    }))
    .filter(
      (item) =>
        item.severity === 'overdue' ||
        item.severity === 'due_today' ||
        item.severity === 'due_soon'
    )
    .sort((a, b) => a.daysDelta - b.daysDelta);

  const urgentTasks = db.tasks
    .filter((t) => t.status !== 'completed')
    .sort((a, b) => {
      const pWeight = { high: 0, medium: 1, low: 2 };
      if (pWeight[a.priority] !== pWeight[b.priority]) {
        return pWeight[a.priority] - pWeight[b.priority];
      }
      return a.dueDate.localeCompare(b.dueDate);
    })
    .slice(0, 5);

  const assistantHighlights = useMemo(() => analyzeDatabaseOffline(db).slice(0, 3), [db]);

  const toggleBranch = (key: keyof typeof treeOpen) => {
    setTreeOpen((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-8">
      {/* Page Intro + Primary Action */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)]">
              <LayoutDashboard
                className="h-5 w-5"
                style={{ color: 'var(--app-active-icon-color)' }}
              />
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              داشبورد مرکزی
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            نمای یکپارچه پایش امروز، تمرکز، پیام‌های دستیار هوشمند و وضعیت مالی (با کنترل نمایش)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('monitor')}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[var(--app-accent)] px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            <Layers className="h-4 w-4" />
            پایش برنامه امروز ({pendingToday.length.toLocaleString('fa-IR')} در صف)
          </button>
          <button
            type="button"
            onClick={() => onNavigate('schedule')}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <CalendarDays className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
            برنامه هفته
          </button>
        </div>
      </div>

      {/* 3 Primary Performance KPI Strip (Non-financial, always visible) */}
      <section aria-label="شاخص‌های کلیدی امروز">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {/* Success vs Unfulfilled Cards */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>وضعیت پایش امروز</span>
              <Target className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
            </div>
            <div className="mt-3 flex items-baseline gap-3 tabular-nums">
              <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <ArrowRight className="h-4 w-4" />
                <span className="text-2xl font-bold">
                  {doneToday.length.toLocaleString('fa-IR')}
                </span>
                <span className="text-xs font-medium">موفقیت</span>
              </div>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <div className="flex items-center gap-1 text-rose-600 dark:text-rose-300">
                <ArrowLeft className="h-4 w-4" />
                <span className="text-2xl font-bold">
                  {missedToday.length.toLocaleString('fa-IR')}
                </span>
                <span className="text-xs font-medium">عدم تحقق</span>
              </div>
            </div>
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {pendingToday.length.toLocaleString('fa-IR')} کارت در انتظار · کل{' '}
              {todayBlocks.length.toLocaleString('fa-IR')} برنامه
            </p>
          </div>

          {/* Average Focus Score */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>میانگین امتیاز تمرکز امروز</span>
              <CheckCircle2 className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
            </div>
            <div className="mt-3 flex items-baseline gap-2 tabular-nums">
              <span className="text-2xl font-bold text-slate-900 dark:text-white">
                {focusScoresToday.length > 0 ? formatScore(avgFocusToday) : '—'}
              </span>
              <span className="text-sm text-slate-500 dark:text-slate-400">از ۵</span>
            </div>
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              بر اساس {focusScoresToday.length.toLocaleString('fa-IR')} فعالیت موفق امروز
            </p>
          </div>

          {/* Target vs Actual Time */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>زمان هدف در برابر زمان واقعی</span>
              <Clock className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
            </div>
            <div className="mt-3 flex items-baseline gap-2 tabular-nums">
              <span className="text-2xl font-bold text-slate-900 dark:text-white">
                {actualMinutesToday.toLocaleString('fa-IR')}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                / {targetMinutesToday.toLocaleString('fa-IR')} دقیقه
              </span>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-[var(--app-accent)] transition-all"
                style={{
                  width: `${
                    targetMinutesToday > 0
                      ? Math.min(100, Math.round((actualMinutesToday / targetMinutesToday) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* UNIFIED, PRIVACY-TOGGLED & TREE-STRUCTURED FINANCIAL SECTION */}
      <section
        aria-label="بخش یکپارچه مالی"
        className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header Bar with Toggle Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Wallet className="h-5 w-5" style={{ color: 'var(--app-active-icon-color)' }} />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                بخش یکپارچه وضعیت مالی
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isFinanceVisible
                  ? 'نمای درختی و لایه‌لایه نقدینگی، اقساط سررسید و هزینه‌ها'
                  : 'مبالغ و جزئیات مالی برای حفظ حریم شخصی و خلوتی صفحه پنهان هستند'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {isFinanceVisible && (
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="text-xs font-medium text-[var(--app-accent)] hover:underline"
              >
                ورود به مدیریت مالی
              </button>
            )}

            <button
              type="button"
              role="switch"
              aria-checked={isFinanceVisible}
              onClick={() => setIsFinanceVisible((v) => !v)}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-bold transition-all ${
                isFinanceVisible
                  ? 'border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)] text-slate-900 dark:text-white'
                  : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {isFinanceVisible ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>پنهان کردن اطلاعات مالی</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>نمایش اطلاعات مالی</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Hierarchical Tree View (Rendered only when toggled ON) */}
        {isFinanceVisible && (
          <div className="border-t border-slate-200 px-5 py-5 dark:border-slate-800">
            {/* Root Tree Node */}
            <div>
              <button
                type="button"
                onClick={() => toggleBranch('root')}
                className="flex w-full items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2.5 text-right text-sm font-bold text-slate-900 hover:bg-slate-100 dark:bg-slate-800/60 dark:text-white dark:hover:bg-slate-800"
              >
                <span className="flex items-center gap-2">
                  {treeOpen.root ? (
                    <ChevronDown className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
                  ) : (
                    <ChevronLeft className="h-4 w-4 text-slate-400" />
                  )}
                  <span>وضعیت مالی کلی (شاخه اصلی)</span>
                </span>
                <span className="text-xs font-bold tabular-nums text-slate-700 dark:text-slate-300">
                  مانده نقدینگی: {formatCurrency(cashBalance)}
                </span>
              </button>

              {treeOpen.root && (
                <div className="mt-3 space-y-4 border-r border-slate-200 pr-4 mr-3 dark:border-slate-700">
                  {/* Branch 1: Liquidity & Cash Flow */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleBranch('liquidity')}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-right text-sm font-bold text-slate-800 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800/40"
                    >
                      <span className="flex items-center gap-2">
                        {treeOpen.liquidity ? (
                          <ChevronDown className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
                        ) : (
                          <ChevronLeft className="h-4 w-4 text-slate-400" />
                        )}
                        <span>۱. مانده نقدینگی و جریان ورودی/خروجی</span>
                      </span>
                      <span
                        className={`text-sm font-bold tabular-nums ${
                          cashBalance >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatCurrency(cashBalance)}
                      </span>
                    </button>

                    {treeOpen.liquidity && (
                      <div className="mt-1.5 space-y-1.5 border-r border-slate-200 pr-4 mr-3 text-xs dark:border-slate-700">
                        <div className="flex items-center justify-between py-1.5 text-slate-600 dark:text-slate-300">
                          <span>مجموع ورودی‌ها (درآمد ثبت‌شده)</span>
                          <span className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                            + {formatCurrency(totalIncome)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-1.5 text-slate-600 dark:text-slate-300">
                          <span>اقساط و تعهدات ثابت پرداخت‌شده</span>
                          <span className="font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                            - {formatCurrency(paidCommitmentsTotal)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-1.5 text-slate-600 dark:text-slate-300">
                          <span>مجموع هزینه‌های غیرثابت (متغیر)</span>
                          <span className="font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                            - {formatCurrency(variableTotal)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Branch 2: Fixed Commitments & Reminders */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleBranch('commitments')}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-right text-sm font-bold text-slate-800 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800/40"
                    >
                      <span className="flex items-center gap-2">
                        {treeOpen.commitments ? (
                          <ChevronDown className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
                        ) : (
                          <ChevronLeft className="h-4 w-4 text-slate-400" />
                        )}
                        <span>۲. اقساط و تعهدات نزدیک به سررسید یا معوق</span>
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                        {commitmentAlerts.length.toLocaleString('fa-IR')} مورد نیازمند توجه
                      </span>
                    </button>

                    {treeOpen.commitments && (
                      <div className="mt-1.5 space-y-2 border-r border-slate-200 pr-4 mr-3 dark:border-slate-700">
                        {commitmentAlerts.length === 0 ? (
                          <p className="py-2 text-xs text-slate-500 dark:text-slate-400">
                            هیچ قسط معوق یا نزدیک به سررسیدی در ۵ روز آینده وجود ندارد.
                          </p>
                        ) : (
                          commitmentAlerts.map(({ commitment, severity, label }) => (
                            <div
                              key={commitment.id}
                              className="flex flex-col justify-between gap-2 py-1.5 sm:flex-row sm:items-center"
                            >
                              <div className="text-xs">
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  {commitment.title}
                                </span>
                                <span className="mx-1.5 text-slate-400">·</span>
                                <span
                                  className={`font-semibold ${
                                    severity === 'overdue'
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {label}
                                </span>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                                  {formatCurrency(commitment.amount)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onMarkCommitmentPaid(commitment.id)}
                                  className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
                                >
                                  ثبت پرداخت
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {/* Branch 3: Essential vs Discretionary Breakdown */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleBranch('necessity')}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-right text-sm font-bold text-slate-800 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800/40"
                    >
                      <span className="flex items-center gap-2">
                        {treeOpen.necessity ? (
                          <ChevronDown className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
                        ) : (
                          <ChevronLeft className="h-4 w-4 text-slate-400" />
                        )}
                        <span>۳. تفکیک هزینه‌های ضروری و اختیاری</span>
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                        {formatPercent(essentialTotal, variableTotal)} ضروری /{' '}
                        {formatPercent(discretionaryTotal, variableTotal)} اختیاری
                      </span>
                    </button>

                    {treeOpen.necessity && (
                      <div className="mt-2 space-y-2.5 border-r border-slate-200 pr-4 mr-3 dark:border-slate-700">
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          {variableTotal > 0 && (
                            <div className="flex h-full w-full">
                              <div
                                className="h-full bg-blue-600 dark:bg-blue-500"
                                style={{ width: `${essentialPct}%` }}
                              />
                              <div
                                className="h-full bg-amber-500 dark:bg-amber-400"
                                style={{ width: `${discretionaryPct}%` }}
                              />
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-blue-700 dark:text-blue-400">
                            هزینه‌های ضروری ({formatPercent(essentialTotal, variableTotal)})
                          </span>
                          <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                            {formatCurrency(essentialTotal)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-amber-700 dark:text-amber-400">
                            هزینه‌های اختیاری ({formatPercent(discretionaryTotal, variableTotal)})
                          </span>
                          <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                            {formatCurrency(discretionaryTotal)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Bottom 2-Column Workspace: Offline Smart Assistant + Priority Tasks */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Offline Smart Assistant Summary */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                پیام‌های دستیار هوشمند آفلاین
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="text-xs font-medium text-[var(--app-accent)] hover:underline"
            >
              مشاهده همه تحلیل‌ها
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {assistantHighlights.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`font-bold ${
                        item.severity === 'alert'
                          ? 'text-rose-600 dark:text-rose-400'
                          : item.severity === 'warning'
                          ? 'text-amber-700 dark:text-amber-400'
                          : item.severity === 'positive'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-blue-700 dark:text-blue-400'
                      }`}
                    >
                      {item.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-bold text-slate-900 dark:text-white">{item.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{item.message}</p>
                </div>
                {item.actionTab && item.actionLabel && (
                  <button
                    type="button"
                    onClick={() => onNavigate(item.actionTab!)}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {item.actionLabel}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Priority Tasks & Deliverables */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              خروجی‌ها و تسک‌های اولویت‌دار
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-[var(--app-accent)] hover:underline"
            >
              همه وظایف
            </button>
          </div>

          {urgentTasks.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                همه وظایف تکمیل شده‌اند یا تسکی ثبت نشده است.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="mt-3 rounded-lg bg-[var(--app-accent)] px-3.5 py-2 text-xs font-medium text-white hover:opacity-90"
              >
                ثبت هدف یا تسک جدید
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {urgentTasks.map((task) => (
                <div key={task.id} className="px-5 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {task.title}
                    </h3>
                    <span
                      className={`shrink-0 text-xs font-medium ${
                        task.priority === 'high'
                          ? 'text-rose-600 dark:text-rose-400'
                          : task.priority === 'medium'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {task.priority === 'high'
                        ? 'اولویت بالا'
                        : task.priority === 'medium'
                        ? 'متوسط'
                        : 'پایین'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    خروجی: {task.deliverable}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{domainMap.get(task.domainId) ?? 'سایر'}</span>
                    <span aria-hidden="true">·</span>
                    <span>ددلاین: {formatJalaliShort(task.dueDate)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
            <div className="flex items-center justify-between">
              <span>مجموع زمان برنامه‌ریزی‌شده امروز:</span>
              <span className="font-semibold text-slate-900 tabular-nums dark:text-white">
                {formatMinutesToPersian(targetMinutesToday)}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
