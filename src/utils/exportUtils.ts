import { AppDatabase } from '../types';
import { formatJalaliDate, getTodayISO } from './dateUtils';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  const str = String(value ?? '');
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

export function exportBlocksCSV(db: AppDatabase): void {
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
      ? 'موفقیت (راست)'
      : b.state === 'missed'
      ? 'عدم تحقق برنامه (چپ)'
      : 'در انتظار',
    b.focusScore ?? '',
    b.isUnplanned ? 'بله' : 'خیر',
    b.missReasonTag ?? '',
    b.missReasonText ?? '',
  ]);
  const csv = toCsvWithBom(headers, rows);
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
  const headers = ['عنوان', 'حوزه', 'اولویت', 'وضعیت', 'تاریخ ددلاین', 'خروجی / تحویل‌دادنی', 'یادداشت'];
  const rows = db.tasks.map((t) => [
    t.title,
    domainMap.get(t.domainId) ?? t.domainId,
    t.priority === 'high' ? 'بالا' : t.priority === 'medium' ? 'متوسط' : 'پایین',
    t.status === 'completed' ? 'تکمیل‌شده' : t.status === 'in_progress' ? 'در حال انجام' : 'در انتظار',
    formatJalaliDate(t.dueDate),
    t.deliverable,
    t.notes ?? '',
  ]);
  const csv = toCsvWithBom(headers, rows);
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `nazmyar-tasks-${getTodayISO()}.csv`);
}

export function parseImportedDatabase(rawText: string): AppDatabase | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<AppDatabase>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.tasks) || !Array.isArray(parsed.blocks)) return null;
    return {
      version: parsed.version ?? 1,
      hasSampleData: Boolean(parsed.hasSampleData),
      domains: Array.isArray(parsed.domains) && parsed.domains.length > 0 ? parsed.domains : [],
      tasks: parsed.tasks,
      blocks: parsed.blocks,
      incomes: Array.isArray(parsed.incomes) ? parsed.incomes : [],
      fixedCommitments: Array.isArray(parsed.fixedCommitments) ? parsed.fixedCommitments : [],
      variableExpenses: Array.isArray(parsed.variableExpenses) ? parsed.variableExpenses : [],
    };
  } catch {
    return null;
  }
}
