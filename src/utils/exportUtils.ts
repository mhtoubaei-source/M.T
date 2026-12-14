import { sanitizeDatabase } from '../storage/db';
import { AppDatabase } from '../types';
import { formatJalaliDate, getTodayISO } from './dateUtils';
import { getBlockMissReasons } from './formatters';
import { computeTaskProgressAnalytics } from './taskProgressAnalytics';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

export function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  let str = String(value ?? '');
  if (typeof value === 'string' && /^[\s\u00A0]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvWithBom(headers: string[], rows: Array<Array<string | number | boolean | undefined | null>>): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export function exportDatabaseJSON(db: AppDatabase): void {
  const json = JSON.stringify(db, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `nazmyar-backup-${getTodayISO()}.json`);
}

export function buildBlocksCSV(db: AppDatabase): string {
  const domainMap = new Map(db.domains.map((d) => [d.id, d.name]));
  const headers = [
    'تاریخ میلادی',
    'تاریخ شمسی',
    'عنوان برنامه',
    'حوزه',
    'ساعت شروع',
    'ساعت پایان',
    'زمان هدف (دقیقه)',
    'زمان واقعی (دقیقه)',
    'وضعیت ثبت',
    'امتیاز تمرکز (۱ تا ۵)',
    'خارج از برنامه',
    'دلیل عدم تحقق برنامه',
    'توضیحات',
  ];
  const rows = db.blocks.map((b) => [
    b.date,
    formatJalaliDate(b.date),
    b.title,
    domainMap.get(b.domainId) ?? b.domainId,
    b.startTime,
    b.endTime,
    b.targetMinutes,
    b.actualMinutes ?? '',
    b.state === 'done'
      ? 'موفقیت'
      : b.state === 'missed'
      ? 'عدم تحقق برنامه'
      : 'در انتظار',
    b.focusScore ?? '',
    b.isUnplanned ? 'بله' : 'خیر',
    getBlockMissReasons(b).join('، '),
    b.missReasonText ?? '',
  ]);
  return toCsvWithBom(headers, rows);
}

export function exportBlocksCSV(db: AppDatabase): void {
  const csv = buildBlocksCSV(db);
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `nazmyar-blocks-${getTodayISO()}.csv`);
}

export function exportFinanceCSV(db: AppDatabase): void {
  const headers = [
    'نوع رکورد',
    'عنوان / منبع',
    'دسته‌بندی',
    'ضروری / اختیاری',
    'مبلغ (تومان)',
    'تاریخ / سررسید',
    'وضعیت',
    'توضیحات',
  ];
  const rows: Array<Array<string | number>> = [
    ...db.incomes.map((inc) => [
      'درآمد',
      inc.source,
      'ورودی',
      '—',
      inc.amount,
      formatJalaliDate(inc.date),
      'دریافت‌شده',
      inc.description,
    ]),
    ...db.fixedCommitments.map((fix) => [
      'تعهد ثابت / قسط',
      fix.title,
      fix.category,
      'ضروری (ثابت)',
      fix.amount,
      `روز ${fix.dueDay} هر ماه`,
      fix.status === 'paid' ? 'پرداخت‌شده' : 'در انتظار',
      fix.notes ?? '',
    ]),
    ...db.variableExpenses.map((exp) => [
      'هزینه متغیر',
      exp.title,
      exp.category,
      exp.necessity === 'essential' ? 'ضروری' : 'اختیاری',
      exp.amount,
      formatJalaliDate(exp.date),
      'ثبت‌شده',
      exp.description ?? '',
    ]),
  ];
  const csv = toCsvWithBom(headers, rows);
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `nazmyar-finance-${getTodayISO()}.csv`);
}

export function exportTasksCSV(db: AppDatabase): void {
  const domainMap = new Map(db.domains.map((d) => [d.id, d.name]));
  const today = getTodayISO();
  const headers = [
    'عنوان',
    'حوزه',
    'اولویت',
    'وضعیت',
    'تاریخ ددلاین',
    'خروجی / تحویل‌دادنی',
    'یادداشت',
    'هدف روزانه (دقیقه)',
    'پیشرفت مراحل',
    'کل زمان صرف‌شده واقعی (دقیقه)',
  ];
  const rows = db.tasks.map((t) => {
    const analytics = computeTaskProgressAnalytics({
      task: t,
      taskTimeLogs: db.taskTimeLogs,
      blocks: db.blocks,
      selectedDate: today,
    });
    const milestoneSummary =
      analytics.milestoneStats.totalCount > 0
        ? `${analytics.milestoneStats.completedCount} از ${analytics.milestoneStats.totalCount} (${analytics.milestoneStats.completionPercent}%)`
        : 'اطلاعات کافی ثبت نشده';
    return [
      t.title,
      domainMap.get(t.domainId) ?? t.domainId,
      t.priority === 'high' ? 'بالا' : t.priority === 'medium' ? 'متوسط' : 'پایین',
      t.status === 'completed' ? 'تکمیل‌شده' : t.status === 'in_progress' ? 'در حال انجام' : 'در انتظار',
      formatJalaliDate(t.dueDate),
      t.deliverable,
      t.notes ?? '',
      t.dailyTargetMinutes ?? 'نامشخص',
      milestoneSummary,
      analytics.totalActualMinutes,
    ];
  });
  const csv = toCsvWithBom(headers, rows);
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `nazmyar-tasks-${getTodayISO()}.csv`);
}

export function parseImportedDatabase(rawText: string): AppDatabase | null {
  try {
    if (!rawText || rawText.length > 10 * 1024 * 1024) return null;
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const candidate = parsed as Partial<AppDatabase>;
    if (!Array.isArray(candidate.tasks) || !Array.isArray(candidate.blocks)) return null;
    return sanitizeDatabase(parsed, { preserveEmptyDomains: true });
  } catch {
    return null;
  }
}
