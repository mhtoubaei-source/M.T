import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  ListChecks,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  DailyBlock,
  DomainCategory,
  TaskItem,
  TaskMilestone,
  TaskMilestoneStatus,
  TaskStatus,
  TaskTimeLog,
} from '../types';
import {
  computeDurationMinutes,
  formatJalaliDate,
  getTodayISO,
  isValidISODate,
} from '../utils/dateUtils';
import { formatMinutesToPersian, generateId } from '../utils/formatters';
import {
  computeTaskProgressAnalytics,
  validateNewTimeLog,
} from '../utils/taskProgressAnalytics';

interface TaskDetailViewProps {
  task: TaskItem;
  domains: DomainCategory[];
  blocks: DailyBlock[];
  taskTimeLogs: TaskTimeLog[];
  onBack: () => void;
  onSaveTask: (task: TaskItem) => void;
  onEditTaskMeta: (task: TaskItem) => void;
  onScheduleTask: (task: TaskItem) => void;
  onSaveTimeLog: (log: TaskTimeLog) => void;
  onDeleteTimeLog: (logId: string) => void;
  onOpenMonitorForDate?: (isoDate: string) => void;
}

const MILESTONE_STATUS_LABELS: Record<TaskMilestoneStatus, string> = {
  not_started: 'انجام نشده',
  in_progress: 'در حال انجام',
  completed: 'انجام شده',
};

const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'در انتظار',
  in_progress: 'در حال انجام',
  completed: 'تکمیل‌شده',
};

function getBlockStatusBadge(block: DailyBlock): {
  label: string;
  className: string;
} {
  if (block.outcome === 'replaced') {
    return {
      label: 'جایگزین‌شده',
      className:
        'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900/60',
    };
  }
  if (block.outcome === 'incomplete') {
    return {
      label: 'انجام ناقص',
      className:
        'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60',
    };
  }
  if (block.state === 'done') {
    return {
      label: 'انجام‌شده',
      className:
        'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60',
    };
  }
  if (block.state === 'missed') {
    return {
      label: 'عدم تحقق',
      className:
        'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60',
    };
  }
  return {
    label: 'در صف اجرا',
    className:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };
}

export const TaskDetailView: React.FC<TaskDetailViewProps> = ({
  task,
  domains,
  blocks,
  taskTimeLogs,
  onBack,
  onSaveTask,
  onEditTaskMeta,
  onScheduleTask,
  onSaveTimeLog,
  onDeleteTimeLog,
  onOpenMonitorForDate,
}) => {
  const todayISO = getTodayISO();
  const [selectedDate, setSelectedDate] = useState<string>(todayISO);

  // Daily Target editor state
  const [editingDailyTarget, setEditingDailyTarget] = useState(false);
  const [dailyTargetInput, setDailyTargetInput] = useState<string>(
    task.dailyTargetMinutes ? String(task.dailyTargetMinutes) : ''
  );
  const [dailyTargetError, setDailyTargetError] = useState<string | null>(null);

  // Milestone form state
  const [showMilestoneForm, setShowMilestoneForm] = useState(false);
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null);
  const [msTitle, setMsTitle] = useState('');
  const [msDescription, setMsDescription] = useState('');
  const [msTargetDate, setMsTargetDate] = useState('');
  const [msStatus, setMsStatus] = useState<TaskMilestoneStatus>('not_started');
  const [msNotes, setMsNotes] = useState('');
  const [msError, setMsError] = useState<string | null>(null);
  const [confirmDeleteMilestoneId, setConfirmDeleteMilestoneId] = useState<string | null>(null);

  // Time log form state
  const [showLogForm, setShowLogForm] = useState(false);
  const [editingLog, setEditingLog] = useState<TaskTimeLog | null>(null);
  const [logDate, setLogDate] = useState<string>(todayISO);
  const [logTitle, setLogTitle] = useState('');
  const [logStartTime, setLogStartTime] = useState('09:00');
  const [logEndTime, setLogEndTime] = useState('10:00');
  const [logMilestoneId, setLogMilestoneId] = useState<string>('');
  const [logNotes, setLogNotes] = useState('');
  const [logError, setLogError] = useState<string | null>(null);
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState<string | null>(null);

  const domainMap = useMemo(() => new Map(domains.map((d) => [d.id, d])), [domains]);
  const domain = domainMap.get(task.domainId);

  const analytics = useMemo(
    () =>
      computeTaskProgressAnalytics({
        task,
        taskTimeLogs,
        blocks,
        selectedDate,
      }),
    [task, taskTimeLogs, blocks, selectedDate]
  );

  const milestoneTitleMap = useMemo(
    () => new Map(analytics.milestones.map((m) => [m.id, m.title])),
    [analytics.milestones]
  );

  const livePreviewDuration = useMemo(
    () => computeDurationMinutes(logStartTime, logEndTime),
    [logStartTime, logEndTime]
  );

  const allMilestonesCompleted =
    analytics.milestoneStats.totalCount > 0 &&
    analytics.milestoneStats.completedCount === analytics.milestoneStats.totalCount;

  // --- Handlers: Task Status & Daily Target ---
  const handleStatusChange = (nextStatus: TaskStatus) => {
    onSaveTask({ ...task, status: nextStatus });
  };

  const handleSaveDailyTarget = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = dailyTargetInput.trim();
    if (!trimmed) {
      onSaveTask({ ...task, dailyTargetMinutes: undefined });
      setDailyTargetError(null);
      setEditingDailyTarget(false);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 1440) {
      setDailyTargetError('هدف زمانی روزانه باید عددی بین ۱ تا ۱۴۴۰ دقیقه باشد.');
      return;
    }
    onSaveTask({ ...task, dailyTargetMinutes: Math.round(parsed) });
    setDailyTargetError(null);
    setEditingDailyTarget(false);
  };

  const handleClearDailyTarget = () => {
    setDailyTargetInput('');
    setDailyTargetError(null);
    onSaveTask({ ...task, dailyTargetMinutes: undefined });
    setEditingDailyTarget(false);
  };

  // --- Handlers: Milestones ---
  const openNewMilestoneForm = () => {
    setMsError(null);
    setEditingMilestoneId(null);
    setMsTitle('');
    setMsDescription('');
    setMsTargetDate('');
    setMsStatus('not_started');
    setMsNotes('');
    setShowMilestoneForm(true);
  };

  const openEditMilestoneForm = (m: TaskMilestone) => {
    setMsError(null);
    setEditingMilestoneId(m.id);
    setMsTitle(m.title);
    setMsDescription(m.description ?? '');
    setMsTargetDate(m.targetDate ?? '');
    setMsStatus(m.status);
    setMsNotes(m.notes ?? '');
    setShowMilestoneForm(true);
  };

  const saveMilestonesList = (nextMilestones: TaskMilestone[]) => {
    const reindexed = nextMilestones.map((m, index) => ({ ...m, order: index }));
    onSaveTask({ ...task, milestones: reindexed });
  };

  const handleMilestoneSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = msTitle.trim();
    if (!cleanTitle) {
      setMsError('عنوان مرحله نباید خالی باشد.');
      return;
    }
    const cleanTargetDate = msTargetDate.trim();
    if (cleanTargetDate !== '' && !isValidISODate(cleanTargetDate)) {
      setMsError('تاریخ هدف واردشده معتبر نیست.');
      return;
    }

    const current = analytics.milestones;
    if (editingMilestoneId) {
      const updated = current.map((m) =>
        m.id === editingMilestoneId
          ? {
              ...m,
              title: cleanTitle,
              description: msDescription.trim() || undefined,
              targetDate: cleanTargetDate || undefined,
              status: msStatus,
              completedAt:
                msStatus === 'completed'
                  ? m.completedAt || getTodayISO()
                  : undefined,
              notes: msNotes.trim() || undefined,
            }
          : m
      );
      saveMilestonesList(updated);
    } else {
      const newMs: TaskMilestone = {
        id: generateId('ms'),
        title: cleanTitle,
        description: msDescription.trim() || undefined,
        order: current.length,
        targetDate: cleanTargetDate || undefined,
        status: msStatus,
        completedAt: msStatus === 'completed' ? getTodayISO() : undefined,
        notes: msNotes.trim() || undefined,
      };
      saveMilestonesList([...current, newMs]);
    }

    setMsError(null);
    setShowMilestoneForm(false);
    setEditingMilestoneId(null);
  };

  const handleToggleMilestoneCompleted = (m: TaskMilestone) => {
    const nextStatus: TaskMilestoneStatus =
      m.status === 'completed' ? 'in_progress' : 'completed';
    const updated = analytics.milestones.map((item) =>
      item.id === m.id
        ? {
            ...item,
            status: nextStatus,
            completedAt: nextStatus === 'completed' ? getTodayISO() : undefined,
          }
        : item
    );
    saveMilestonesList(updated);
  };

  const handleChangeMilestoneStatus = (m: TaskMilestone, status: TaskMilestoneStatus) => {
    const updated = analytics.milestones.map((item) =>
      item.id === m.id
        ? {
            ...item,
            status,
            completedAt:
              status === 'completed' ? item.completedAt || getTodayISO() : undefined,
          }
        : item
    );
    saveMilestonesList(updated);
  };

  const handleMoveMilestone = (index: number, direction: -1 | 1) => {
    const list = [...analytics.milestones];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const temp = list[index];
    list[index] = list[targetIdx];
    list[targetIdx] = temp;
    saveMilestonesList(list);
  };

  const handleConfirmDeleteMilestone = (milestoneId: string) => {
    const filtered = analytics.milestones.filter((m) => m.id !== milestoneId);
    saveMilestonesList(filtered);
    setConfirmDeleteMilestoneId(null);
  };

  // --- Handlers: Time & Activity Logs ---
  const openNewLogForm = (preselectedMilestoneId = '') => {
    setLogError(null);
    setEditingLog(null);
    setLogDate(selectedDate);
    setLogTitle('');
    setLogStartTime('09:00');
    setLogEndTime('10:00');
    setLogMilestoneId(preselectedMilestoneId);
    setLogNotes('');
    setShowLogForm(true);
  };

  const openEditLogForm = (log: TaskTimeLog) => {
    setLogError(null);
    setEditingLog(log);
    setLogDate(log.date);
    setLogTitle(log.title);
    setLogStartTime(log.startTime);
    setLogEndTime(log.endTime);
    setLogMilestoneId(log.milestoneId ?? '');
    setLogNotes(log.notes ?? '');
    setShowLogForm(true);
  };

  const handleTimeLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateNewTimeLog({
      taskId: task.id,
      date: logDate,
      title: logTitle,
      startTime: logStartTime,
      endTime: logEndTime,
      existingLogs: analytics.logs,
      editingLogId: editingLog?.id,
    });

    if (!check.valid || check.durationMinutes === null) {
      setLogError(check.error ?? 'اطلاعات گزارش زمان معتبر نیست.');
      return;
    }

    const logItem: TaskTimeLog = {
      id: editingLog ? editingLog.id : generateId('tlog'),
      taskId: task.id,
      milestoneId: logMilestoneId || undefined,
      linkedBlockId: editingLog?.linkedBlockId,
      source: editingLog?.source ?? 'manual',
      date: logDate.trim(),
      title: logTitle.trim(),
      startTime: check.normalizedStart,
      endTime: check.normalizedEnd,
      durationMinutes: check.durationMinutes,
      notes: logNotes.trim() || undefined,
      createdAt: editingLog?.createdAt ?? getTodayISO(),
    };

    onSaveTimeLog(logItem);
    setLogError(null);
    setShowLogForm(false);
    setEditingLog(null);
  };

  const handleConfirmDeleteLog = (logId: string) => {
    onDeleteTimeLog(logId);
    setConfirmDeleteLogId(null);
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Top Back Bar & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-200 dark:hover:bg-[#1A2436]"
        >
          <ArrowRight className="h-4 w-4" />
          بازگشت به فهرست
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onScheduleTask(task)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-200 dark:hover:bg-[#1A2436]"
          >
            <CalendarPlus
              className="h-4 w-4"
              style={{ color: 'var(--app-active-icon-color)' }}
            />
            ارسال هوشمند به برنامه روزانه
          </button>

          <button
            type="button"
            onClick={() => onEditTaskMeta(task)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            <Edit3 className="h-3.5 w-3.5" />
            ویرایش مشخصات تسک
          </button>
        </div>
      </div>

      {/* Section 1: Goal / Task Summary Header */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-[#334155] dark:bg-[#1E293B]">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)] px-2.5 py-1 text-xs font-bold text-[var(--app-active-icon-color)]">
                {domain?.name ?? 'سایر'}
              </span>
              <span
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  task.priority === 'high'
                    ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                    : task.priority === 'medium'
                    ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                اولویت{' '}
                {task.priority === 'high'
                  ? 'بالا'
                  : task.priority === 'medium'
                  ? 'متوسط'
                  : 'پایین'}
              </span>
            </div>

            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl dark:text-white">
              {task.title}
            </h1>

            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              خروجی مشخص (Deliverable): {task.deliverable}
            </p>

            {task.notes && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                یادداشت: {task.notes}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2.5 sm:items-end shrink-0">
            <div className="flex items-center gap-2">
              <label
                htmlFor="task-detail-status"
                className="text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                وضعیت فعلی:
              </label>
              <select
                id="task-detail-status"
                value={task.status}
                onChange={(e) => handleStatusChange(e.target.value as TaskStatus)}
                className="rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] px-3 py-1.5 text-xs font-bold text-slate-800 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
              >
                <option value="pending">در انتظار</option>
                <option value="in_progress">در حال انجام</option>
                <option value="completed">تکمیل‌شده</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              <span>
                تاریخ ایجاد:{' '}
                <strong className="text-slate-700 dark:text-slate-300">
                  {task.createdAt ? formatJalaliDate(task.createdAt) : 'نامشخص'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                ددلاین:{' '}
                <strong className="text-slate-700 dark:text-slate-300">
                  {task.dueDate ? formatJalaliDate(task.dueDate) : 'بدون تاریخ'}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Dual Progress Bars: Milestone % and Daily Target % */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[#E2E8F0] pt-4 md:grid-cols-2 dark:border-[#334155]">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                پیشرفت مراحل اجرایی
              </span>
              <span className="font-bold text-slate-900 tabular-nums dark:text-white">
                {analytics.milestoneStats.completionPercent !== null
                  ? `${analytics.milestoneStats.completedCount.toLocaleString('fa-IR')} از ${analytics.milestoneStats.totalCount.toLocaleString('fa-IR')} مرحله (${analytics.milestoneStats.completionPercent.toLocaleString('fa-IR')}٪)`
                  : 'اطلاعات کافی ثبت نشده'}
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#0F172A]">
              <div
                className="h-full rounded-full bg-[var(--app-accent)] transition-all"
                style={{
                  width: `${analytics.milestoneStats.completionPercent ?? 0}%`,
                }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                تحقق هدف زمانی ({formatJalaliDate(selectedDate)})
              </span>
              <span className="font-bold text-slate-900 tabular-nums dark:text-white">
                {analytics.dailyTargetMinutes !== null
                  ? `${formatMinutesToPersian(analytics.selectedDateActualMinutes)} از ${formatMinutesToPersian(analytics.dailyTargetMinutes)} (${(analytics.selectedDateAchievementPercent ?? 0).toLocaleString('fa-IR')}٪)`
                  : 'نامشخص'}
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#0F172A]">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{
                  width: `${Math.min(100, analytics.selectedDateAchievementPercent ?? 0)}%`,
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Overall Progress Dashboard (9 Real Indicators) */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B]">
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
          <BarChart3 className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            داشبورد خلاصه پیشرفت واقعی هدف
          </h2>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#334155] dark:bg-[#0F172A]">
            <span className="text-xs text-slate-500 dark:text-slate-400">تعداد کل مراحل</span>
            <div className="mt-1 text-base font-bold text-slate-900 tabular-nums dark:text-white">
              {analytics.milestoneStats.totalCount > 0
                ? `${analytics.milestoneStats.totalCount.toLocaleString('fa-IR')} مرحله`
                : 'اطلاعات کافی ثبت نشده'}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#334155] dark:bg-[#0F172A]">
            <span className="text-xs text-slate-500 dark:text-slate-400">مراحل انجام‌شده</span>
            <div className="mt-1 text-base font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              {analytics.milestoneStats.totalCount > 0
                ? `${analytics.milestoneStats.completedCount.toLocaleString('fa-IR')} مرحله`
                : 'اطلاعات کافی ثبت نشده'}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#334155] dark:bg-[#0F172A]">
            <span className="text-xs text-slate-500 dark:text-slate-400">درصد پیشرفت مراحل</span>
            <div className="mt-1 text-base font-bold text-slate-900 tabular-nums dark:text-white">
              {analytics.milestoneStats.completionPercent !== null
                ? `${analytics.milestoneStats.completionPercent.toLocaleString('fa-IR')}٪`
                : 'اطلاعات کافی ثبت نشده'}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#334155] dark:bg-[#0F172A]">
            <span className="text-xs text-slate-500 dark:text-slate-400">کل زمان صرف‌شده واقعی</span>
            <div className="mt-1 text-base font-bold text-slate-900 tabular-nums dark:text-white">
              {analytics.totalActualMinutes > 0
                ? formatMinutesToPersian(analytics.totalActualMinutes)
                : 'اطلاعات کافی ثبت نشده'}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#334155] dark:bg-[#0F172A]">
            <span className="text-xs text-slate-500 dark:text-slate-400">هدف زمانی روزانه</span>
            <div className="mt-1 text-base font-bold text-slate-900 tabular-nums dark:text-white">
              {analytics.dailyTargetMinutes !== null
                ? formatMinutesToPersian(analytics.dailyTargetMinutes)
                : 'نامشخص'}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#334155] dark:bg-[#0F172A]">
            <span className="text-xs text-slate-500 dark:text-slate-400">میانگین زمان در روزهای فعال</span>
            <div className="mt-1 text-base font-bold text-slate-900 tabular-nums dark:text-white">
              {analytics.averageDailyMinutes !== null
                ? formatMinutesToPersian(analytics.averageDailyMinutes)
                : 'اطلاعات کافی ثبت نشده'}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#334155] dark:bg-[#0F172A]">
            <span className="text-xs text-slate-500 dark:text-slate-400">تعداد روزهای فعال</span>
            <div className="mt-1 text-base font-bold text-slate-900 tabular-nums dark:text-white">
              {analytics.activeDaysCount > 0
                ? `${analytics.activeDaysCount.toLocaleString('fa-IR')} روز`
                : 'اطلاعات کافی ثبت نشده'}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#334155] dark:bg-[#0F172A]">
            <span className="text-xs text-slate-500 dark:text-slate-400">تاریخ آخرین فعالیت</span>
            <div className="mt-1 text-base font-bold text-slate-900 tabular-nums dark:text-white">
              {analytics.latestActivityDate
                ? formatJalaliDate(analytics.latestActivityDate)
                : 'اطلاعات کافی ثبت نشده'}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#334155] dark:bg-[#0F172A]">
            <span className="text-xs text-slate-500 dark:text-slate-400">وضعیت فعلی تسک</span>
            <div className="mt-1 text-base font-bold text-[var(--app-accent)]">
              {TASK_STATUS_LABELS[task.status]}
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Daily Time Target & Per-Day Comparison */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B]">
        <div className="flex flex-col justify-between gap-3 border-b border-[#E2E8F0] pb-3 sm:flex-row sm:items-center dark:border-[#334155]">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              هدف زمانی روزانه و مقایسه روزها
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => isValidISODate(e.target.value) && setSelectedDate(e.target.value)}
              aria-label="انتخاب روز برای بررسی هدف روزانه"
              className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200"
            />
            {selectedDate !== todayISO && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayISO)}
                className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#334155] dark:text-slate-200"
              >
                امروز
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setDailyTargetInput(task.dailyTargetMinutes ? String(task.dailyTargetMinutes) : '');
                setDailyTargetError(null);
                setEditingDailyTarget((v) => !v);
              }}
              className="rounded-lg bg-[var(--app-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
            >
              {task.dailyTargetMinutes ? 'ویرایش هدف روزانه' : 'تعیین هدف روزانه'}
            </button>
          </div>
        </div>

        {editingDailyTarget && (
          <form
            onSubmit={handleSaveDailyTarget}
            className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#334155] dark:bg-[#0F172A]"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                هدف زمانی روزانه (دقیقه)
              </label>
              <input
                type="number"
                min={1}
                max={1440}
                value={dailyTargetInput}
                onChange={(e) => setDailyTargetInput(e.target.value)}
                placeholder="مثلاً ۶۰"
                className="mt-1 w-40 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold tabular-nums text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-white"
              />
            </div>

            <button
              type="submit"
              className="rounded-lg bg-[var(--app-accent)] px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90"
            >
              ذخیره هدف
            </button>
            {task.dailyTargetMinutes !== undefined && (
              <button
                type="button"
                onClick={handleClearDailyTarget}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                حذف هدف (نامشخص)
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditingDailyTarget(false)}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400"
            >
              انصراف
            </button>

            {dailyTargetError && (
              <p role="alert" className="w-full text-xs font-medium text-rose-600 dark:text-rose-400">
                {dailyTargetError}
              </p>
            )}
          </form>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[#E2E8F0] p-3 dark:border-[#334155]">
            <span className="text-xs text-slate-500 dark:text-slate-400">هدف روزانه</span>
            <div className="mt-1 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
              {analytics.dailyTargetMinutes !== null
                ? formatMinutesToPersian(analytics.dailyTargetMinutes)
                : 'نامشخص'}
            </div>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] p-3 dark:border-[#334155]">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              زمان انجام‌شده ({formatJalaliDate(selectedDate)})
            </span>
            <div className="mt-1 text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              {formatMinutesToPersian(analytics.selectedDateActualMinutes)}
            </div>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] p-3 dark:border-[#334155]">
            <span className="text-xs text-slate-500 dark:text-slate-400">زمان باقی‌مانده</span>
            <div className="mt-1 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
              {analytics.selectedDateRemainingMinutes !== null
                ? formatMinutesToPersian(analytics.selectedDateRemainingMinutes)
                : 'نامشخص'}
            </div>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] p-3 dark:border-[#334155]">
            <span className="text-xs text-slate-500 dark:text-slate-400">درصد تحقق روز</span>
            <div className="mt-1 text-sm font-bold text-[var(--app-accent)] tabular-nums">
              {analytics.selectedDateAchievementPercent !== null
                ? `${analytics.selectedDateAchievementPercent.toLocaleString('fa-IR')}٪`
                : 'نامشخص'}
            </div>
          </div>
        </div>

        {analytics.dailyBreakdown.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-[#E2E8F0] text-slate-500 dark:border-[#334155] dark:text-slate-400">
                <tr>
                  <th className="py-2 pl-3">تاریخ</th>
                  <th className="py-2 pl-3">زمان واقعی</th>
                  <th className="py-2 pl-3">هدف روزانه</th>
                  <th className="py-2 pl-3">باقی‌مانده</th>
                  <th className="py-2 pl-3">تحقق</th>
                  <th className="py-2">تعداد فعالیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {analytics.dailyBreakdown.map((row) => (
                  <tr
                    key={row.date}
                    className={
                      row.date === selectedDate
                        ? 'bg-[color-mix(in_srgb,var(--app-accent)_6%,transparent)]'
                        : ''
                    }
                  >
                    <td className="py-2.5 pl-3 font-semibold text-slate-800 dark:text-slate-200">
                      {formatJalaliDate(row.date)}
                    </td>
                    <td className="py-2.5 pl-3 font-bold text-slate-900 tabular-nums dark:text-white">
                      {formatMinutesToPersian(row.actualMinutes)}
                    </td>
                    <td className="py-2.5 pl-3 text-slate-600 tabular-nums dark:text-slate-300">
                      {row.targetMinutes !== null
                        ? formatMinutesToPersian(row.targetMinutes)
                        : 'نامشخص'}
                    </td>
                    <td className="py-2.5 pl-3 text-slate-600 tabular-nums dark:text-slate-300">
                      {row.remainingMinutes !== null
                        ? formatMinutesToPersian(row.remainingMinutes)
                        : 'نامشخص'}
                    </td>
                    <td className="py-2.5 pl-3 font-semibold tabular-nums">
                      {row.achievementPercent !== null
                        ? `${row.achievementPercent.toLocaleString('fa-IR')}٪`
                        : 'نامشخص'}
                    </td>
                    <td className="py-2.5 text-slate-500 tabular-nums dark:text-slate-400">
                      {row.activityCount.toLocaleString('fa-IR')} مورد
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 4: Step-by-Step Milestone Timeline */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
          <div className="flex items-center gap-2">
            <ListChecks className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              مراحل انجام و تایم‌لاین پیشرفت
            </h2>
          </div>

          <button
            type="button"
            onClick={openNewMilestoneForm}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--app-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            افزودن مرحله جدید
          </button>
        </div>

        {allMilestonesCompleted && task.status !== 'completed' && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <span className="font-semibold text-emerald-900 dark:text-emerald-200">
              همه مراحل این هدف به اتمام رسیده‌اند. آیا مایلید وضعیت کلی تسک به «تکمیل‌شده» تغییر یابد؟
            </span>
            <button
              type="button"
              onClick={() => handleStatusChange('completed')}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700"
            >
              تغییر وضعیت به تکمیل‌شده
            </button>
          </div>
        )}

        {showMilestoneForm && (
          <form
            onSubmit={handleMilestoneSubmit}
            className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-[#334155] dark:bg-[#0F172A]"
          >
            <div className="flex items-center justify-between pb-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingMilestoneId ? 'ویرایش مرحله' : 'افزودن مرحله جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setShowMilestoneForm(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {msError && (
              <div
                role="alert"
                className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
              >
                {msError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  عنوان مرحله *
                </label>
                <input
                  type="text"
                  value={msTitle}
                  onChange={(e) => setMsTitle(e.target.value)}
                  placeholder="مثلاً: تحلیل اولیه منابع و طراحی ساختار"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  وضعیت مرحله
                </label>
                <select
                  value={msStatus}
                  onChange={(e) => setMsStatus(e.target.value as TaskMilestoneStatus)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-white"
                >
                  <option value="not_started">انجام نشده</option>
                  <option value="in_progress">در حال انجام</option>
                  <option value="completed">انجام شده</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  تاریخ هدف (اختیاری)
                </label>
                <input
                  type="date"
                  value={msTargetDate}
                  onChange={(e) => setMsTargetDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-white"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  توضیحات (اختیاری)
                </label>
                <input
                  type="text"
                  value={msDescription}
                  onChange={(e) => setMsDescription(e.target.value)}
                  placeholder="جزئیات یا معیار تکمیل مرحله..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-white"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  یادداشت (اختیاری)
                </label>
                <input
                  type="text"
                  value={msNotes}
                  onChange={(e) => setMsNotes(e.target.value)}
                  placeholder="نکات تکمیلی..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-white"
                />
              </div>
            </div>

            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowMilestoneForm(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--app-accent)] px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90"
              >
                {editingMilestoneId ? 'ذخیره ویرایش مرحله' : 'ثبت مرحله'}
              </button>
            </div>
          </form>
        )}

        {analytics.milestones.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#E2E8F0] px-6 py-8 text-center dark:border-[#334155]">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              هنوز مرحله‌ای برای این هدف تعریف نشده است.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              هدف را به مراحل قابل پیگیری بشکنید تا درصد پیشرفت و زمان صرف‌شده هر بخش به‌دقت محاسبه شود.
            </p>
            <button
              type="button"
              onClick={openNewMilestoneForm}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              افزودن اولین مرحله
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {analytics.milestones.map((m, index) => {
              const isMsDone = m.status === 'completed';
              const msAgg = analytics.milestoneTimeMap.get(m.id);
              const isConfirmingDelete = confirmDeleteMilestoneId === m.id;

              return (
                <div
                  key={m.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    isMsDone
                      ? 'border-emerald-200/80 bg-emerald-50/30 dark:border-emerald-900/50 dark:bg-emerald-950/15'
                      : 'border-[#E2E8F0] bg-[#F8FAFC]/60 dark:border-[#334155] dark:bg-[#0F172A]'
                  }`}
                >
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => handleToggleMilestoneCompleted(m)}
                        title={isMsDone ? 'بازگردانی به در حال انجام' : 'ثبت انجام مرحله'}
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors ${
                          isMsDone
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : m.status === 'in_progress'
                            ? 'border-[var(--app-accent)] bg-[color-mix(in_srgb,var(--app-accent)_14%,transparent)] text-[var(--app-accent)]'
                            : 'border-slate-300 bg-white text-slate-600 dark:border-slate-600 dark:bg-[#1E293B] dark:text-slate-300'
                        }`}
                      >
                        {isMsDone ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          (index + 1).toLocaleString('fa-IR')
                        )}
                      </button>

                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3
                            className={`text-sm font-bold ${
                              isMsDone
                                ? 'text-slate-500 line-through dark:text-slate-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {m.title}
                          </h3>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              isMsDone
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : m.status === 'in_progress'
                                ? 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300'
                                : 'bg-slate-200/70 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {MILESTONE_STATUS_LABELS[m.status]}
                          </span>
                        </div>

                        {m.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {m.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                          {m.targetDate && (
                            <span>تاریخ هدف: {formatJalaliDate(m.targetDate)}</span>
                          )}
                          {m.completedAt && (
                            <>
                              {m.targetDate && <span aria-hidden="true">·</span>}
                              <span className="text-emerald-700 dark:text-emerald-400">
                                تکمیل در: {formatJalaliDate(m.completedAt)}
                              </span>
                            </>
                          )}
                          {(m.targetDate || m.completedAt) && <span aria-hidden="true">·</span>}
                          <span>
                            زمان ثبت‌شده:{' '}
                            <strong className="text-slate-800 dark:text-slate-200">
                              {msAgg && msAgg.totalMinutes > 0
                                ? formatMinutesToPersian(msAgg.totalMinutes)
                                : '۰ دقیقه'}
                            </strong>{' '}
                            ({(msAgg?.logCount ?? 0).toLocaleString('fa-IR')} گزارش)
                          </span>
                          {msAgg?.latestDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                آخرین فعالیت: {formatJalaliDate(msAgg.latestDate)}
                                {msAgg.latestTitle ? ` (${msAgg.latestTitle})` : ''}
                              </span>
                            </>
                          )}
                        </div>

                        {m.notes && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            یادداشت: {m.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 self-end sm:self-start">
                      <select
                        value={m.status}
                        onChange={(e) =>
                          handleChangeMilestoneStatus(m, e.target.value as TaskMilestoneStatus)
                        }
                        aria-label={`تغییر وضعیت ${m.title}`}
                        className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-200"
                      >
                        <option value="not_started">انجام نشده</option>
                        <option value="in_progress">در حال انجام</option>
                        <option value="completed">انجام شده</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => openNewLogForm(m.id)}
                        title="ثبت گزارش زمان برای این مرحله"
                        className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-200"
                      >
                        + زمان
                      </button>

                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => handleMoveMilestone(index, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 disabled:opacity-35 dark:text-slate-400 dark:hover:bg-slate-800"
                        aria-label="انتقال به بالا"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={index === analytics.milestones.length - 1}
                        onClick={() => handleMoveMilestone(index, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 disabled:opacity-35 dark:text-slate-400 dark:hover:bg-slate-800"
                        aria-label="انتقال به پایین"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditMilestoneForm(m)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        aria-label="ویرایش مرحله"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1 dark:bg-rose-950/50">
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteMilestone(m.id)}
                            className="text-[11px] font-bold text-rose-700 hover:underline dark:text-rose-300"
                          >
                            تایید حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMilestoneId(null)}
                            className="text-[11px] text-slate-500 hover:underline"
                          >
                            لغو
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteMilestoneId(m.id)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                          aria-label="حذف مرحله"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 5: Time & Activity Logs (Record + History + Anti-Double-Counting) */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                گزارش زمان و فعالیت‌های ثبت‌شده
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ثبت مستقل فعالیت‌های زمانی بدون محدودیت وضعیت تسک و با جلوگیری از محاسبه تکراری با برنامه روزانه
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openNewLogForm('')}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--app-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            ثبت گزارش زمانی جدید
          </button>
        </div>

        {showLogForm && (
          <form
            onSubmit={handleTimeLogSubmit}
            className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-[#334155] dark:bg-[#0F172A]"
          >
            <div className="flex items-center justify-between pb-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingLog ? 'ویرایش گزارش زمانی' : 'ثبت فعالیت زمانی جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setShowLogForm(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {logError && (
              <div
                role="alert"
                className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
              >
                {logError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  عنوان فعالیت انجام‌شده *
                </label>
                <input
                  type="text"
                  value={logTitle}
                  onChange={(e) => setLogTitle(e.target.value)}
                  placeholder="مثلاً: مطالعه و خلاصه‌برداری مقاله مرجع"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  تاریخ * ({logDate ? formatJalaliDate(logDate) : '—'})
                </label>
                <input
                  type="date"
                  value={logDate}
                  onChange={(e) => setLogDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  مرحله مرتبط (اختیاری)
                </label>
                <select
                  value={logMilestoneId}
                  onChange={(e) => setLogMilestoneId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-white"
                >
                  <option value="">بدون اتصال به مرحله</option>
                  {analytics.milestones.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  ساعت شروع (00:00 تا 23:59) *
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={logStartTime}
                  onChange={(e) => setLogStartTime(e.target.value)}
                  placeholder="09:00"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-center text-xs font-bold tabular-nums text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  ساعت پایان (تا 24:00) *
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={logEndTime}
                  onChange={(e) => setLogEndTime(e.target.value)}
                  placeholder="10:00"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-center text-xs font-bold tabular-nums text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-white"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  مدت محاسبه‌شده
                </span>
                <div className="mt-1 flex h-8 items-center rounded-lg border border-dashed border-slate-300 px-3 text-xs font-bold tabular-nums text-slate-800 dark:border-slate-700 dark:text-slate-200">
                  {livePreviewDuration !== null
                    ? formatMinutesToPersian(livePreviewDuration)
                    : 'بازه نامعتبر'}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  توضیحات (اختیاری)
                </label>
                <input
                  type="text"
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="خروجی یا نکته مهم..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#1E293B] dark:text-white"
                />
              </div>
            </div>

            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLogForm(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--app-accent)] px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90"
              >
                {editingLog ? 'ذخیره ویرایش' : 'ثبت گزارش زمانی'}
              </button>
            </div>
          </form>
        )}

        {analytics.unifiedTimeline.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#E2E8F0] px-6 py-8 text-center dark:border-[#334155]">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              هنوز هیچ فعالیت زمانی برای این هدف ثبت نشده است.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              می‌توانید به‌صورت مستقل زمان کار خود را ثبت کنید یا از برنامه روزانه مرتبط بهره ببرید.
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-[#E2E8F0] dark:divide-[#334155]">
            {analytics.unifiedTimeline.map((entry) => {
              const msName = entry.milestoneId
                ? milestoneTitleMap.get(entry.milestoneId)
                : undefined;
              const isManual = entry.source === 'manual' && entry.logRef;
              const isConfirmingDel = isManual && confirmDeleteLogId === entry.id;

              return (
                <div
                  key={entry.id}
                  className="flex flex-col justify-between gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {entry.title}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          entry.source === 'daily_block'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {entry.source === 'daily_block' ? 'برنامه روزانه' : 'گزارش مستقل'}
                      </span>
                      {entry.blockRef?.isUnplanned && (
                        <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                          خارج از برنامه
                        </span>
                      )}
                      {msName && (
                        <span className="rounded-md bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">
                          مرحله: {msName}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      <span>{formatJalaliDate(entry.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr">
                        {entry.startTime} - {entry.endTime}
                      </span>
                      <span aria-hidden="true">·</span>
                      <strong className="text-slate-800 dark:text-slate-200">
                        {formatMinutesToPersian(entry.countedMinutes)}
                      </strong>
                      {entry.deduplicatedOverlapMinutes > 0 && (
                        <span className="text-[11px] text-amber-700 dark:text-amber-300">
                          (هم‌پوشانی با گزارش مستقل:{' '}
                          {formatMinutesToPersian(entry.deduplicatedOverlapMinutes)} بدون محاسبه مضاعف)
                        </span>
                      )}
                    </div>

                    {entry.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        یادداشت: {entry.notes}
                      </p>
                    )}
                  </div>

                  {isManual && entry.logRef && (
                    <div className="flex shrink-0 items-center gap-1 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => openEditLogForm(entry.logRef!)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        aria-label="ویرایش گزارش زمان"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>

                      {isConfirmingDel ? (
                        <div className="flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1 dark:bg-rose-950/50">
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteLog(entry.id)}
                            className="text-[11px] font-bold text-rose-700 hover:underline dark:text-rose-300"
                          >
                            تایید حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLogId(null)}
                            className="text-[11px] text-slate-500 hover:underline"
                          >
                            لغو
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteLogId(entry.id)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                          aria-label="حذف گزارش زمان"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 6: Linked Daily Plans (DailyBlock integration) */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4" style={{ color: 'var(--app-active-icon-color)' }} />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              برنامه‌های روزانه مرتبط ({analytics.linkedBlocks.length.toLocaleString('fa-IR')})
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onScheduleTask(task)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            ارسال به برنامه روزانه
          </button>
        </div>

        {analytics.linkedBlocks.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            هنوز بلاک زمانی از «برنامه روزانه» به این هدف متصل نشده است.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[#E2E8F0] dark:divide-[#334155]">
            {analytics.linkedBlocks.map((block) => {
              const badge = getBlockStatusBadge(block);
              return (
                <div
                  key={block.id}
                  className="flex flex-col justify-between gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {block.title}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      {block.isUnplanned && (
                        <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                          خارج از برنامه
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      <span>{formatJalaliDate(block.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr">
                        {block.startTime} - {block.endTime}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>هدف: {formatMinutesToPersian(block.targetMinutes)}</span>
                      {typeof block.actualMinutes === 'number' && block.actualMinutes > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <strong className="text-emerald-700 dark:text-emerald-400">
                            واقعی: {formatMinutesToPersian(block.actualMinutes)}
                          </strong>
                        </>
                      )}
                      {typeof block.focusScore === 'number' && block.focusScore > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>تمرکز: {block.focusScore.toLocaleString('fa-IR')} از ۵</span>
                        </>
                      )}
                    </div>
                  </div>

                  {onOpenMonitorForDate && (
                    <button
                      type="button"
                      onClick={() => onOpenMonitorForDate(block.date)}
                      className="inline-flex items-center gap-1 self-end rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:self-center dark:border-[#334155] dark:text-slate-200 dark:hover:bg-[#0F172A]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      مشاهده در پایش روز
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
