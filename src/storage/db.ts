import { createEmptyDatabase, createSampleDatabase, DEFAULT_DOMAINS } from '../data/mockData';
import { computeDurationMinutes, isValidISODate } from '../utils/dateUtils';
import { normalizeMissReasonsList } from '../utils/formatters';
import {
  AccentChoice,
  AppDatabase,
  AppSettings,
  CardThrowState,
  CommitmentStatus,
  DailyBlock,
  DEFAULT_APP_SETTINGS,
  DensityChoice,
  DomainCategory,
  ExpenseNecessity,
  FixedCommitment,
  FontChoice,
  IncomeEntry,
  LayoutModeChoice,
  TaskItem,
  TaskMilestone,
  TaskMilestoneStatus,
  TaskPriority,
  TaskStatus,
  TaskTimeLog,
  TaskTimeLogSource,
  TextSizeChoice,
  VariableExpense,
} from '../types';

export { isValidISODate };

export const STORAGE_KEY = 'nazmyar_app_db_v1';
export const CORRUPTED_BACKUP_KEY = 'nazmyar_corrupted_backup_v1';
export const MIGRATION_BACKUP_KEY = 'nazmyar_migration_backup_v1';
export const NEWER_VERSION_BACKUP_KEY = 'nazmyar_newer_version_backup_v1';
export const SETTINGS_KEY = 'nazmyar_settings_v1';
export const CURRENT_DB_VERSION = 4;

export interface SaveResult {
  ok: boolean;
  quotaExceeded?: boolean;
  versionConflict?: boolean;
  error?: string;
}

export type DatabaseLoadStatus =
  | 'ok'
  | 'migrated'
  | 'initialized'
  | 'corrupted_recovered'
  | 'partial_recovered'
  | 'newer_version';

export interface DatabaseLoadResult {
  db: AppDatabase;
  status: DatabaseLoadStatus;
  saveOk?: boolean;
  quotaExceeded?: boolean;
  warnings?: string[];
  error?: string;
}

export interface SanitizeResult {
  db: AppDatabase;
  warnings: string[];
  droppedCount: number;
}

const VALID_DOMAIN_COLORS = new Set<DomainCategory['color']>([
  'blue',
  'amber',
  'emerald',
  'violet',
  'rose',
  'slate',
]);
const VALID_TASK_PRIORITIES = new Set<TaskPriority>(['high', 'medium', 'low']);
const VALID_TASK_STATUSES = new Set<TaskStatus>(['pending', 'in_progress', 'completed']);
const VALID_MILESTONE_STATUSES = new Set<TaskMilestoneStatus>([
  'not_started',
  'in_progress',
  'completed',
]);
const VALID_TIME_LOG_SOURCES = new Set<TaskTimeLogSource>(['manual', 'daily_block']);
const VALID_CARD_STATES = new Set<CardThrowState>(['pending', 'done', 'missed']);
const VALID_EXPENSE_NECESSITY = new Set<ExpenseNecessity>(['essential', 'discretionary']);
const VALID_COMMITMENT_STATUS = new Set<CommitmentStatus>(['paid', 'pending']);
const VALID_FONT_CHOICES = new Set<FontChoice>(['vazirmatn', 'ibm_plex', 'noto_naskh', 'system']);
const VALID_TEXT_SIZES = new Set<TextSizeChoice>(['small', 'medium', 'large']);
const VALID_DENSITIES = new Set<DensityChoice>(['compact', 'standard', 'relaxed']);
const VALID_ACCENTS = new Set<AccentChoice>(['violet', 'blue', 'emerald', 'indigo', 'amber']);
const VALID_LAYOUT_MODES = new Set<LayoutModeChoice>(['auto', 'compact', 'wide']);

// Standard 24-hour clock strictly 00:00 .. 23:59 (24:00 and 24:59 are NOT accepted as regular times)
const HHMM_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function cleanString(val: unknown, fallback = '', maxLen = 500): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function cleanOptionalString(val: unknown, maxLen = 500): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : undefined;
}

function cleanNumber(val: unknown, fallback: number, min: number, max: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function cleanISODate(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (trimmed === '') return '';
  return isValidISODate(trimmed) ? trimmed : '';
}

export function isValidTimeHHMM(
  val: unknown,
  options?: { allow24AsEnd?: boolean }
): boolean {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (HHMM_RE.test(trimmed)) return true;
  return Boolean(options?.allow24AsEnd && trimmed === '24:00');
}

export function cleanHHMM(
  val: unknown,
  options?: { allow24AsEnd?: boolean }
): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed === '24:00') {
    return options?.allow24AsEnd ? '24:00' : '';
  }
  const match = HHMM_RE.exec(trimmed);
  if (!match) return '';
  const h = Number(match[1]);
  const m = Number(match[2]);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function validateAndCleanDateField(
  rawVal: unknown,
  label: string,
  warnings: string[]
): string {
  if (rawVal === undefined || rawVal === null) return '';
  if (typeof rawVal !== 'string') {
    warnings.push(`مقدار غیررشته‌ای تاریخ در ${label} شناسایی شد.`);
    return '';
  }
  const trimmed = rawVal.trim();
  if (trimmed === '') return '';
  if (!isValidISODate(trimmed)) {
    warnings.push(`تاریخ نامعتبر «${trimmed}» در ${label} شناسایی شد.`);
    return '';
  }
  return trimmed;
}

function validateAndCleanTimeField(
  rawVal: unknown,
  label: string,
  warnings: string[],
  options?: { allow24AsEnd?: boolean }
): string {
  if (rawVal === undefined || rawVal === null) return '';
  if (typeof rawVal !== 'string') {
    warnings.push(`مقدار غیررشته‌ای ساعت در ${label} شناسایی شد.`);
    return '';
  }
  const trimmed = rawVal.trim();
  if (trimmed === '') return '';
  const cleaned = cleanHHMM(trimmed, options);
  if (!cleaned) {
    warnings.push(`ساعت نامعتبر «${trimmed}» در ${label} شناسایی شد.`);
    return '';
  }
  return cleaned;
}

function safeBackupRaw(key: string, raw: string): void {
  try {
    localStorage.setItem(key, raw);
  } catch {
    // Best-effort emergency backup
  }
}

export function sanitizeDatabaseDetailed(
  raw: unknown,
  options?: { preserveEmptyDomains?: boolean; preserveVersion?: boolean }
): SanitizeResult | null {
  if (!isRecord(raw)) return null;

  const warnings: string[] = [];
  let droppedCount = 0;

  const rawDomains = Array.isArray(raw.domains) ? raw.domains : [];
  if (raw.domains !== undefined && !Array.isArray(raw.domains)) {
    warnings.push('ساختار فهرست حوزه‌ها نامعتبر بود.');
  }
  const domains: DomainCategory[] = [];
  const seenDomainIds = new Set<string>();
  for (const item of rawDomains) {
    if (!isRecord(item)) {
      droppedCount += 1;
      continue;
    }
    const id = cleanString(item.id, '', 80);
    const name = cleanString(item.name, '', 120);
    if (!id || !name) {
      droppedCount += 1;
      continue;
    }
    if (seenDomainIds.has(id)) {
      warnings.push(`شناسه تکراری حوزه «${id}» نادیده گرفته شد.`);
      continue;
    }
    seenDomainIds.add(id);
    const color = VALID_DOMAIN_COLORS.has(item.color as DomainCategory['color'])
      ? (item.color as DomainCategory['color'])
      : 'slate';
    domains.push({
      id,
      name,
      color,
      isDefault: Boolean(item.isDefault),
    });
  }

  const finalDomains =
    domains.length > 0
      ? domains
      : options?.preserveEmptyDomains
      ? []
      : [...DEFAULT_DOMAINS];

  const rawTasks = Array.isArray(raw.tasks) ? raw.tasks : [];
  if (raw.tasks !== undefined && !Array.isArray(raw.tasks)) {
    warnings.push('ساختار فهرست وظایف نامعتبر بود.');
  }
  const tasks: TaskItem[] = [];
  const seenTaskIds = new Set<string>();
  const embeddedTaskLogs: unknown[] = [];

  for (const item of rawTasks) {
    if (!isRecord(item)) {
      droppedCount += 1;
      continue;
    }
    const id = cleanString(item.id, '', 80);
    const title = cleanString(item.title, '', 200);
    if (!id || !title) {
      droppedCount += 1;
      continue;
    }
    if (seenTaskIds.has(id)) {
      warnings.push(`شناسه تکراری وظیفه «${id}» نادیده گرفته شد.`);
      continue;
    }
    seenTaskIds.add(id);

    let dailyTargetMinutes: number | undefined;
    if (item.dailyTargetMinutes !== undefined && item.dailyTargetMinutes !== null) {
      const parsedTarget = Number(item.dailyTargetMinutes);
      if (Number.isFinite(parsedTarget) && parsedTarget > 0) {
        dailyTargetMinutes = Math.round(cleanNumber(parsedTarget, 60, 1, 1440));
      }
    }

    let milestones: TaskMilestone[] | undefined;
    if (Array.isArray(item.milestones)) {
      const seenMsIds = new Set<string>();
      const cleanedMilestones: TaskMilestone[] = [];
      item.milestones.forEach((rawMs, idx) => {
        if (!isRecord(rawMs)) {
          droppedCount += 1;
          return;
        }
        const msId = cleanString(rawMs.id, '', 80);
        const msTitle = cleanString(rawMs.title, '', 200);
        if (!msId || !msTitle) {
          droppedCount += 1;
          return;
        }
        if (seenMsIds.has(msId)) {
          warnings.push(`شناسه تکراری مرحله «${msId}» در وظیفه «${title}» نادیده گرفته شد.`);
          return;
        }
        seenMsIds.add(msId);
        const msStatus = VALID_MILESTONE_STATUSES.has(rawMs.status as TaskMilestoneStatus)
          ? (rawMs.status as TaskMilestoneStatus)
          : 'not_started';
        const targetDate = rawMs.targetDate
          ? validateAndCleanDateField(rawMs.targetDate, `تاریخ هدف مرحله «${msTitle}»`, warnings)
          : '';
        const completedAt = rawMs.completedAt
          ? validateAndCleanDateField(rawMs.completedAt, `تاریخ تکمیل مرحله «${msTitle}»`, warnings)
          : '';
        cleanedMilestones.push({
          id: msId,
          title: msTitle,
          description: cleanOptionalString(rawMs.description, 500),
          order: Math.round(cleanNumber(rawMs.order, idx, 0, 10000)),
          targetDate: targetDate || undefined,
          status: msStatus,
          completedAt: msStatus === 'completed' ? completedAt || undefined : undefined,
          notes: cleanOptionalString(rawMs.notes, 500),
        });
      });
      cleanedMilestones.sort((a, b) => a.order - b.order);
      milestones = cleanedMilestones;
    }

    if (Array.isArray(item.timeLogs)) {
      for (const rawLog of item.timeLogs) {
        if (isRecord(rawLog)) {
          embeddedTaskLogs.push({ ...rawLog, taskId: rawLog.taskId ?? id });
        }
      }
    }

    tasks.push({
      id,
      title,
      domainId: cleanString(item.domainId, finalDomains[0]?.id ?? 'academic', 80),
      priority: VALID_TASK_PRIORITIES.has(item.priority as TaskPriority)
        ? (item.priority as TaskPriority)
        : 'medium',
      status: VALID_TASK_STATUSES.has(item.status as TaskStatus)
        ? (item.status as TaskStatus)
        : 'pending',
      dueDate: validateAndCleanDateField(item.dueDate, `وظیفه «${title}»`, warnings),
      deliverable: cleanString(item.deliverable, '', 300),
      notes: cleanOptionalString(item.notes, 1000),
      createdAt: validateAndCleanDateField(item.createdAt, `تاریخ ایجاد «${title}»`, warnings),
      ...(dailyTargetMinutes !== undefined ? { dailyTargetMinutes } : {}),
      ...(milestones !== undefined ? { milestones } : {}),
    });
  }

  if (raw.taskTimeLogs !== undefined && !Array.isArray(raw.taskTimeLogs)) {
    warnings.push('ساختار فهرست گزارش‌های زمانی وظایف نامعتبر بود.');
  }
  const rawTaskTimeLogs = [
    ...(Array.isArray(raw.taskTimeLogs) ? raw.taskTimeLogs : []),
    ...embeddedTaskLogs,
  ];
  const taskTimeLogs: TaskTimeLog[] = [];
  const seenLogIds = new Set<string>();
  for (const item of rawTaskTimeLogs) {
    if (!isRecord(item)) {
      droppedCount += 1;
      continue;
    }
    const id = cleanString(item.id, '', 80);
    const taskId = cleanString(item.taskId, '', 80);
    const title = cleanString(item.title, '', 200);
    if (!id || !taskId || !title) {
      droppedCount += 1;
      continue;
    }
    if (seenLogIds.has(id)) {
      if (Array.isArray(raw.taskTimeLogs) && raw.taskTimeLogs.includes(item)) {
        warnings.push(`شناسه تکراری گزارش زمان «${id}» نادیده گرفته شد.`);
      }
      continue;
    }
    const cleanedDate = validateAndCleanDateField(item.date, `گزارش زمان «${title}»`, warnings);
    const cleanedStart = validateAndCleanTimeField(
      item.startTime,
      `شروع گزارش زمان «${title}»`,
      warnings,
      { allow24AsEnd: false }
    );
    const cleanedEnd = validateAndCleanTimeField(
      item.endTime,
      `پایان گزارش زمان «${title}»`,
      warnings,
      { allow24AsEnd: true }
    );
    if (!cleanedDate || !cleanedStart || !cleanedEnd) {
      droppedCount += 1;
      continue;
    }
    const computedDur = computeDurationMinutes(cleanedStart, cleanedEnd);
    const durationMinutes =
      computedDur !== null && computedDur > 0
        ? computedDur
        : Math.round(cleanNumber(item.durationMinutes, 0, 1, 1440));
    if (durationMinutes <= 0) {
      droppedCount += 1;
      continue;
    }
    seenLogIds.add(id);
    const createdAt = item.createdAt
      ? validateAndCleanDateField(item.createdAt, `تاریخ ثبت گزارش زمان «${title}»`, warnings)
      : '';
    taskTimeLogs.push({
      id,
      taskId,
      milestoneId: cleanOptionalString(item.milestoneId, 80),
      linkedBlockId: cleanOptionalString(item.linkedBlockId, 80),
      source: VALID_TIME_LOG_SOURCES.has(item.source as TaskTimeLogSource)
        ? (item.source as TaskTimeLogSource)
        : 'manual',
      date: cleanedDate,
      title,
      startTime: cleanedStart,
      endTime: cleanedEnd,
      durationMinutes,
      notes: cleanOptionalString(item.notes, 500),
      createdAt: createdAt || undefined,
    });
  }

  const rawBlocks = Array.isArray(raw.blocks) ? raw.blocks : [];
  if (raw.blocks !== undefined && !Array.isArray(raw.blocks)) {
    warnings.push('ساختار فهرست برنامه‌های روزانه نامعتبر بود.');
  }
  const blocks: DailyBlock[] = [];
  const seenBlockIds = new Set<string>();
  for (const item of rawBlocks) {
    if (!isRecord(item)) {
      droppedCount += 1;
      continue;
    }
    const id = cleanString(item.id, '', 80);
    const title = cleanString(item.title, '', 200);
    if (!id || !title) {
      droppedCount += 1;
      continue;
    }
    if (seenBlockIds.has(id)) {
      warnings.push(`شناسه تکراری برنامه «${id}» نادیده گرفته شد.`);
      continue;
    }
    seenBlockIds.add(id);

    const state = VALID_CARD_STATES.has(item.state as CardThrowState)
      ? (item.state as CardThrowState)
      : 'pending';

    const actualMinutes =
      item.actualMinutes !== undefined && item.actualMinutes !== null
        ? cleanNumber(item.actualMinutes, 0, 0, 1440)
        : undefined;
    const focusScore =
      item.focusScore !== undefined && item.focusScore !== null
        ? Math.round(cleanNumber(item.focusScore, 3, 1, 5))
        : undefined;

    const outcomeVal = item.outcome;
    const outcome =
      outcomeVal === 'done' ||
      outcomeVal === 'incomplete' ||
      outcomeVal === 'missed' ||
      outcomeVal === 'replaced'
        ? (outcomeVal as DailyBlock['outcome'])
        : undefined;

      const rawMissReasons = Array.isArray(item.missReasons)
        ? normalizeMissReasonsList(
            item.missReasons.filter((r): r is string => typeof r === 'string')
          )
        : undefined;
      const missReasons =
        rawMissReasons && rawMissReasons.length > 0 ? rawMissReasons : undefined;

    blocks.push({
      id,
      date: validateAndCleanDateField(item.date, `برنامه «${title}»`, warnings),
      title,
      domainId: cleanString(item.domainId, finalDomains[0]?.id ?? 'academic', 80),
      startTime: validateAndCleanTimeField(item.startTime, `شروع «${title}»`, warnings, {
        allow24AsEnd: false,
      }),
      endTime: validateAndCleanTimeField(item.endTime, `پایان «${title}»`, warnings, {
        allow24AsEnd: true,
      }),
      targetMinutes: Math.round(cleanNumber(item.targetMinutes, 60, 0, 1440)),
      isUnplanned: Boolean(item.isUnplanned),
      linkedTaskId: cleanOptionalString(item.linkedTaskId, 80),
      deliverableNote: cleanOptionalString(item.deliverableNote, 400),
      state,
      actualMinutes,
      focusScore,
      missReasonTag: cleanOptionalString(item.missReasonTag, 120),
      ...(missReasons ? { missReasons } : {}),
      missReasonText: cleanOptionalString(item.missReasonText, 500),
      resolvedAt: cleanOptionalString(item.resolvedAt, 64),
      isDistinctive: Boolean(item.isDistinctive),
      outcome,
      actualTitle: cleanOptionalString(item.actualTitle, 200),
      actualStartTime: item.actualStartTime
        ? validateAndCleanTimeField(item.actualStartTime, `شروع واقعی «${title}»`, warnings, { allow24AsEnd: false })
        : undefined,
      actualEndTime: item.actualEndTime
        ? validateAndCleanTimeField(item.actualEndTime, `پایان واقعی «${title}»`, warnings, { allow24AsEnd: true })
        : undefined,
      replacementBlockId: cleanOptionalString(item.replacementBlockId, 80),
      rescheduleCandidate: Boolean(item.rescheduleCandidate),
    });
  }

  const rawIncomes = Array.isArray(raw.incomes) ? raw.incomes : [];
  if (raw.incomes !== undefined && !Array.isArray(raw.incomes)) {
    warnings.push('ساختار فهرست درآمدها نامعتبر بود.');
  }
  const incomes: IncomeEntry[] = [];
  const seenIncomeIds = new Set<string>();
  for (const item of rawIncomes) {
    if (!isRecord(item)) {
      droppedCount += 1;
      continue;
    }
    const id = cleanString(item.id, '', 80);
    const source = cleanString(item.source, '', 200);
    if (!id || !source) {
      droppedCount += 1;
      continue;
    }
    if (seenIncomeIds.has(id)) {
      warnings.push(`شناسه تکراری درآمد «${id}» نادیده گرفته شد.`);
      continue;
    }
    seenIncomeIds.add(id);
    incomes.push({
      id,
      source,
      amount: Math.round(cleanNumber(item.amount, 0, 0, 1e14)),
      date: validateAndCleanDateField(item.date, `درآمد «${source}»`, warnings),
      description: cleanString(item.description, '', 500),
    });
  }

  const rawFixed = Array.isArray(raw.fixedCommitments) ? raw.fixedCommitments : [];
  if (raw.fixedCommitments !== undefined && !Array.isArray(raw.fixedCommitments)) {
    warnings.push('ساختار تعهدات ثابت نامعتبر بود.');
  }
  const fixedCommitments: FixedCommitment[] = [];
  const seenFixedIds = new Set<string>();
  for (const item of rawFixed) {
    if (!isRecord(item)) {
      droppedCount += 1;
      continue;
    }
    const id = cleanString(item.id, '', 80);
    const title = cleanString(item.title, '', 200);
    if (!id || !title) {
      droppedCount += 1;
      continue;
    }
    if (seenFixedIds.has(id)) {
      warnings.push(`شناسه تکراری تعهد ثابت «${id}» نادیده گرفته شد.`);
      continue;
    }
    seenFixedIds.add(id);
    const lastPaidDate = item.lastPaidDate
      ? validateAndCleanDateField(item.lastPaidDate, `پرداخت «${title}»`, warnings)
      : undefined;
    fixedCommitments.push({
      id,
      title,
      amount: Math.round(cleanNumber(item.amount, 0, 0, 1e14)),
      dueDay: Math.round(cleanNumber(item.dueDay, 1, 1, 31)),
      category: cleanString(item.category, 'سایر', 100),
      status: VALID_COMMITMENT_STATUS.has(item.status as CommitmentStatus)
        ? (item.status as CommitmentStatus)
        : 'pending',
      lastPaidDate: lastPaidDate || undefined,
      notes: cleanOptionalString(item.notes, 500),
    });
  }

  const rawVariable = Array.isArray(raw.variableExpenses) ? raw.variableExpenses : [];
  if (raw.variableExpenses !== undefined && !Array.isArray(raw.variableExpenses)) {
    warnings.push('ساختار هزینه‌های متغیر نامعتبر بود.');
  }
  const variableExpenses: VariableExpense[] = [];
  const seenVariableIds = new Set<string>();
  for (const item of rawVariable) {
    if (!isRecord(item)) {
      droppedCount += 1;
      continue;
    }
    const id = cleanString(item.id, '', 80);
    const title = cleanString(item.title, '', 200);
    if (!id || !title) {
      droppedCount += 1;
      continue;
    }
    if (seenVariableIds.has(id)) {
      warnings.push(`شناسه تکراری هزینه متغیر «${id}» نادیده گرفته شد.`);
      continue;
    }
    seenVariableIds.add(id);
    variableExpenses.push({
      id,
      title,
      amount: Math.round(cleanNumber(item.amount, 0, 0, 1e14)),
      date: validateAndCleanDateField(item.date, `هزینه «${title}»`, warnings),
      category: cleanString(item.category, 'سایر', 100),
      necessity: VALID_EXPENSE_NECESSITY.has(item.necessity as ExpenseNecessity)
        ? (item.necessity as ExpenseNecessity)
        : 'essential',
      description: cleanOptionalString(item.description, 500),
    });
  }

  if (droppedCount > 0) {
    warnings.unshift(`${droppedCount} ردیف ناقص (بدون شناسه یا عنوان معتبر) شناسایی شد.`);
  }

  const preservedVersion =
    options?.preserveVersion && typeof raw.version === 'number' && Number.isFinite(raw.version)
      ? raw.version
      : CURRENT_DB_VERSION;

  return {
    db: {
      version: preservedVersion,
      hasSampleData: Boolean(raw.hasSampleData),
      domains: finalDomains,
      tasks,
      taskTimeLogs,
      blocks,
      incomes,
      fixedCommitments,
      variableExpenses,
    },
    warnings,
    droppedCount,
  };
}

export function sanitizeDatabase(
  raw: unknown,
  options?: { preserveEmptyDomains?: boolean }
): AppDatabase | null {
  return sanitizeDatabaseDetailed(raw, options)?.db ?? null;
}

function getStoredDbVersion(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (isRecord(parsed) && typeof parsed.version === 'number' && Number.isFinite(parsed.version)) {
      return parsed.version;
    }
    return null;
  } catch {
    return null;
  }
}

export function loadDatabaseWithStatus(): DatabaseLoadResult {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const sample = createSampleDatabase();
      sample.version = CURRENT_DB_VERSION;
      const saveRes = saveDatabase(sample);
      return {
        db: sample,
        status: 'initialized',
        saveOk: saveRes.ok,
        quotaExceeded: saveRes.quotaExceeded,
        error: saveRes.ok ? undefined : saveRes.error,
      };
    }

    const parsed = JSON.parse(raw) as unknown;
    const rawVersion =
      isRecord(parsed) && typeof parsed.version === 'number' && Number.isFinite(parsed.version)
        ? parsed.version
        : 1;

    if (rawVersion > CURRENT_DB_VERSION) {
      safeBackupRaw(NEWER_VERSION_BACKUP_KEY, raw);
      const result = sanitizeDatabaseDetailed(parsed, { preserveVersion: true });
      const safeDb = result?.db ?? { ...createEmptyDatabase(), version: rawVersion };
      return {
        db: safeDb,
        status: 'newer_version',
        saveOk: false,
        warnings: result?.warnings,
        error: `نسخه داده‌های ذخیره‌شده (v${rawVersion}) جدیدتر از نسخه فعلی برنامه (v${CURRENT_DB_VERSION}) است. برای جلوگیری از تخریب داده‌ها، بازنویسی خودکار انجام نشد و نسخه پشتیبان نگهداری شد.`,
      };
    }

    const result = sanitizeDatabaseDetailed(parsed);
    if (!result) {
      safeBackupRaw(CORRUPTED_BACKUP_KEY, raw);
      return {
        db: createEmptyDatabase(),
        status: 'corrupted_recovered',
        saveOk: false,
        error: 'ساختار داده‌های ذخیره‌شده آسیب دیده بود؛ نسخه خام قبلی برای بازیابی نگهداری شد.',
      };
    }

    if (result.droppedCount > 0 || result.warnings.length > 0) {
      safeBackupRaw(CORRUPTED_BACKUP_KEY, raw);
      if (rawVersion < CURRENT_DB_VERSION) {
        safeBackupRaw(MIGRATION_BACKUP_KEY, raw);
      }
      return {
        db: result.db,
        status: 'partial_recovered',
        saveOk: false,
        warnings: result.warnings,
        error: `برخی داده‌های ذخیره‌شده ناقص یا دارای تاریخ/ساعت نامعتبر بودند و نسخه خام در پشتیبان محلی ذخیره شد: ${result.warnings[0]}`,
      };
    }

    if (rawVersion < CURRENT_DB_VERSION) {
      safeBackupRaw(MIGRATION_BACKUP_KEY, raw);
      const saveRes = saveDatabase(result.db);
      return {
        db: result.db,
        status: 'migrated',
        saveOk: saveRes.ok,
        quotaExceeded: saveRes.quotaExceeded,
        error: saveRes.ok ? undefined : saveRes.error,
      };
    }

    return { db: result.db, status: 'ok', saveOk: true };
  } catch {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        safeBackupRaw(CORRUPTED_BACKUP_KEY, raw);
      }
    } catch {
      // Best-effort emergency backup
    }
    return {
      db: createEmptyDatabase(),
      status: 'corrupted_recovered',
      saveOk: false,
      error: 'خواندن داده‌های محلی با خطا مواجه شد؛ نسخه خام قبلی برای بازیابی نگهداری شد.',
    };
  }
}

export function loadDatabase(): AppDatabase {
  return loadDatabaseWithStatus().db;
}

export function saveDatabase(
  db: AppDatabase,
  options?: { allowNewerVersionOverwrite?: boolean }
): SaveResult {
  try {
    if (!options?.allowNewerVersionOverwrite) {
      if (db.version > CURRENT_DB_VERSION) {
        return {
          ok: false,
          versionConflict: true,
          error: `امکان ذخیره خودکار روی نسخه جدیدتر دیتابیس (v${db.version}) بدون تایید بازگردانی/پشتیبان وجود ندارد.`,
        };
      }
      const existingVersion = getStoredDbVersion();
      if (existingVersion !== null && existingVersion > CURRENT_DB_VERSION) {
        return {
          ok: false,
          versionConflict: true,
          error: `در حافظه محلی نسخه جدیدتر دیتابیس (v${existingVersion}) وجود دارد و برای جلوگیری از downgrade بازنویسی نشد.`,
        };
      }
    }

    const payload = JSON.stringify({
      ...db,
      version: CURRENT_DB_VERSION,
    });
    localStorage.setItem(STORAGE_KEY, payload);
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err.code === 22 ||
        err.code === 1014);
    return {
      ok: false,
      quotaExceeded: isQuota,
      error: isQuota
        ? 'فضای ذخیره‌ساز مرورگر (LocalStorage) پر شده است. لطفاً فایل پشتیبان JSON دریافت کنید.'
        : 'خطا در ذخیره داده‌ها در حافظه محلی مرورگر.',
    };
  }
}

export function resetToEmptyDatabase(): { db: AppDatabase; saveResult: SaveResult } {
  const empty: AppDatabase = {
    ...createEmptyDatabase(),
    version: CURRENT_DB_VERSION,
  };
  const saveResult = saveDatabase(empty, { allowNewerVersionOverwrite: true });
  return { db: empty, saveResult };
}

export function resetToSampleDatabase(): { db: AppDatabase; saveResult: SaveResult } {
  const sample: AppDatabase = {
    ...createSampleDatabase(),
    version: CURRENT_DB_VERSION,
  };
  const saveResult = saveDatabase(sample, { allowNewerVersionOverwrite: true });
  return { db: sample, saveResult };
}

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      fontFamily: VALID_FONT_CHOICES.has(parsed.fontFamily as FontChoice)
        ? (parsed.fontFamily as FontChoice)
        : DEFAULT_APP_SETTINGS.fontFamily,
      textSize: VALID_TEXT_SIZES.has(parsed.textSize as TextSizeChoice)
        ? (parsed.textSize as TextSizeChoice)
        : DEFAULT_APP_SETTINGS.textSize,
      density: VALID_DENSITIES.has(parsed.density as DensityChoice)
        ? (parsed.density as DensityChoice)
        : DEFAULT_APP_SETTINGS.density,
      accent: VALID_ACCENTS.has(parsed.accent as AccentChoice)
        ? (parsed.accent as AccentChoice)
        : DEFAULT_APP_SETTINGS.accent,
      activeIconColor:
        typeof parsed.activeIconColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(parsed.activeIconColor)
          ? parsed.activeIconColor
          : DEFAULT_APP_SETTINGS.activeIconColor,
      layoutMode: VALID_LAYOUT_MODES.has(parsed.layoutMode as LayoutModeChoice)
        ? (parsed.layoutMode as LayoutModeChoice)
        : DEFAULT_APP_SETTINGS.layoutMode,
      customDurationPresets: Array.isArray(parsed.customDurationPresets)
        ? parsed.customDurationPresets.filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 720)
        : [],
      customMissReasons: Array.isArray(parsed.customMissReasons)
        ? parsed.customMissReasons
            .filter((s) => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 120))
        : [],
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export function saveAppSettings(settings: AppSettings): SaveResult {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.code === 22);
    return {
      ok: false,
      quotaExceeded: isQuota,
      error: isQuota
        ? 'فضای ذخیره‌ساز برای ذخیره تنظیمات پر است.'
        : 'خطا در ذخیره تنظیمات در حافظه محلی.',
    };
  }
}
