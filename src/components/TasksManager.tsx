import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  Check,
  CheckSquare,
  Clock,
  Edit3,
  FolderPlus,
  ListChecks,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  DailyBlock,
  DomainCategory,
  TaskItem,
  TaskPriority,
  TaskStatus,
  TaskTimeLog,
} from '../types';
import { formatJalaliDate, getTodayISO, isValidISODate } from '../utils/dateUtils';
import { formatMinutesToPersian, generateId } from '../utils/formatters';
import { computeTaskProgressAnalytics } from '../utils/taskProgressAnalytics';
import { SendTaskToScheduleModal } from './SendTaskToScheduleModal';
import { TaskDetailView } from './TaskDetailView';

interface TasksManagerProps {
  domains: DomainCategory[];
  tasks: TaskItem[];
  blocks: DailyBlock[];
  taskTimeLogs?: TaskTimeLog[];
  onAddDomain: (domain: DomainCategory) => void;
  onUpdateDomain: (domain: DomainCategory) => void;
  onDeleteDomain: (id: string) => void;
  onSaveTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
  onSendTaskToTodayPlanner: (task: TaskItem) => void;
  onSaveBlock: (block: DailyBlock) => void;
  onSaveTimeLog?: (log: TaskTimeLog) => void;
  onDeleteTimeLog?: (logId: string) => void;
  onOpenMonitorForDate?: (isoDate: string) => void;
}

const DOMAIN_COLORS: Array<{ id: DomainCategory['color']; label: string }> = [
  { id: 'blue', label: 'آبی' },
  { id: 'amber', label: 'کهربایی' },
  { id: 'emerald', label: 'سبز' },
  { id: 'violet', label: 'بنفش' },
  { id: 'rose', label: 'سرخ' },
  { id: 'slate', label: 'خاکستری' },
];

export const TasksManager: React.FC<TasksManagerProps> = ({
  domains,
  tasks,
  blocks,
  taskTimeLogs = [],
  onAddDomain,
  onDeleteDomain,
  onSaveTask,
  onDeleteTask,
  onSaveBlock,
  onSaveTimeLog,
  onDeleteTimeLog,
  onOpenMonitorForDate,
}) => {
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedDomain, setSelectedDomain] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<'all' | TaskStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showDomainPanel, setShowDomainPanel] = useState(false);
  const [newDomainName, setNewDomainName] = useState('');
  const [newDomainColor, setNewDomainColor] = useState<DomainCategory['color']>('violet');
  const [schedulingTask, setSchedulingTask] = useState<TaskItem | null>(null);

  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [showTaskForm, setShowTaskForm] = useState(false);

  // Task form state
  const [title, setTitle] = useState('');
  const [domainId, setDomainId] = useState(domains[0]?.id ?? 'academic');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [status, setStatus] = useState<TaskStatus>('pending');
  const [dueDate, setDueDate] = useState(getTodayISO());
  const [deliverable, setDeliverable] = useState('');
  const [notes, setNotes] = useState('');
  const [dailyTargetInput, setDailyTargetInput] = useState('');
  const [domainError, setDomainError] = useState<string | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);
  const sentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (sentTimerRef.current) {
        clearTimeout(sentTimerRef.current);
      }
    };
  }, []);

  const domainMap = useMemo(() => new Map(domains.map((d) => [d.id, d])), [domains]);
  const selectedTask = useMemo(
    () => (selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) ?? null : null),
    [tasks, selectedTaskId]
  );
  const todayISO = getTodayISO();

  const openNewForm = () => {
    setTaskError(null);
    setEditingTask(null);
    setTitle('');
    setDomainId(selectedDomain !== 'all' ? selectedDomain : domains[0]?.id ?? 'academic');
    setPriority('medium');
    setStatus('pending');
    setDueDate(getTodayISO());
    setDeliverable('');
    setNotes('');
    setDailyTargetInput('');
    setShowTaskForm(true);
  };

  const openEditForm = (task: TaskItem) => {
    setTaskError(null);
    setEditingTask(task);
    setTitle(task.title);
    setDomainId(domainMap.has(task.domainId) ? task.domainId : domains[0]?.id ?? 'academic');
    setPriority(task.priority);
    setStatus(task.status);
    setDueDate(task.dueDate);
    setDeliverable(task.deliverable);
    setNotes(task.notes ?? '');
    setDailyTargetInput(task.dailyTargetMinutes ? String(task.dailyTargetMinutes) : '');
    setShowTaskForm(true);
  };

  const handleTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanDeliverable = deliverable.trim();
    const cleanDue = dueDate.trim();
    const cleanDailyTarget = dailyTargetInput.trim();
    if (!cleanTitle || !cleanDeliverable) {
      setTaskError('عنوان وظیفه و خروجی مشخص نباید خالی باشند.');
      return;
    }
    if (cleanDue !== '' && !isValidISODate(cleanDue)) {
      setTaskError('تاریخ ددلاین واردشده معتبر نیست.');
      return;
    }

    let parsedDailyTarget: number | undefined;
    if (cleanDailyTarget !== '') {
      const num = Number(cleanDailyTarget);
      if (!Number.isFinite(num) || num < 1 || num > 1440) {
        setTaskError('هدف زمانی روزانه باید عددی بین ۱ تا ۱۴۴۰ دقیقه باشد.');
        return;
      }
      parsedDailyTarget = Math.round(num);
    }

    const resolvedDomainId = domainMap.has(domainId) ? domainId : domains[0]?.id ?? 'academic';
    if (!editingTask) {
      const normTitle = cleanTitle.toLowerCase();
      const duplicateTask = tasks.some(
        (t) =>
          t.title.trim().toLowerCase() === normTitle &&
          t.domainId === resolvedDomainId &&
          t.dueDate === cleanDue
      );
      if (duplicateTask) {
        setTaskError('این وظیفه با همین حوزه و تاریخ ددلاین قبلاً ثبت شده است.');
        return;
      }
    }

    const item: TaskItem = {
      ...(editingTask ?? {}),
      id: editingTask ? editingTask.id : generateId('tsk'),
      title: cleanTitle,
      domainId: resolvedDomainId,
      priority,
      status,
      dueDate: cleanDue,
      deliverable: cleanDeliverable,
      notes: notes.trim() || undefined,
      createdAt: editingTask ? editingTask.createdAt : getTodayISO(),
      dailyTargetMinutes: parsedDailyTarget,
    };
    onSaveTask(item);
    setTaskError(null);
    setShowTaskForm(false);
    setEditingTask(null);
  };

  const handleFallbackSaveTimeLog = (log: TaskTimeLog) => {
    if (onSaveTimeLog) {
      onSaveTimeLog(log);
      return;
    }
    const targetTask = tasks.find((t) => t.id === log.taskId);
    if (!targetTask) return;
    const prevLogs = targetTask.timeLogs ?? [];
    const exists = prevLogs.some((l) => l.id === log.id);
    onSaveTask({
      ...targetTask,
      timeLogs: exists
        ? prevLogs.map((l) => (l.id === log.id ? log : l))
        : [log, ...prevLogs],
    });
  };

  const handleFallbackDeleteTimeLog = (logId: string) => {
    if (onDeleteTimeLog) {
      onDeleteTimeLog(logId);
      return;
    }
    for (const t of tasks) {
      if (t.timeLogs?.some((l) => l.id === logId)) {
        onSaveTask({
          ...t,
          timeLogs: t.timeLogs.filter((l) => l.id !== logId),
        });
      }
    }
  };

  const handleAddDomainSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newDomainName.trim();
    if (!cleanName) {
      setDomainError('لطفاً نام حوزه را وارد کنید.');
      return;
    }
    const duplicateDomain = domains.some(
      (d) => d.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicateDomain) {
      setDomainError('حوزه‌ای با این نام قبلاً ثبت شده است.');
      return;
    }
    onAddDomain({
      id: generateId('dom'),
      name: cleanName,
      color: newDomainColor,
    });
    setDomainError(null);
    setNewDomainName('');
  };

  const cycleStatus = (task: TaskItem) => {
    const next: Record<TaskStatus, TaskStatus> = {
      pending: 'in_progress',
      in_progress: 'completed',
      completed: 'pending',
    };
    onSaveTask({ ...task, status: next[task.status] });
  };

  const filteredTasks = tasks
    .filter((t) => {
      if (selectedDomain !== 'all' && t.domainId !== selectedDomain) return false;
      if (selectedStatus !== 'all' && t.status !== selectedStatus) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          t.deliverable.toLowerCase().includes(q) ||
          (t.notes ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (a.status === 'completed' && b.status !== 'completed') return 1;
      if (a.status !== 'completed' && b.status === 'completed') return -1;
      const pWeight = { high: 0, medium: 1, low: 2 };
      if (pWeight[a.priority] !== pWeight[b.priority]) {
        return pWeight[a.priority] - pWeight[b.priority];
      }
      return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
    });

  const renderTaskFormModal = () =>
    showTaskForm && (
      <form
        onSubmit={handleTaskSubmit}
        className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B]"
      >
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {editingTask ? 'ویرایش وظیفه / هدف' : 'ثبت وظیفه و خروجی جدید'}
          </h2>
          <button
            type="button"
            onClick={() => {
              setTaskError(null);
              setShowTaskForm(false);
            }}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {taskError && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
          >
            {taskError}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              عنوان وظیفه یا پروژه *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثلاً: تکمیل فصل دوم پایان‌نامه"
              required
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              حوزه *
            </label>
            <select
              value={domainId}
              onChange={(e) => setDomainId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
            >
              {domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              خروجی یا تحویل‌دادنی مشخص (Deliverable) *
            </label>
            <input
              type="text"
              value={deliverable}
              onChange={(e) => setDeliverable(e.target.value)}
              placeholder="مثلاً: فایل PDF تاییدشده، کامیت نسخه ۱.۲، رزرو نهایی"
              required
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              ددلاین / تاریخ ({dueDate ? formatJalaliDate(dueDate) : 'بدون تاریخ'})
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              اولویت
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
            >
              <option value="high">بالا</option>
              <option value="medium">متوسط</option>
              <option value="low">پایین</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              وضعیت فعلی
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
            >
              <option value="pending">در انتظار</option>
              <option value="in_progress">در حال انجام</option>
              <option value="completed">تکمیل‌شده</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              هدف زمانی روزانه (دقیقه، اختیاری)
            </label>
            <input
              type="number"
              min={1}
              max={1440}
              value={dailyTargetInput}
              onChange={(e) => setDailyTargetInput(e.target.value)}
              placeholder="مثلاً ۶۰ (خالی = نامشخص)"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
            />
          </div>

          <div className="md:col-span-2 lg:col-span-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              یادداشت تکمیلی (اختیاری)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="توضیحات کوتاه..."
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setShowTaskForm(false)}
            className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#334155] dark:text-slate-300 dark:hover:bg-[#1A2436]"
          >
            انصراف
          </button>
          <button
            type="submit"
            className="rounded-lg bg-[var(--app-accent)] px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            {editingTask ? 'ذخیره تغییرات' : 'ثبت وظیفه'}
          </button>
        </div>
      </form>
    );

  if (selectedTask) {
    return (
      <div className="space-y-6">
        {renderTaskFormModal()}
        <TaskDetailView
          task={selectedTask}
          domains={domains}
          blocks={blocks}
          taskTimeLogs={taskTimeLogs}
          onBack={() => {
            setShowTaskForm(false);
            setSelectedTaskId(null);
          }}
          onSaveTask={onSaveTask}
          onEditTaskMeta={openEditForm}
          onScheduleTask={setSchedulingTask}
          onSaveTimeLog={handleFallbackSaveTimeLog}
          onDeleteTimeLog={handleFallbackDeleteTimeLog}
          onOpenMonitorForDate={onOpenMonitorForDate}
        />
        {schedulingTask && (
          <SendTaskToScheduleModal
            task={schedulingTask}
            domains={domains}
            existingBlocks={blocks}
            onClose={() => setSchedulingTask(null)}
            onConfirmBlock={(blk) => {
              onSaveBlock(blk);
              setSchedulingTask(null);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)]">
              <CheckSquare
                className="h-5 w-5"
                style={{ color: 'var(--app-active-icon-color)' }}
              />
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              مدیریت تحصیلی، کاری و زندگی
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            ثبت اهداف و وظایف با خروجی (Deliverable) مشخص و زمان‌بندی در حوزه‌های مختلف زندگی
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowDomainPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-200 dark:hover:bg-[#1A2436]"
          >
            <FolderPlus className="h-4 w-4" />
            مدیریت حوزه‌ها ({domains.length.toLocaleString('fa-IR')})
          </button>

          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--app-accent)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            ثبت وظیفه / هدف جدید
          </button>
        </div>
      </div>

      {/* Domain Management Panel */}
      {showDomainPanel && (
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B]">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              دسته‌بندی حوزه‌ها (تحصیلی، کاری، زندگی و موارد سفارشی)
            </h2>
            <button
              type="button"
              onClick={() => setShowDomainPanel(false)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            {domains.map((dom) => (
              <div
                key={dom.id}
                className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm dark:border-[#334155] dark:bg-[#1A2436]"
              >
                <span className="font-medium text-slate-800 dark:text-slate-200">{dom.name}</span>
                {!dom.isDefault && (
                  <button
                    type="button"
                    onClick={() => onDeleteDomain(dom.id)}
                    className="text-slate-400 hover:text-rose-600"
                    title="حذف حوزه"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={handleAddDomainSubmit} className="mt-4 flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                نام حوزه جدید
              </label>
              <input
                type="text"
                value={newDomainName}
                onChange={(e) => setNewDomainName(e.target.value)}
                placeholder="مثلاً: پژوهش، مهارت‌آموزی، خانواده"
                className="mt-1 w-60 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                رنگ شاخص
              </label>
              <select
                value={newDomainColor}
                onChange={(e) => setNewDomainColor(e.target.value as DomainCategory['color'])}
                className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
              >
                {DOMAIN_COLORS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[var(--app-accent)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
            >
              افزودن حوزه
            </button>
          </form>
          {domainError && (
            <p role="alert" className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
              {domainError}
            </p>
          )}
        </section>
      )}

      {/* Add / Edit Task Form */}
      {renderTaskFormModal()}

      {/* Filter Toolbar */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-3.5 md:flex-row md:items-center dark:border-[#334155] dark:bg-[#1E293B]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedDomain('all')}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              selectedDomain === 'all'
                ? 'bg-[var(--app-accent)] text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            همه حوزه‌ها
          </button>
          {domains.map((dom) => (
            <button
              key={dom.id}
              type="button"
              onClick={() => setSelectedDomain(dom.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedDomain === dom.id
                  ? 'bg-[var(--app-accent)] text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {dom.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value as 'all' | TaskStatus)}
            className="rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200"
            aria-label="فیلتر وضعیت"
          >
            <option value="all">همه وضعیت‌ها</option>
            <option value="pending">در انتظار</option>
            <option value="in_progress">در حال انجام</option>
            <option value="completed">تکمیل‌شده</option>
          </select>

          <div className="relative flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو در عنوان یا خروجی..."
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] py-1.5 pr-8 pl-3 text-xs text-slate-900 focus:border-[var(--app-accent)] focus:outline-none sm:w-56 dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
            />
          </div>
        </div>
      </div>

      {/* Tasks List */}
      {filteredTasks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2E8F0] bg-white px-6 py-12 text-center dark:border-[#334155] dark:bg-[#1E293B]">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            هیچ وظیفه‌ای مطابق فیلتر انتخاب‌شده یافت نشد.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            یک هدف یا وظیفه جدید با خروجی مشخص ثبت کنید تا در برنامه‌ریزی روزانه از آن استفاده کنید.
          </p>
          <button
            type="button"
            onClick={openNewForm}
            className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--app-accent)] px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            ثبت اولین وظیفه
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]">
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#334155]">
            {filteredTasks.map((task) => {
              const dom = domainMap.get(task.domainId);
              const isCompleted = task.status === 'completed';
              const taskAnalytics = computeTaskProgressAnalytics({
                task,
                taskTimeLogs,
                blocks,
                selectedDate: todayISO,
              });

              return (
                <div
                  key={task.id}
                  onClick={() => setSelectedTaskId(task.id)}
                  className="flex cursor-pointer flex-col justify-between gap-4 px-5 py-4 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center dark:hover:bg-[#1A2436]/60"
                >
                  <div className="flex items-start gap-3.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        cycleStatus(task);
                      }}
                      title="تغییر وضعیت وظیفه"
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                        isCompleted
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : task.status === 'in_progress'
                          ? 'border-[var(--app-accent)] bg-[color-mix(in_srgb,var(--app-accent)_14%,transparent)] text-[var(--app-accent)]'
                          : 'border-slate-300 bg-white text-transparent hover:border-slate-400 dark:border-slate-600 dark:bg-[#0F172A]'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>

                    <div>
                      <h3
                        className={`text-sm font-bold ${
                          isCompleted
                            ? 'text-slate-400 line-through dark:text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {task.title}
                      </h3>

                      <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                        خروجی مشخص: {task.deliverable}
                      </p>

                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{dom?.name ?? 'سایر'}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            task.priority === 'high'
                              ? 'font-semibold text-rose-600 dark:text-rose-400'
                              : task.priority === 'medium'
                              ? 'text-amber-700 dark:text-amber-400'
                              : ''
                          }
                        >
                          اولویت{' '}
                          {task.priority === 'high'
                            ? 'بالا'
                            : task.priority === 'medium'
                            ? 'متوسط'
                            : 'پایین'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {task.status === 'completed'
                            ? 'تکمیل‌شده'
                            : task.status === 'in_progress'
                            ? 'در حال انجام'
                            : 'در انتظار'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>ددلاین: {task.dueDate ? formatJalaliDate(task.dueDate) : 'بدون تاریخ'}</span>
                      </div>

                      {(taskAnalytics.milestoneStats.totalCount > 0 ||
                        taskAnalytics.totalActualMinutes > 0 ||
                        taskAnalytics.dailyTargetMinutes !== null) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                          {taskAnalytics.milestoneStats.totalCount > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              <ListChecks className="h-3 w-3 text-[var(--app-accent)]" />
                              مراحل: {taskAnalytics.milestoneStats.completedCount.toLocaleString('fa-IR')} از{' '}
                              {taskAnalytics.milestoneStats.totalCount.toLocaleString('fa-IR')} (
                              {(taskAnalytics.milestoneStats.completionPercent ?? 0).toLocaleString('fa-IR')}٪)
                            </span>
                          )}
                          {taskAnalytics.totalActualMinutes > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                              <Clock className="h-3 w-3" />
                              زمان واقعی: {formatMinutesToPersian(taskAnalytics.totalActualMinutes)}
                            </span>
                          )}
                          {taskAnalytics.dailyTargetMinutes !== null && (
                            <span className="rounded-md bg-violet-50 px-2 py-0.5 font-semibold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">
                              هدف روزانه: {formatMinutesToPersian(taskAnalytics.dailyTargetMinutes)}
                            </span>
                          )}
                        </div>
                      )}

                      {task.notes && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          یادداشت: {task.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                    {!isCompleted && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSchedulingTask(task);
                        }}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200 dark:hover:bg-[#1A2436]"
                      >
                        <CalendarPlus
                          className="h-3.5 w-3.5"
                          style={{ color: 'var(--app-active-icon-color)' }}
                        />
                        ارسال هوشمند به برنامه
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditForm(task);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                      aria-label="ویرایش وظیفه"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteTask(task.id);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      aria-label="حذف وظیفه"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {schedulingTask && (
        <SendTaskToScheduleModal
          task={schedulingTask}
          domains={domains}
          existingBlocks={blocks}
          onClose={() => setSchedulingTask(null)}
          onConfirmBlock={(blk) => {
            onSaveBlock(blk);
            setSchedulingTask(null);
          }}
        />
      )}
    </div>
  );
};
