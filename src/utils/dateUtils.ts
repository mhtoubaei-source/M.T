import { FixedCommitment, ReportTimeframe } from '../types';

export const PERSIAN_WEEKDAYS = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنجشنبه',
  'جمعه',
] as const;

export const PERSIAN_MONTH_NAMES = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
] as const;

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + deltaDays);
  const ny = date.getFullYear();
  const nm = String(date.getMonth() + 1).padStart(2, '0');
  const nd = String(date.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function parseISODateLocal(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

export interface JalaliParts {
  year: number;
  month: number;
  day: number;
}

const MAX_DATE_CACHE_SIZE = 1500;

let cachedPartsFormatter: Intl.DateTimeFormat | null | undefined;
let cachedLongFormatter: Intl.DateTimeFormat | null | undefined;
let cachedLongWeekdayFormatter: Intl.DateTimeFormat | null | undefined;
let cachedShortFormatter: Intl.DateTimeFormat | null | undefined;
let cachedMonthYearFormatter: Intl.DateTimeFormat | null | undefined;

function getPartsFormatter(): Intl.DateTimeFormat | null {
  if (cachedPartsFormatter !== undefined) return cachedPartsFormatter;
  try {
    cachedPartsFormatter = new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
  } catch {
    cachedPartsFormatter = null;
  }
  return cachedPartsFormatter;
}

function getLongFormatter(includeWeekday: boolean): Intl.DateTimeFormat | null {
  if (includeWeekday) {
    if (cachedLongWeekdayFormatter !== undefined) return cachedLongWeekdayFormatter;
    try {
      cachedLongWeekdayFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    } catch {
      cachedLongWeekdayFormatter = null;
    }
    return cachedLongWeekdayFormatter;
  }
  if (cachedLongFormatter !== undefined) return cachedLongFormatter;
  try {
    cachedLongFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    cachedLongFormatter = null;
  }
  return cachedLongFormatter;
}

function getShortFormatter(): Intl.DateTimeFormat | null {
  if (cachedShortFormatter !== undefined) return cachedShortFormatter;
  try {
    cachedShortFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    cachedShortFormatter = null;
  }
  return cachedShortFormatter;
}

function getMonthYearFormatter(): Intl.DateTimeFormat | null {
  if (cachedMonthYearFormatter !== undefined) return cachedMonthYearFormatter;
  try {
    cachedMonthYearFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      month: 'long',
      year: 'numeric',
    });
  } catch {
    cachedMonthYearFormatter = null;
  }
  return cachedMonthYearFormatter;
}

const jalaliPartsCache = new Map<string, JalaliParts>();
const jalaliLongCache = new Map<string, string>();
const jalaliShortCache = new Map<string, string>();
const jalaliMonthYearCache = new Map<string, string>();
const jalaliMonthDaysCache = new Map<string, JalaliCalendarDay[]>();

function setBoundedCache<T>(cache: Map<string, T>, key: string, value: T): void {
  if (cache.size >= MAX_DATE_CACHE_SIZE) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(key, value);
}

export function getJalaliParts(isoDate: string): JalaliParts {
  const cached = jalaliPartsCache.get(isoDate);
  if (cached) return cached;

  const date = parseISODateLocal(isoDate);
  const formatter = getPartsFormatter();
  if (!formatter) {
    return { year: 1405, month: 9, day: 15 };
  }
  try {
    const parts = formatter.formatToParts(date);
    const year = Number(parts.find((p) => p.type === 'year')?.value ?? 1405);
    const month = Number(parts.find((p) => p.type === 'month')?.value ?? 1);
    const day = Number(parts.find((p) => p.type === 'day')?.value ?? 1);
    const result = { year, month, day };
    setBoundedCache(jalaliPartsCache, isoDate, result);
    return result;
  } catch {
    return { year: 1405, month: 9, day: 15 };
  }
}

export function getPersianWeekdayIndex(isoDate: string): number {
  const d = parseISODateLocal(isoDate);
  return (d.getDay() + 1) % 7;
}

export function formatJalaliDate(isoDate: string, includeWeekday = false): string {
  if (!isoDate) return '—';
  const cacheKey = `${includeWeekday ? '1' : '0'}:${isoDate}`;
  const cached = jalaliLongCache.get(cacheKey);
  if (cached) return cached;

  const formatter = getLongFormatter(includeWeekday);
  if (!formatter) return isoDate;
  try {
    const formatted = formatter.format(parseISODateLocal(isoDate));
    setBoundedCache(jalaliLongCache, cacheKey, formatted);
    return formatted;
  } catch {
    return isoDate;
  }
}

export function formatJalaliShort(isoDate: string): string {
  if (!isoDate) return '—';
  const cached = jalaliShortCache.get(isoDate);
  if (cached) return cached;

  const formatter = getShortFormatter();
  if (!formatter) return isoDate;
  try {
    const formatted = formatter.format(parseISODateLocal(isoDate));
    setBoundedCache(jalaliShortCache, isoDate, formatted);
    return formatted;
  } catch {
    return isoDate;
  }
}

export function formatJalaliMonthYear(isoDate: string): string {
  if (!isoDate) return '—';
  const cached = jalaliMonthYearCache.get(isoDate);
  if (cached) return cached;

  const formatter = getMonthYearFormatter();
  if (!formatter) return isoDate;
  try {
    const formatted = formatter.format(parseISODateLocal(isoDate));
    setBoundedCache(jalaliMonthYearCache, isoDate, formatted);
    return formatted;
  } catch {
    return isoDate;
  }
}

export function getPersianWeekStartISO(referenceISO: string): string {
  const daysSinceSaturday = getPersianWeekdayIndex(referenceISO);
  return addDaysISO(referenceISO, -daysSinceSaturday);
}

export interface WeekDayInfo {
  iso: string;
  weekdayIndex: number;
  weekdayName: string;
  jalaliShort: string;
  jalaliDay: number;
}

export function getPersianWeekDays(referenceISO: string): WeekDayInfo[] {
  const start = getPersianWeekStartISO(referenceISO);
  return Array.from({ length: 7 }, (_, i) => {
    const iso = addDaysISO(start, i);
    const jp = getJalaliParts(iso);
    return {
      iso,
      weekdayIndex: i,
      weekdayName: PERSIAN_WEEKDAYS[i],
      jalaliShort: formatJalaliShort(iso),
      jalaliDay: jp.day,
    };
  });
}

export interface JalaliCalendarDay {
  iso: string;
  jalaliYear: number;
  jalaliMonth: number;
  jalaliDay: number;
  weekdayIndex: number;
}

export function getJalaliMonthDays(
  targetYear: number,
  targetMonth: number
): JalaliCalendarDay[] {
  const cacheKey = `${targetYear}-${targetMonth}`;
  const cached = jalaliMonthDaysCache.get(cacheKey);
  if (cached) return cached;

  const approxGregYear = targetYear + 621 + (targetMonth >= 10 ? 1 : 0);
  const approxGregMonth = ((targetMonth + 2) % 12) + 1;
  let cursorISO = `${approxGregYear}-${String(approxGregMonth).padStart(2, '0')}-15`;

  for (let i = 0; i < 420; i++) {
    const jp = getJalaliParts(cursorISO);
    if (jp.year === targetYear && jp.month === targetMonth) break;
    const targetVal = targetYear * 12 + targetMonth;
    const curVal = jp.year * 12 + jp.month;
    cursorISO = addDaysISO(cursorISO, curVal < targetVal ? 15 : -15);
  }

  while (getJalaliParts(cursorISO).day > 1) {
    cursorISO = addDaysISO(cursorISO, -1);
    const jp = getJalaliParts(cursorISO);
    if (jp.year !== targetYear || jp.month !== targetMonth) {
      cursorISO = addDaysISO(cursorISO, 1);
      break;
    }
  }

  const days: JalaliCalendarDay[] = [];
  for (let i = 0; i < 32; i++) {
    const jp = getJalaliParts(cursorISO);
    if (jp.year !== targetYear || jp.month !== targetMonth) break;
    days.push({
      iso: cursorISO,
      jalaliYear: jp.year,
      jalaliMonth: jp.month,
      jalaliDay: jp.day,
      weekdayIndex: getPersianWeekdayIndex(cursorISO),
    });
    cursorISO = addDaysISO(cursorISO, 1);
  }
  setBoundedCache(jalaliMonthDaysCache, cacheKey, days);
  return days;
}

export function isDateInRange(
  isoDate: string,
  timeframe: ReportTimeframe,
  referenceISO: string
): boolean {
  if (!isoDate) return false;
  if (timeframe === 'daily') {
    return isoDate === referenceISO;
  }
  if (timeframe === 'weekly') {
    const start = getPersianWeekStartISO(referenceISO);
    const end = addDaysISO(start, 6);
    return isoDate >= start && isoDate <= end;
  }
  const target = getJalaliParts(isoDate);
  const ref = getJalaliParts(referenceISO);
  if (timeframe === 'monthly') {
    return target.year === ref.year && target.month === ref.month;
  }
  return target.year === ref.year;
}

export interface CommitmentAlertInfo {
  severity: 'paid' | 'overdue' | 'due_today' | 'due_soon' | 'upcoming';
  label: string;
  daysDelta: number;
}

export function getCommitmentAlertState(
  commitment: FixedCommitment,
  todayISO: string
): CommitmentAlertInfo {
  if (commitment.status === 'paid') {
    return {
      severity: 'paid',
      label: 'پرداخت‌شده',
      daysDelta: 0,
    };
  }
  const currentDay = getJalaliParts(todayISO).day;
  const delta = commitment.dueDay - currentDay;

  if (delta < 0) {
    return {
      severity: 'overdue',
      label: `معوق (${Math.abs(delta).toLocaleString('fa-IR')} روز گذشته)`,
      daysDelta: delta,
    };
  }
  if (delta === 0) {
    return {
      severity: 'due_today',
      label: 'سررسید امروز',
      daysDelta: 0,
    };
  }
  if (delta <= 5) {
    return {
      severity: 'due_soon',
      label: `${delta.toLocaleString('fa-IR')} روز تا سررسید`,
      daysDelta: delta,
    };
  }
  return {
    severity: 'upcoming',
    label: `${delta.toLocaleString('fa-IR')} روز مانده`,
    daysDelta: delta,
  };
}

export function timeToMinutes(hhmm: string): number {
  if (!hhmm || !hhmm.includes(':')) return 60;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 60;
  return Math.max(60, Math.min(24 * 60 + 59, h * 60 + m));
}

export function minutesTo24hTime(totalMinutes: number): string {
  const clamped = Math.max(60, Math.min(24 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function computeDurationMinutes(startTime: string, endTime: string): number {
  if (!startTime || !endTime) return 60;
  const startM = timeToMinutes(startTime);
  const endM = timeToMinutes(endTime);
  const diff = endM - startM;
  return diff > 0 ? diff : 30;
}

export function getNextDefaultTimeSlot(
  lastEndTime: string,
  lastDurationMinutes: number
): { startTime: string; endTime: string; duration: number } {
  const rawStart = timeToMinutes(lastEndTime);
  const safeDuration = Math.max(10, Math.min(360, lastDurationMinutes || 60));

  if (rawStart >= 24 * 60) {
    const wrappedEnd = Math.min(24 * 60, 60 + safeDuration);
    return {
      startTime: '01:00',
      endTime: minutesTo24hTime(wrappedEnd),
      duration: Math.max(10, wrappedEnd - 60),
    };
  }

  const startM = Math.max(60, rawStart);
  const clampedEnd = Math.min(24 * 60, startM + safeDuration);
  const actualDuration = Math.max(5, clampedEnd - startM);
  return {
    startTime: minutesTo24hTime(startM),
    endTime: minutesTo24hTime(clampedEnd),
    duration: actualDuration,
  };
}
