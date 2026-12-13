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

const STRICT_ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidISODate(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  const match = STRICT_ISO_DATE_RE.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export function addDaysISO(isoDate: string, deltaDays: number): string {
  const safeBase = isValidISODate(isoDate) ? isoDate.trim() : getTodayISO();
  const safeDelta = Number.isFinite(deltaDays) ? Math.trunc(deltaDays) : 0;
  const [y, m, d] = safeBase.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + safeDelta);
  const ny = date.getFullYear();
  const nm = String(date.getMonth() + 1).padStart(2, '0');
  const nd = String(date.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function parseISODateLocal(isoDate: string): Date {
  const safeBase = isValidISODate(isoDate) ? isoDate.trim() : getTodayISO();
  const [y, m, d] = safeBase.split('-').map(Number);
  return new Date(y, m - 1, d);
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
  if (!isValidISODate(isoDate)) return false;
  const safeRef = isValidISODate(referenceISO) ? referenceISO : getTodayISO();
  if (timeframe === 'daily') {
    return isoDate === safeRef;
  }
  if (timeframe === 'weekly') {
    const start = getPersianWeekStartISO(safeRef);
    const end = addDaysISO(start, 6);
    return isoDate >= start && isoDate <= end;
  }
  const target = getJalaliParts(isoDate);
  const ref = getJalaliParts(safeRef);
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

const STRICT_HHMM_RE = /^([01]?\d|2[0-4]):([0-5]\d)$/;

export interface TimeValidationOptions {
  allow24AsEnd?: boolean;
}

export function timeToMinutes(
  hhmm: string,
  options?: TimeValidationOptions
): number | null {
  if (typeof hhmm !== 'string') return null;
  const trimmed = hhmm.trim();
  if (!trimmed) return null;
  const match = STRICT_HHMM_RE.exec(trimmed);
  if (!match) return null;

  const h = Number(match[1]);
  const m = Number(match[2]);

  if (h === 24) {
    if (m === 0 && options?.allow24AsEnd === true) {
      return 24 * 60;
    }
    return null;
  }

  return h * 60 + m;
}

export function minutesTo24hTime(
  totalMinutes: number,
  options?: TimeValidationOptions
): string | null {
  if (typeof totalMinutes !== 'number' || !Number.isFinite(totalMinutes)) {
    return null;
  }
  const rounded = Math.round(totalMinutes);
  const maxAllowed = options?.allow24AsEnd ? 24 * 60 : 24 * 60 - 1;
  if (rounded < 0 || rounded > maxAllowed) {
    return null;
  }
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function computeDurationMinutes(
  startTime: string,
  endTime: string
): number | null {
  const startM = timeToMinutes(startTime, { allow24AsEnd: false });
  const endM = timeToMinutes(endTime, { allow24AsEnd: true });
  if (startM === null || endM === null) return null;
  const diff = endM - startM;
  return diff > 0 ? diff : null;
}

export interface TimeRangeValidationResult {
  valid: boolean;
  startMinutes: number | null;
  endMinutes: number | null;
  durationMinutes: number | null;
  normalizedStart: string;
  normalizedEnd: string;
  error: string | null;
}

export function normalizeHHMM(raw: string, allow24AsEnd = false): string {
  const trimmed = (raw ?? '').trim();
  const mins = timeToMinutes(trimmed, { allow24AsEnd });
  if (mins === null) return trimmed;
  return minutesTo24hTime(mins, { allow24AsEnd }) ?? trimmed;
}

export function validateTimeRange(
  startTime: string,
  endTime: string
): TimeRangeValidationResult {
  const trimmedStart = (startTime ?? '').trim();
  const trimmedEnd = (endTime ?? '').trim();
  const startMinutes = timeToMinutes(trimmedStart, { allow24AsEnd: false });
  const endMinutes = timeToMinutes(trimmedEnd, { allow24AsEnd: true });

  if (startMinutes === null) {
    return {
      valid: false,
      startMinutes: null,
      endMinutes,
      durationMinutes: null,
      normalizedStart: trimmedStart,
      normalizedEnd: endMinutes !== null ? normalizeHHMM(trimmedEnd, true) : trimmedEnd,
      error:
        'ساعت شروع نامعتبر است؛ بازه مجاز 00:00 تا 23:59 است (24:00 فقط برای ساعت پایان مجاز است).',
    };
  }

  if (endMinutes === null) {
    return {
      valid: false,
      startMinutes,
      endMinutes: null,
      durationMinutes: null,
      normalizedStart: normalizeHHMM(trimmedStart, false),
      normalizedEnd: trimmedEnd,
      error:
        'ساعت پایان نامعتبر است؛ بازه مجاز 00:00 تا 24:00 است (مقادیر مانند 24:59 یا 25:00 مجاز نیستند).',
    };
  }

  if (endMinutes <= startMinutes) {
    return {
      valid: false,
      startMinutes,
      endMinutes,
      durationMinutes: null,
      normalizedStart: normalizeHHMM(trimmedStart, false),
      normalizedEnd: normalizeHHMM(trimmedEnd, true),
      error: 'ساعت پایان باید بعد از ساعت شروع (و حداکثر تا 24:00) باشد.',
    };
  }

  return {
    valid: true,
    startMinutes,
    endMinutes,
    durationMinutes: endMinutes - startMinutes,
    normalizedStart: normalizeHHMM(trimmedStart, false),
    normalizedEnd: normalizeHHMM(trimmedEnd, true),
    error: null,
  };
}

export function hasDuplicatePlannedBlock(
  blocks: ReadonlyArray<{
    date: string;
    startTime: string;
    endTime: string;
    title: string;
    isUnplanned?: boolean;
  }>,
  date: string,
  startTime: string,
  endTime: string,
  title: string
): boolean {
  const normalizedTitle = title.trim().toLowerCase();
  if (!normalizedTitle) return false;
  return blocks.some(
    (b) =>
      !b.isUnplanned &&
      b.date === date &&
      b.startTime === startTime &&
      b.endTime === endTime &&
      b.title.trim().toLowerCase() === normalizedTitle
  );
}

export function getNextDefaultTimeSlot(
  lastEndTime: string,
  lastDurationMinutes: number
): { startTime: string; endTime: string; duration: number } {
  const safeDuration =
    typeof lastDurationMinutes === 'number' &&
    Number.isFinite(lastDurationMinutes) &&
    lastDurationMinutes > 0
      ? Math.max(10, Math.min(360, Math.round(lastDurationMinutes)))
      : 60;

  const parsedEnd = timeToMinutes(lastEndTime, { allow24AsEnd: true });
  if (parsedEnd === null) {
    const defaultEnd = minutesTo24hTime(Math.min(24 * 60, 8 * 60 + safeDuration), {
      allow24AsEnd: true,
    })!;
    return {
      startTime: '08:00',
      endTime: defaultEnd,
      duration: Math.min(24 * 60 - 8 * 60, safeDuration),
    };
  }

  if (parsedEnd >= 24 * 60) {
    const wrappedEndM = Math.min(24 * 60, safeDuration);
    return {
      startTime: '00:00',
      endTime: minutesTo24hTime(wrappedEndM, { allow24AsEnd: true })!,
      duration: Math.max(10, wrappedEndM),
    };
  }

  const startM = parsedEnd;
  const clampedEnd = Math.min(24 * 60, startM + safeDuration);
  const actualDuration = Math.max(1, clampedEnd - startM);
  return {
    startTime: minutesTo24hTime(startM)!,
    endTime: minutesTo24hTime(clampedEnd, { allow24AsEnd: true })!,
    duration: actualDuration,
  };
}

export interface HourlyOccupancySlot<T = { startTime: string; endTime: string }> {
  h: number;
  hhStr: string;
  slotStartMinute: number;
  slotEndMinute: number;
  rangeLabel: string;
  matched: T[];
  occupiedMinutes: number;
  occupancyPercentage: number;
}

export function getHourlySlotWindow(slotHour: number): [number, number] {
  if (slotHour === 24) return [0, 60];
  return [slotHour * 60, (slotHour + 1) * 60];
}

export function computeUnionMinutes(
  intervals: ReadonlyArray<{ start: number; end: number }>
): number {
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

export function computeHourlyOccupancySlots<T extends { startTime: string; endTime: string }>(
  dayBlocks: ReadonlyArray<T>
): Array<HourlyOccupancySlot<T>> {
  const validTimedBlocks: Array<{ block: T; startM: number; endM: number }> = [];
  for (const b of dayBlocks) {
    const sM = timeToMinutes(b.startTime, { allow24AsEnd: false });
    const eM = timeToMinutes(b.endTime, { allow24AsEnd: true });
    if (sM === null || eM === null || eM <= sM) continue;
    validTimedBlocks.push({ block: b, startM: sM, endM: eM });
  }

  return Array.from({ length: 24 }, (_, i) => {
    const h = i + 1;
    const hhStr = String(h).padStart(2, '0');
    const [slotStart, slotEnd] = getHourlySlotWindow(h);
    const matched: T[] = [];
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
    const occupancyPercentage = Math.min(
      100,
      Math.max(0, Math.round((occupiedMinutes / 60) * 100))
    );
    const rangeLabel =
      h === 24 ? '00:00 تا 01:00' : `${hhStr}:00 تا ${String(h + 1).padStart(2, '0')}:00`;

    return {
      h,
      hhStr,
      slotStartMinute: slotStart,
      slotEndMinute: slotEnd,
      rangeLabel,
      matched,
      occupiedMinutes,
      occupancyPercentage,
    };
  });
}
