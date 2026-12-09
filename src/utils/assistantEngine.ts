import { AppDatabase, DailyBlock, NavTab } from '../types';
import {
  formatJalaliShort,
  getCommitmentAlertState,
  getPersianWeekdayIndex,
  getTodayISO,
  PERSIAN_WEEKDAYS,
  timeToMinutes,
} from './dateUtils';
import { formatCurrency, formatMinutesToPersian, formatScore } from './formatters';

export type AssistantSeverity = 'alert' | 'warning' | 'suggestion' | 'positive';
export type AssistantCategory =
  | 'تداخل زمانی'
  | 'بار کاری و استراحت'
  | 'الگوی تمرکز و زمان'
  | 'مدیریت مالی'
  | 'نظم اجرایی';

export interface AssistantInsight {
  id: string;
  severity: AssistantSeverity;
  category: AssistantCategory;
  title: string;
  message: string;
  suggestion: string;
  actionLabel?: string;
  actionTab?: NavTab;
}

function getTimeBucketLabel(hhmm: string): string {
  const m = timeToMinutes(hhmm);
  if (m === null) return 'نامشخص';
  const hour = Math.floor(m / 60);
  if (hour < 6) return 'بامداد (۰۰:۰۰ تا ۰۶:۰۰)';
  if (hour < 12) return 'صبح (۰۶:۰۰ تا ۱۲:۰۰)';
  if (hour < 17) return 'ظهر و بعدازظهر (۱۲:۰۰ تا ۱۷:۰۰)';
  return 'عصر و شب (۱۷:۰۰ تا ۲۴:۰۰)';
}

export function analyzeDatabaseOffline(db: AppDatabase): AssistantInsight[] {
  const insights: AssistantInsight[] = [];
  const today = getTodayISO();

  // 1. Detect 24h Time Overlaps on upcoming/today dates
  const plannedByDate = new Map<string, DailyBlock[]>();
  db.blocks
    .filter((b) => !b.isUnplanned && b.date >= today && b.startTime && b.endTime)
    .forEach((b) => {
      const list = plannedByDate.get(b.date) ?? [];
      list.push(b);
      plannedByDate.set(b.date, list);
    });

  plannedByDate.forEach((dayList, date) => {
    const sorted = [...dayList].sort(
      (a, b) => (timeToMinutes(a.startTime) ?? Number.MAX_SAFE_INTEGER) - (timeToMinutes(b.startTime) ?? Number.MAX_SAFE_INTEGER)
    );
    for (let i = 0; i < sorted.length - 1; i++) {
      const curr = sorted[i];
      const next = sorted[i + 1];
      const currEnd = timeToMinutes(curr.endTime, { allow24AsEnd: true });
      const nextStart = timeToMinutes(next.startTime);
      if (currEnd !== null && nextStart !== null && currEnd > nextStart) {
        insights.push({
          id: `overlap_${curr.id}_${next.id}`,
          severity: 'alert',
          category: 'تداخل زمانی',
          title: `تداخل زمانی در ${formatJalaliShort(date)}`,
          message: `برنامه «${curr.title}» (${curr.startTime} تا ${curr.endTime}) با «${next.title}» (${next.startTime} تا ${next.endTime}) هم‌پوشانی دارد.`,
          suggestion:
            'در بخش «برنامه» ساعت شروع برنامه دوم را حداقل ۱۵ دقیقه پس از پایان برنامه اول تنظیم کنید.',
          actionLabel: 'اصلاح در بخش برنامه',
          actionTab: 'schedule',
        });
      }
    }
  });

  // 2. Detect Overloaded Days (> 450 mins or >= 6 planned blocks on today/upcoming)
  plannedByDate.forEach((dayList, date) => {
    const totalMins = dayList.reduce((s, b) => s + b.targetMinutes, 0);
    if (totalMins > 450 || dayList.length >= 6) {
      insights.push({
        id: `overload_${date}`,
        severity: 'warning',
        category: 'بار کاری و استراحت',
        title: `روز پرفشار در ${formatJalaliShort(date)}`,
        message: `برای این روز ${dayList.length.toLocaleString('fa-IR')} برنامه به مدت مجموع ${formatMinutesToPersian(totalMins)} ثبت شده است.`,
        suggestion:
          'برای جلوگیری از خستگی و کاهش «عدم تحقق برنامه»، بخشی از کارهای با اولویت کمتر را به روزهای خلوت‌تر هفته منتقل کنید.',
        actionLabel: 'بازبینی برنامه هفته',
        actionTab: 'schedule',
      });
    }
  });

  // 3. Peak Focus Window vs Repeated "عدم تحقق برنامه" Window
  const doneWithFocus = db.blocks.filter(
    (b) => b.state === 'done' && typeof b.focusScore === 'number' && b.startTime
  );
  const bucketStats = new Map<string, { focusSum: number; focusCount: number; done: number; missed: number }>();

  db.blocks
    .filter((b) => b.state !== 'pending' && b.startTime)
    .forEach((b) => {
      const bucket = getTimeBucketLabel(b.startTime);
      const cur = bucketStats.get(bucket) ?? {
        focusSum: 0,
        focusCount: 0,
        done: 0,
        missed: 0,
      };
      if (b.state === 'done') {
        cur.done += 1;
        if (typeof b.focusScore === 'number') {
          cur.focusSum += b.focusScore;
          cur.focusCount += 1;
        }
      } else {
        cur.missed += 1;
      }
      bucketStats.set(bucket, cur);
    });

  let bestBucket: { label: string; avg: number } | null = null;
  let worstMissedBucket: { label: string; missed: number; total: number } | null = null;

  bucketStats.forEach((st, label) => {
    if (st.focusCount >= 1) {
      const avg = st.focusSum / st.focusCount;
      if (!bestBucket || avg > bestBucket.avg) {
        bestBucket = { label, avg };
      }
    }
    const total = st.done + st.missed;
    if (st.missed >= 2 && (!worstMissedBucket || st.missed > worstMissedBucket.missed)) {
      worstMissedBucket = { label, missed: st.missed, total };
    }
  });

  if (worstMissedBucket !== null) {
    const wb = worstMissedBucket as { label: string; missed: number; total: number };
    const bestText = bestBucket
      ? `بهترین میانگین تمرکز شما در بازه «${(bestBucket as { label: string; avg: number }).label}» با امتیاز ${formatScore((bestBucket as { label: string; avg: number }).avg)} از ۵ بوده است.`
      : 'ساعت‌های آغاز روز معمولاً بازدهی بالاتری دارند.';
    insights.push({
      id: 'pattern_missed_window',
      severity: 'suggestion',
      category: 'الگوی تمرکز و زمان',
      title: `تکرار «عدم تحقق برنامه» در بازه ${wb.label}`,
      message: `${wb.missed.toLocaleString('fa-IR')} مورد از عدم تحقق برنامه‌ها در این بازه زمانی رخ داده است. ${bestText}`,
      suggestion:
        'کارهای نیازمند تمرکز عمیق (تحصیلی و پروژه‌های کلیدی) را به بازه پربازده‌تر منتقل کنید و در ساعات کم‌انرژی کارهای سبک‌تر بگذارید.',
      actionLabel: 'مشاهده گزارش عملکرد',
      actionTab: 'reports',
    });
  } else if (bestBucket && doneWithFocus.length >= 3) {
    const bb = bestBucket as { label: string; avg: number };
    insights.push({
      id: 'peak_focus_window',
      severity: 'positive',
      category: 'الگوی تمرکز و زمان',
      title: `اوج تمرکز شما: ${bb.label}`,
      message: `میانگین تمرکز شما در این بازه زمانی ${formatScore(bb.avg)} از ۵ ثبت شده است.`,
      suggestion:
        'مهم‌ترین خروجی‌های روزانه و وظایف اولویت بالا را در همین بازه زمانی زمان‌بندی کنید.',
      actionLabel: 'تنظیم در برنامه',
      actionTab: 'schedule',
    });
  }

  // 4. Weekday Pattern for Missed Blocks
  const missedByWeekday = new Map<number, number>();
  db.blocks
    .filter((b) => b.state === 'missed')
    .forEach((b) => {
      const wd = getPersianWeekdayIndex(b.date);
      missedByWeekday.set(wd, (missedByWeekday.get(wd) ?? 0) + 1);
    });
  let topMissedDay: { wd: number; count: number } | null = null;
  missedByWeekday.forEach((count, wd) => {
    if (count >= 2 && (!topMissedDay || count > topMissedDay.count)) {
      topMissedDay = { wd, count };
    }
  });
  if (topMissedDay !== null) {
    const td = topMissedDay as { wd: number; count: number };
    insights.push({
      id: `weekday_missed_${td.wd}`,
      severity: 'suggestion',
      category: 'نظم اجرایی',
      title: `تکرار عدم تحقق در روزهای ${PERSIAN_WEEKDAYS[td.wd]}`,
      message: `در روزهای ${PERSIAN_WEEKDAYS[td.wd]} مجموعاً ${td.count.toLocaleString('fa-IR')} مورد عدم تحقق برنامه ثبت شده است.`,
      suggestion: `برای ${PERSIAN_WEEKDAYS[td.wd]}ها بافر زمانی (فاصله استراحت ۳۰ دقیقه‌ای بین کارها) در نظر بگیرید.`,
      actionLabel: 'مرور تقویم حرارتی در گزارش',
      actionTab: 'reports',
    });
  }

  // 5. Life / Rest Balance Care Alert
  const upcomingLifeBlocks = db.blocks.filter(
    (b) => b.domainId === 'life' && b.date >= today
  );
  const upcomingHeavyWorkStudy = db.blocks.filter(
    (b) => (b.domainId === 'academic' || b.domainId === 'work') && b.date >= today
  );
  if (upcomingHeavyWorkStudy.length >= 4 && upcomingLifeBlocks.length === 0) {
    insights.push({
      id: 'care_life_balance',
      severity: 'warning',
      category: 'بار کاری و استراحت',
      title: 'هشدار مراقبتی: جای خالی فعالیت‌های زندگی و بازیابی',
      message: `${upcomingHeavyWorkStudy.length.toLocaleString('fa-IR')} برنامه کاری و تحصیلی پیش رو دارید، اما هیچ بلاک زمانی برای «زندگی» یا استراحت ثبت نشده است.`,
      suggestion:
        'حداقل ۳۰ تا ۴۰ دقیقه پیاده‌روی، ورزش یا زمان استراحت در برنامه هفته اضافه کنید.',
      actionLabel: 'افزودن به برنامه',
      actionTab: 'schedule',
    });
  }

  // 6. Financial Care Alerts (Commitments + Discretionary Ratio + Liquidity)
  const urgentCommitments = db.fixedCommitments
    .map((c) => ({ c, alert: getCommitmentAlertState(c, today) }))
    .filter(
      (x) =>
        x.alert.severity === 'overdue' ||
        x.alert.severity === 'due_today' ||
        x.alert.severity === 'due_soon'
    );

  if (urgentCommitments.length > 0) {
    const sumUrgent = urgentCommitments.reduce((s, x) => s + x.c.amount, 0);
    insights.push({
      id: 'finance_urgent_commitments',
      severity: urgentCommitments.some((x) => x.alert.severity === 'overdue')
        ? 'alert'
        : 'warning',
      category: 'مدیریت مالی',
      title: `${urgentCommitments.length.toLocaleString('fa-IR')} تعهد ثابت نیازمند توجه`,
      message: `اقساط/تعهدات «${urgentCommitments.map((x) => x.c.title).join('، ')}» به مبلغ ${formatCurrency(sumUrgent)} معوق یا نزدیک به سررسید هستند.`,
      suggestion:
        'پیش از هزینه‌های اختیاری جدید، وضعیت پرداخت این تعهدات را در بخش مدیریت مالی به‌روزرسانی کنید.',
      actionLabel: 'رفتن به مدیریت مالی',
      actionTab: 'finance',
    });
  }

  const varTotal = db.variableExpenses.reduce((s, e) => s + e.amount, 0);
  const discTotal = db.variableExpenses
    .filter((e) => e.necessity === 'discretionary')
    .reduce((s, e) => s + e.amount, 0);
  if (varTotal > 0 && discTotal / varTotal > 0.35) {
    const pct = Math.round((discTotal / varTotal) * 100);
    insights.push({
      id: 'finance_discretionary_high',
      severity: 'warning',
      category: 'مدیریت مالی',
      title: `سهم بالای هزینه‌های اختیاری (${pct.toLocaleString('fa-IR')}٪)`,
      message: `${formatCurrency(discTotal)} از مجموع ${formatCurrency(varTotal)} هزینه‌های متغیر در دسته «اختیاری» ثبت شده است.`,
      suggestion:
        'در بخش گزارش مالی دسته‌بندی هزینه‌های اختیاری را بررسی کرده و برای هفته آینده سقف بودجه تعیین کنید.',
      actionLabel: 'تحلیل در گزارش مالی',
      actionTab: 'reports',
    });
  }

  // Fallback positive note if database is clean and balanced
  if (insights.length === 0) {
    insights.push({
      id: 'all_balanced',
      severity: 'positive',
      category: 'نظم اجرایی',
      title: 'وضعیت برنامه و مالی متعادل است',
      message:
        'در داده‌های ثبت‌شده تداخل زمانی، قسط معوق یا عدم تعادل قابل توجهی مشاهده نشد.',
      suggestion:
        'با ثبت مستمر کارت‌های «پایش برنامه» و هزینه‌ها، دستیار آفلاین الگوهای دقیق‌تری برای بهبود تمرکز شما استخراج می‌کند.',
      actionLabel: 'مشاهده پایش برنامه',
      actionTab: 'monitor',
    });
  }

  return insights;
}
