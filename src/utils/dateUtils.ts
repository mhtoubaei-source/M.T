import { FixedCommitment, ReportTimeframe } from '../types';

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

export function getJalaliParts(isoDate: string): JalaliParts {
  const date = parseISODateLocal(isoDate);
  try {
    const formatter = new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
    const parts = formatter.formatToParts(date);
    const year = Number(parts.find((p) => p.type === 'year')?.value ?? 1405);
    const month = Number(parts.find((p) => p.type === 'month')?.value ?? 1);
    const day = Number(parts.find((p) => p.type === 'day')?.value ?? 1);
    return { year, month, day };
  } catch {
    return { year: 1405, month: 9, day: 15 };
  }
}

export function formatJalaliDate(isoDate: string, includeWeekday = false): string {
  if (!isoDate) return '—';
  const date = parseISODateLocal(isoDate);
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      weekday: includeWeekday ? 'long' : undefined,
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return isoDate;
  }
}

export function formatJalaliShort(isoDate: string): string {
  if (!isoDate) return '—';
  const date = parseISODateLocal(isoDate);
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return isoDate;
  }
}

export function getPersianWeekStartISO(referenceISO: string): string {
  const d = parseISODateLocal(referenceISO);
  // In Persian calendar, week starts on Saturday (JS getDay() === 6)
  const daysSinceSaturday = (d.getDay() + 1) % 7;
  return addDaysISO(referenceISO, -daysSinceSaturday);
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

export function computeDurationMinutes(startTime: string, endTime: string): number {
  if (!startTime || !endTime) return 60;
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN)) return 60;
  const diff = eh * 60 + em - (sh * 60 + sm);
  return diff > 0 ? diff : 30;
}
