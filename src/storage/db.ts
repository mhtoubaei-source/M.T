import { createEmptyDatabase, createSampleDatabase, DEFAULT_DOMAINS } from '../data/mockData';
import {
  AppDatabase,
  AppSettings,
  CardThrowState,
  CommitmentStatus,
  DailyBlock,
  DEFAULT_APP_SETTINGS,
  DomainCategory,
  ExpenseNecessity,
  FixedCommitment,
  IncomeEntry,
  TaskItem,
  TaskPriority,
  TaskStatus,
  VariableExpense,
} from '../types';
import { getTodayISO } from '../utils/dateUtils';

export const STORAGE_KEY = 'nazmyar_app_db_v1';
export const CORRUPTED_BACKUP_KEY = 'nazmyar_corrupted_backup_v1';
export const SETTINGS_KEY = 'nazmyar_settings_v1';
export const CURRENT_DB_VERSION = 2;

export interface SaveResult {
  ok: boolean;
  quotaExceeded?: boolean;
  error?: string;
}

export interface DatabaseLoadResult {
  db: AppDatabase;
  status: 'ok' | 'migrated' | 'initialized' | 'corrupted_recovered';
  error?: string;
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
const VALID_CARD_STATES = new Set<CardThrowState>(['pending', 'done', 'missed']);
const VALID_EXPENSE_NECESSITY = new Set<ExpenseNecessity>(['essential', 'discretionary']);
const VALID_COMMITMENT_STATUS = new Set<CommitmentStatus>(['paid', 'pending']);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM_RE = /^([01]?\d|2[0-4]):([0-5]\d)$/;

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

function cleanISODate(val: unknown, fallback: string): string {
  if (typeof val === 'string' && ISO_DATE_RE.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function cleanHHMM(val: unknown, fallback: string): string {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (HHMM_RE.test(trimmed)) {
      const [h, m] = trimmed.split(':').map(Number);
      const clampedH = Math.max(1, Math.min(24, h));
      return `${String(clampedH).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  return fallback;
}

export function sanitizeDatabase(
  raw: unknown,
  options?: { preserveEmptyDomains?: boolean }
): AppDatabase | null {
  if (!isRecord(raw)) return null;

  const fallbackToday = getTodayISO();

  const rawDomains = Array.isArray(raw.domains) ? raw.domains : [];
  const domains: DomainCategory[] = [];
  for (const item of rawDomains) {
    if (!isRecord(item)) continue;
    const id = cleanString(item.id, '', 80);
    const name = cleanString(item.name, '', 120);
    if (!id || !name) continue;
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
  const tasks: TaskItem[] = [];
  for (const item of rawTasks) {
    if (!isRecord(item)) continue;
    const id = cleanString(item.id, '', 80);
    const title = cleanString(item.title, '', 200);
    if (!id || !title) continue;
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
      dueDate: cleanISODate(item.dueDate, fallbackToday),
      deliverable: cleanString(item.deliverable, '', 300),
      notes: cleanOptionalString(item.notes, 1000),
      createdAt: cleanISODate(item.createdAt, fallbackToday),
    });
  }

  const rawBlocks = Array.isArray(raw.blocks) ? raw.blocks : [];
  const blocks: DailyBlock[] = [];
  for (const item of rawBlocks) {
    if (!isRecord(item)) continue;
    const id = cleanString(item.id, '', 80);
    const title = cleanString(item.title, '', 200);
    if (!id || !title) continue;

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

    blocks.push({
      id,
      date: cleanISODate(item.date, fallbackToday),
      title,
      domainId: cleanString(item.domainId, finalDomains[0]?.id ?? 'academic', 80),
      startTime: cleanHHMM(item.startTime, '08:00'),
      endTime: cleanHHMM(item.endTime, '09:00'),
      targetMinutes: Math.round(cleanNumber(item.targetMinutes, 60, 0, 1440)),
      isUnplanned: Boolean(item.isUnplanned),
      linkedTaskId: cleanOptionalString(item.linkedTaskId, 80),
      deliverableNote: cleanOptionalString(item.deliverableNote, 400),
      state,
      actualMinutes,
      focusScore,
      missReasonTag: cleanOptionalString(item.missReasonTag, 120),
      missReasonText: cleanOptionalString(item.missReasonText, 500),
      resolvedAt: cleanOptionalString(item.resolvedAt, 64),
      isDistinctive: Boolean(item.isDistinctive),
    });
  }

  const rawIncomes = Array.isArray(raw.incomes) ? raw.incomes : [];
  const incomes: IncomeEntry[] = [];
  for (const item of rawIncomes) {
    if (!isRecord(item)) continue;
    const id = cleanString(item.id, '', 80);
    const source = cleanString(item.source, '', 200);
    if (!id || !source) continue;
    incomes.push({
      id,
      source,
      amount: Math.round(cleanNumber(item.amount, 0, 0, 1e14)),
      date: cleanISODate(item.date, fallbackToday),
      description: cleanString(item.description, '', 500),
    });
  }

  const rawFixed = Array.isArray(raw.fixedCommitments) ? raw.fixedCommitments : [];
  const fixedCommitments: FixedCommitment[] = [];
  for (const item of rawFixed) {
    if (!isRecord(item)) continue;
    const id = cleanString(item.id, '', 80);
    const title = cleanString(item.title, '', 200);
    if (!id || !title) continue;
    fixedCommitments.push({
      id,
      title,
      amount: Math.round(cleanNumber(item.amount, 0, 0, 1e14)),
      dueDay: Math.round(cleanNumber(item.dueDay, 1, 1, 31)),
      category: cleanString(item.category, 'سایر', 100),
      status: VALID_COMMITMENT_STATUS.has(item.status as CommitmentStatus)
        ? (item.status as CommitmentStatus)
        : 'pending',
      lastPaidDate: item.lastPaidDate ? cleanISODate(item.lastPaidDate, fallbackToday) : undefined,
      notes: cleanOptionalString(item.notes, 500),
    });
  }

  const rawVariable = Array.isArray(raw.variableExpenses) ? raw.variableExpenses : [];
  const variableExpenses: VariableExpense[] = [];
  for (const item of rawVariable) {
    if (!isRecord(item)) continue;
    const id = cleanString(item.id, '', 80);
    const title = cleanString(item.title, '', 200);
    if (!id || !title) continue;
    variableExpenses.push({
      id,
      title,
      amount: Math.round(cleanNumber(item.amount, 0, 0, 1e14)),
      date: cleanISODate(item.date, fallbackToday),
      category: cleanString(item.category, 'سایر', 100),
      necessity: VALID_EXPENSE_NECESSITY.has(item.necessity as ExpenseNecessity)
        ? (item.necessity as ExpenseNecessity)
        : 'essential',
      description: cleanOptionalString(item.description, 500),
    });
  }

  return {
    version: CURRENT_DB_VERSION,
    hasSampleData: Boolean(raw.hasSampleData),
    domains: finalDomains,
    tasks,
    blocks,
    incomes,
    fixedCommitments,
    variableExpenses,
  };
}

export function loadDatabaseWithStatus(): DatabaseLoadResult {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const sample = createSampleDatabase();
      sample.version = CURRENT_DB_VERSION;
      saveDatabase(sample);
      return { db: sample, status: 'initialized' };
    }

    const parsed = JSON.parse(raw) as unknown;
    const rawVersion = isRecord(parsed) && typeof parsed.version === 'number' ? parsed.version : 1;
    const sanitized = sanitizeDatabase(parsed);
    if (!sanitized) {
      try {
        localStorage.setItem(CORRUPTED_BACKUP_KEY, raw);
      } catch {
        // Best-effort emergency backup
      }
      return {
        db: createEmptyDatabase(),
        status: 'corrupted_recovered',
        error: 'ساختار داده‌های ذخیره‌شده آسیب دیده بود؛ نسخه خام پشتیبان نگهداری شد.',
      };
    }

    if (rawVersion < CURRENT_DB_VERSION) {
      saveDatabase(sanitized);
      return { db: sanitized, status: 'migrated' };
    }

    return { db: sanitized, status: 'ok' };
  } catch {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        localStorage.setItem(CORRUPTED_BACKUP_KEY, raw);
      }
    } catch {
      // Best-effort emergency backup
    }
    return {
      db: createEmptyDatabase(),
      status: 'corrupted_recovered',
      error: 'خواندن داده‌های محلی با خطا مواجه شد؛ نسخه خام قبلی برای بازیابی نگهداری شد.',
    };
  }
}

export function loadDatabase(): AppDatabase {
  return loadDatabaseWithStatus().db;
}

export function saveDatabase(db: AppDatabase): SaveResult {
  try {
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
  const saveResult = saveDatabase(empty);
  return { db: empty, saveResult };
}

export function resetToSampleDatabase(): { db: AppDatabase; saveResult: SaveResult } {
  const sample: AppDatabase = {
    ...createSampleDatabase(),
    version: CURRENT_DB_VERSION,
  };
  const saveResult = saveDatabase(sample);
  return { db: sample, saveResult };
}

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      fontFamily: parsed.fontFamily ?? DEFAULT_APP_SETTINGS.fontFamily,
      textSize: parsed.textSize ?? DEFAULT_APP_SETTINGS.textSize,
      density: parsed.density ?? DEFAULT_APP_SETTINGS.density,
      accent: parsed.accent ?? DEFAULT_APP_SETTINGS.accent,
      activeIconColor:
        typeof parsed.activeIconColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(parsed.activeIconColor)
          ? parsed.activeIconColor
          : DEFAULT_APP_SETTINGS.activeIconColor,
      layoutMode: parsed.layoutMode ?? DEFAULT_APP_SETTINGS.layoutMode,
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
