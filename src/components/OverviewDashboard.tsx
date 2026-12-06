import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Layers,
  Target,
  Wallet,
} from 'lucide-react';
import { AppDatabase, FixedCommitment, NavTab } from '../types';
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

  return (
    <div className="space-y-8">
      {/* Page Intro + Primary Action */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            داشبورد وضعیت امروز
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            نمای یکپارچه عملکرد برنامه روزانه، تمرکز، زمان هدف و وضعیت مالی شخصی
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('planner')}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            <Layers className="h-4 w-4" />
            مدیریت کارت‌های امروز ({pendingToday.length.toLocaleString('fa-IR')} در صف)
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            مشاهده گزارش جامع
          </button>
        </div>
      </div>

      {/* 4 Primary KPI Strip */}
      <section aria-label="شاخص‌های کلیدی امروز">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* Right vs Left Thrown Cards */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>وضعیت کارت‌های امروز</span>
              <Target className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-3 flex items-baseline gap-4 tabular-nums">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <ArrowRight className="h-4 w-4" />
                <span className="text-2xl font-bold">
                  {doneToday.length.toLocaleString('fa-IR')}
                </span>
                <span className="text-xs font-medium">راست (سبز)</span>
              </div>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                <ArrowLeft className="h-4 w-4" />
                <span className="text-2xl font-bold">
                  {missedToday.length.toLocaleString('fa-IR')}
                </span>
                <span className="text-xs font-medium">چپ (قرمز)</span>
              </div>
            </div>
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {pendingToday.length.toLocaleString('fa-IR')} کارت در انتظار تصمیم · کل{' '}
              {todayBlocks.length.toLocaleString('fa-IR')} برنامه
            </p>
          </div>

          {/* Average Focus Score */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>میانگین امتیاز تمرکز امروز</span>
              <CheckCircle2 className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-3 flex items-baseline gap-2 tabular-nums">
              <span className="text-2xl font-bold text-slate-900 dark:text-white">
                {focusScoresToday.length > 0 ? formatScore(avgFocusToday) : '—'}
              </span>
              <span className="text-sm text-slate-500 dark:text-slate-400">از ۵</span>
            </div>
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              بر اساس {focusScoresToday.length.toLocaleString('fa-IR')} فعالیت تکمیل‌شده امروز
            </p>
          </div>

          {/* Target vs Actual Time */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>زمان هدف در برابر زمان واقعی</span>
              <Clock className="h-4 w-4 text-slate-400" />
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
                className="h-full rounded-full bg-blue-600 transition-all dark:bg-blue-500"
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

          {/* Liquidity / Cash Balance */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>مانده نقدینگی کل</span>
              <Wallet className="h-4 w-4 text-slate-400" />
            </div>
            <div
              className={`mt-3 text-2xl font-bold tabular-nums ${
                cashBalance >= 0
                  ? 'text-slate-900 dark:text-white'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatCurrency(cashBalance)}
            </div>
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              ورودی {formatCurrency(totalIncome)} · هزینه{' '}
              {formatCurrency(paidCommitmentsTotal + variableTotal)}
            </p>
          </div>
        </div>
      </section>

      {/* Main 2-Column Workspace Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Right Column (7 cols in RTL): Reminders & Essential vs Discretionary */}
        <div className="space-y-6 lg:col-span-7">
          {/* Commitment Alerts Card */}
          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <AlertTriangle
                  className={`h-4 w-4 ${
                    commitmentAlerts.length > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  یادآور اقساط و تعهدات ثابت
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                مدیریت مالی
              </button>
            </div>

            {commitmentAlerts.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  در حال حاضر هیچ قسط معوق یا نزدیک به سررسیدی وجود ندارد.
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  تعهدات ثابت تا ۵ روز آینده به صورت خودکار اینجا نمایش داده می‌شوند.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {commitmentAlerts.map(({ commitment, severity, label }) => (
                  <div
                    key={commitment.id}
                    className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {commitment.title}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{commitment.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          روز {commitment.dueDay.toLocaleString('fa-IR')} ماه
                        </span>
                        <span aria-hidden="true">·</span>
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
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <span className="text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                        {formatCurrency(commitment.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onMarkCommitmentPaid(commitment.id)}
                        className="whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-700"
                      >
                        ثبت پرداخت
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Essential vs Discretionary Ratio */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                نسبت هزینه‌های ضروری به اختیاری
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                مجموع متغیر: {formatCurrency(variableTotal)}
              </span>
            </div>

            <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              {variableTotal > 0 && (
                <div className="flex h-full w-full">
                  <div
                    className="h-full bg-blue-600 dark:bg-blue-500"
                    style={{ width: `${essentialPct}%` }}
                    title={`ضروری: ${essentialPct}٪`}
                  />
                  <div
                    className="h-full bg-amber-500 dark:bg-amber-400"
                    style={{ width: `${discretionaryPct}%` }}
                    title={`اختیاری: ${discretionaryPct}٪`}
                  />
                </div>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-600 dark:bg-blue-500" />
                  <span>هزینه‌های ضروری</span>
                </div>
                <div className="mt-1.5 text-base font-bold text-slate-900 tabular-nums dark:text-white">
                  {formatCurrency(essentialTotal)}
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {formatPercent(essentialTotal, variableTotal)} از کل متغیر
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span className="h-2.5 w-2.5 rounded-xs bg-amber-500 dark:bg-amber-400" />
                  <span>هزینه‌های اختیاری</span>
                </div>
                <div className="mt-1.5 text-base font-bold text-slate-900 tabular-nums dark:text-white">
                  {formatCurrency(discretionaryTotal)}
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {formatPercent(discretionaryTotal, variableTotal)} از کل متغیر
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Left Column (5 cols in RTL): Priority Tasks & Deliverables */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              خروجی‌ها و تسک‌های اولویت‌دار
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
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
                className="mt-3 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white dark:bg-blue-600"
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
                    <span aria-hidden="true">·</span>
                    <span>
                      {task.status === 'in_progress' ? 'در حال انجام' : 'در انتظار'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Quick time summary footer */}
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
