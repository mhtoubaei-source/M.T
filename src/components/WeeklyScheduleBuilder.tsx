import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { DailyBlock, DomainCategory, NavTab } from '../types';
import {
  addDaysISO,
  computeHourlyOccupancySlots,
  formatJalaliShort,
  getNextDefaultTimeSlot,
  getPersianWeekDays,
  getPersianWeekStartISO,
  getTodayISO,
  hasDuplicatePlannedBlock,
  timeToMinutes,
  TimeRangeValidationResult,
  validateTimeRange,
} from '../utils/dateUtils';
import { formatMinutesToPersian, generateId } from '../utils/formatters';

interface WeeklyScheduleBuilderProps {
  domains: DomainCategory[];
  blocks: DailyBlock[];
  onSaveBlocksBatch: (newBlocks: DailyBlock[]) => void;
  onSaveBlock: (block: DailyBlock) => void;
  onDeleteBlock: (id: string) => void;
  onOpenMonitorForDate: (isoDate: string) => void;
  onNavigate?: (tab: NavTab) => void;
}

const HOURS_0_TO_23 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const HOURS_0_TO_24 = Array.from({ length: 25 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_STEP = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55', '59'];

export type ScheduleTimeValidationResult = TimeRangeValidationResult;

export function validateScheduleTimeRange(
  startTime: string,
  endTime: string
): ScheduleTimeValidationResult {
  return validateTimeRange(startTime, endTime);
}

interface TimeRangeSelectProps {
  label: string;
  value: string;
  allow24AsEnd?: boolean;
  onChange: (next: string) => void;
}

const TimeRangeSelect: React.FC<TimeRangeSelectProps> = ({
  label,
  value,
  allow24AsEnd = false,
  onChange,
}) => {
  const [isKeyboardMode, setIsKeyboardMode] = useState(false);
  const [textInput, setTextInput] = useState(value ?? '08:00');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    setTextInput(value ?? '');
  }, [value]);

  const parsedInputMins = timeToMinutes(textInput, { allow24AsEnd });
  const inputError =
    isKeyboardMode &&
    parsedInputMins === null &&
    (touched || textInput.trim().length >= 4)
      ? allow24AsEnd
        ? 'بازه مجاز: 00:00 تا 24:00'
        : 'بازه مجاز: 00:00 تا 23:59'
      : null;

  const handleTextChange = (raw: string) => {
    setTextInput(raw);
    onChange(raw);
  };

  const handleTextBlur = () => {
    setTouched(true);
    const trimmed = textInput.trim();
    const mins = timeToMinutes(trimmed, { allow24AsEnd });
    if (mins === null) {
      onChange(trimmed);
      return;
    }
    const normalized = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
    setTextInput(normalized);
    onChange(normalized);
  };

  const hourList = allow24AsEnd ? HOURS_0_TO_24 : HOURS_0_TO_23;
  const isParentValid = timeToMinutes(value, { allow24AsEnd }) !== null;
  const [hh, mm] = (value || '').split(':');
  const safeH = isParentValid && hourList.includes(hh) ? hh : '08';
  const is24Hour = allow24AsEnd && safeH === '24';
  const minuteOptions = useMemo(() => {
    if (is24Hour) return ['00'];
    if (isParentValid && /^\d{2}$/.test(mm ?? '') && !MINUTES_STEP.includes(mm)) {
      return [...MINUTES_STEP, mm].sort();
    }
    return MINUTES_STEP;
  }, [is24Hour, isParentValid, mm]);
  const safeM = is24Hour ? '00' : minuteOptions.includes(mm) ? mm : '00';

  return (
    <div>
      <div className="flex items-center justify-between">
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
          {label}
        </label>
        <button
          type="button"
          onClick={() => {
            const nextMode = !isKeyboardMode;
            setIsKeyboardMode(nextMode);
            setTouched(false);
            if (!nextMode && !isParentValid) {
              onChange(`${safeH}:${safeM}`);
            }
          }}
          className="text-[10px] font-medium text-[var(--app-accent)] hover:underline"
        >
          {isKeyboardMode ? 'انتخاب از لیست' : 'ورود با کیبورد'}
        </button>
      </div>

      {isKeyboardMode ? (
        <div>
          <input
            type="text"
            value={textInput}
            onChange={(e) => handleTextChange(e.target.value)}
            onBlur={handleTextBlur}
            placeholder={allow24AsEnd ? '00:00 تا 24:00' : '00:00 تا 23:59'}
            className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-bold text-slate-900 tabular-nums focus:outline-none dark:bg-[#0F172A] dark:text-white ${
              inputError
                ? 'border-rose-400 focus:border-rose-500'
                : 'border-slate-300 focus:border-[var(--app-accent)] dark:border-[#334155]'
            }`}
          />
          {inputError && (
            <p className="mt-1 text-[10px] font-medium text-rose-600 dark:text-rose-400">
              {inputError}
            </p>
          )}
        </div>
      ) : (
        <div dir="ltr" className="mt-1 flex items-center gap-1">
          <select
            value={safeH}
            onChange={(e) => {
              const nextH = e.target.value;
              onChange(`${nextH}:${allow24AsEnd && nextH === '24' ? '00' : safeM}`);
            }}
            aria-label={`${label} - ساعت`}
            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm font-bold text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
          >
            {hourList.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
          <span className="font-bold text-slate-400">:</span>
          <select
            value={safeM}
            disabled={is24Hour}
            onChange={(e) => onChange(`${safeH}:${e.target.value}`)}
            aria-label={`${label} - دقیقه`}
            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm font-bold text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none disabled:opacity-60 dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
          >
            {minuteOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
};

interface Circular24HourTimelineProps {
  dayBlocks: DailyBlock[];
  onSelectHour: (hhmm: string) => void;
  dayName: string;
  jalaliShort: string;
}

export function buildScheduleHourlySlots(dayBlocks: ReadonlyArray<DailyBlock>) {
  return computeHourlyOccupancySlots(dayBlocks).map((slot) => {
    const { h, hhStr, rangeLabel, matched, occupiedMinutes, occupancyPercentage } = slot;

    let state: 'empty' | 'done' | 'missed' | 'pending' = 'empty';
    if (matched.length > 0) {
      if (matched.every((b) => b.state === 'done')) state = 'done';
      else if (matched.some((b) => b.state === 'missed')) state = 'missed';
      else state = 'pending';
    }

    let bgClass =
      'border-[#E2E8F0] bg-[#F1F5F9]/50 text-slate-600 hover:border-slate-400 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-300';
    let fillClass = '';
    if (state === 'done') {
      bgClass =
        'border-emerald-500 bg-[#F1F5F9]/40 text-emerald-950 dark:bg-[#0F172A] dark:text-emerald-100';
      fillClass = 'bg-emerald-200/85 dark:bg-emerald-900/65';
    } else if (state === 'missed') {
      bgClass =
        'border-rose-400 bg-[#F1F5F9]/40 text-rose-950 dark:bg-[#0F172A] dark:text-rose-100';
      fillClass = 'bg-rose-200/85 dark:bg-rose-900/65';
    } else if (state === 'pending') {
      bgClass =
        'border-[var(--app-accent)] bg-[#F1F5F9]/40 text-slate-900 dark:bg-[#0F172A] dark:text-white';
      fillClass =
        'bg-[color-mix(in_srgb,var(--app-accent)_22%,transparent)] dark:bg-[color-mix(in_srgb,var(--app-accent)_35%,transparent)]';
    }

    const hourFa = h.toLocaleString('fa-IR');
    const titleText =
      matched.length === 0
        ? `ساعت ${hourFa} (${rangeLabel})\n۰ دقیقه فعالیت · ۰٪ اشغال\nخالی (کلیک برای انتخاب شروع)`
        : `ساعت ${hourFa} (${rangeLabel})\n${matched.length.toLocaleString('fa-IR')} فعالیت · ${occupiedMinutes.toLocaleString('fa-IR')} دقیقه فعالیت · ${occupancyPercentage.toLocaleString('fa-IR')}٪ اشغال\n${matched.map((b) => b.title).join('، ')}`;

    return {
      h,
      hhStr,
      state,
      count: matched.length,
      occupiedMinutes,
      occupancyPercentage,
      titles: matched.map((b) => b.title),
      bgClass,
      fillClass,
      titleText,
    };
  });
}

const Circular24HourTimeline: React.FC<Circular24HourTimelineProps> = React.memo(({
  dayBlocks,
  onSelectHour,
  dayName,
  jalaliShort,
}) => {
  const { hourSlots, totalTargetMins, totalAchievedMins, completionRatio } = useMemo(() => {
    const slots = buildScheduleHourlySlots(dayBlocks);

    let targetSum = 0;
    let achievedSum = 0;
    let resolved = 0;
    let done = 0;
    for (const b of dayBlocks) {
      targetSum += b.targetMinutes;
      if (b.state !== 'pending') resolved += 1;
      if (b.state === 'done') {
        done += 1;
        achievedSum += b.actualMinutes ?? b.targetMinutes;
      }
    }

    return {
      hourSlots: slots,
      totalTargetMins: targetSum,
      totalAchievedMins: achievedSum,
      completionRatio: resolved > 0 ? Math.round((done / resolved) * 100) : 0,
    };
  }, [dayBlocks]);

  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B]">
      <div className="flex flex-col justify-between gap-3 border-b border-[#E2E8F0] pb-3 sm:flex-row sm:items-center dark:border-[#334155]">
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 text-[var(--app-accent)]" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              دایره یک‌نگاه و گزارش ساعت — {dayName} ({jalaliShort})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              کلیک روی هر ساعت برای تنظیم شروع در فرم · تفکیک ساعت‌های خالی و پر شده
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs tabular-nums">
          <div className="rounded-lg bg-[#F1F5F9] px-3 py-1.5 dark:bg-[#0F172A]">
            <span className="text-slate-500 dark:text-slate-400">هدف: </span>
            <strong className="text-slate-900 dark:text-white">{formatMinutesToPersian(totalTargetMins)}</strong>
          </div>
          <div className="rounded-lg bg-emerald-50 px-3 py-1.5 dark:bg-emerald-950/40">
            <span className="text-emerald-700 dark:text-emerald-300">تحقق‌یافته: </span>
            <strong className="text-emerald-700 dark:text-emerald-300">{formatMinutesToPersian(totalAchievedMins)}</strong>
          </div>
          <div className="rounded-lg bg-[color-mix(in_srgb,var(--app-accent)_12%,transparent)] px-3 py-1.5">
            <span className="text-[var(--app-accent)]">نرخ تحقق: </span>
            <strong className="text-[var(--app-accent)]">{completionRatio.toLocaleString('fa-IR')}٪</strong>
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-6 gap-2 sm:grid-cols-8 lg:grid-cols-12">
        {hourSlots.map((slot) => (
          <button
            key={slot.h}
            type="button"
            onClick={() => onSelectHour(slot.h === 24 ? '00:00' : `${slot.hhStr}:00`)}
            className={`group relative flex min-h-[60px] flex-col items-center justify-center overflow-hidden rounded-xl border p-2 text-center transition-all tabular-nums ${slot.bgClass}`}
            title={slot.titleText}
            aria-label={slot.titleText}
            data-occupancy={slot.occupancyPercentage}
          >
            {slot.occupancyPercentage > 0 && slot.fillClass && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 bottom-0 transition-all duration-300 ${slot.fillClass}`}
                style={{ height: `${slot.occupancyPercentage}%` }}
              />
            )}
            <div className="relative z-10 flex flex-col items-center">
              <span className="text-xs font-extrabold">{slot.hhStr}</span>
              <span className="mt-0.5 text-[9px] opacity-85">
                {slot.state === 'done'
                  ? 'موفق'
                  : slot.state === 'missed'
                  ? 'ناموفق'
                  : slot.state === 'pending'
                  ? 'در صف'
                  : 'خالی'}
              </span>
              {slot.occupancyPercentage > 0 && (
                <span className="text-[10px] font-semibold leading-tight opacity-90">
                  {slot.occupancyPercentage.toLocaleString('fa-IR')}٪
                </span>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
});

export const WeeklyScheduleBuilder: React.FC<WeeklyScheduleBuilderProps> = ({
  domains,
  blocks,
  onSaveBlocksBatch,
  onSaveBlock,
  onDeleteBlock,
  onOpenMonitorForDate,
}) => {
  const todayISO = getTodayISO();
  const [weekRefDate, setWeekRefDate] = useState<string>(todayISO);
  const weekDays = useMemo(() => getPersianWeekDays(weekRefDate), [weekRefDate]);

  const [activeTimelineISO, setActiveTimelineISO] = useState<string>(todayISO);

  // Quick Entry Form State — all 7 weekdays active by default
  const [editingBlock, setEditingBlock] = useState<DailyBlock | null>(null);
  const [title, setTitle] = useState('');
  const [domainId, setDomainId] = useState(domains[0]?.id ?? 'academic');
  const [selectedDates, setSelectedDates] = useState<string[]>(() =>
    getPersianWeekDays(todayISO).map((d) => d.iso)
  );
  const [startTime, setStartTime] = useState('07:00');
  const [endTime, setEndTime] = useState('08:00');
  const [targetMinutes, setTargetMinutes] = useState(60);
  const [deliverableNote, setDeliverableNote] = useState('');
  const [isDistinctive, setIsDistinctive] = useState(false);
  const [formNotice, setFormNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = useCallback((type: 'success' | 'error', text: string) => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setFormNotice({ type, text });
    if (type === 'success') {
      noticeTimerRef.current = setTimeout(() => {
        setFormNotice(null);
        noticeTimerRef.current = null;
      }, 4000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (editingBlock && !blocks.some((b) => b.id === editingBlock.id)) {
      setEditingBlock(null);
      setTitle('');
      setDeliverableNote('');
      setIsDistinctive(false);
    }
  }, [blocks, editingBlock]);

  const domainMap = useMemo(
    () => new Map(domains.map((d) => [d.id, d.name])),
    [domains]
  );

  const weekStart = weekDays[0]?.iso ?? todayISO;
  const weekEnd = weekDays[6]?.iso ?? todayISO;

  // Group planned blocks by date for the displayed week
  const weekBlocksByDate = useMemo(() => {
    const map = new Map<string, DailyBlock[]>();
    weekDays.forEach((d) => map.set(d.iso, []));
    blocks
      .filter((b) => !b.isUnplanned && b.date >= weekStart && b.date <= weekEnd)
      .forEach((b) => {
        const list = map.get(b.date) ?? [];
        list.push(b);
        map.set(b.date, list);
      });
    map.forEach((list, k) => {
      map.set(
        k,
        list.sort(
          (a, b) =>
            (timeToMinutes(a.startTime) ?? Number.MAX_SAFE_INTEGER) -
            (timeToMinutes(b.startTime) ?? Number.MAX_SAFE_INTEGER)
        )
      );
    });
    return map;
  }, [blocks, weekDays, weekStart, weekEnd]);

  const weekTotalMinutes = useMemo(() => {
    let sum = 0;
    weekBlocksByDate.forEach((list) => {
      list.forEach((b) => {
        sum += b.targetMinutes;
      });
    });
    return sum;
  }, [weekBlocksByDate]);

  const handleWeekChange = (deltaWeeks: number) => {
    const nextRef = addDaysISO(getPersianWeekStartISO(weekRefDate), deltaWeeks * 7);
    setWeekRefDate(nextRef);
    const nextDays = getPersianWeekDays(nextRef);
    setActiveTimelineISO(nextDays[0].iso);
    if (!editingBlock) {
      setSelectedDates(nextDays.map((d) => d.iso));
    }
  };

  const toggleDaySelection = (iso: string) => {
    setActiveTimelineISO(iso);
    if (editingBlock) {
      setSelectedDates([iso]);
      return;
    }
    setSelectedDates((prev) =>
      prev.includes(iso)
        ? prev.length > 1
          ? prev.filter((d) => d !== iso)
          : prev
        : [...prev, iso]
    );
  };

  const handleStartTimeChange = (nextStart: string) => {
    setStartTime(nextStart);
    const validation = validateScheduleTimeRange(nextStart, endTime);
    if (!validation.valid) {
      if (validation.error) {
        showNotice('error', validation.error);
      }
      return;
    }
    if (validation.durationMinutes !== null) {
      setTargetMinutes(validation.durationMinutes);
    }
    setFormNotice((prev) => (prev?.type === 'error' ? null : prev));
  };

  const handleEndTimeChange = (nextEnd: string) => {
    setEndTime(nextEnd);
    const validation = validateScheduleTimeRange(startTime, nextEnd);
    if (!validation.valid) {
      if (validation.error) {
        showNotice('error', validation.error);
      }
      return;
    }
    if (validation.durationMinutes !== null) {
      setTargetMinutes(validation.durationMinutes);
    }
    setFormNotice((prev) => (prev?.type === 'error' ? null : prev));
  };

  const handlePrefillForDay = (iso: string) => {
    setActiveTimelineISO(iso);
    setEditingBlock(null);
    setSelectedDates([iso]);
    setFormNotice((prev) => (prev?.type === 'error' ? null : prev));
    const existing = weekBlocksByDate.get(iso) ?? [];
    if (existing.length > 0) {
      const last = existing[existing.length - 1];
      const nextSlot = getNextDefaultTimeSlot(last.endTime, last.targetMinutes);
      setStartTime(nextSlot.startTime);
      setEndTime(nextSlot.endTime);
      setTargetMinutes(nextSlot.duration);
    }
  };

  const handleTimelineHourClick = (hhmm: string) => {
    const startM = timeToMinutes(hhmm, { allow24AsEnd: false });
    if (startM === null) {
      handleStartTimeChange(hhmm);
      return;
    }
    const nextSlot = getNextDefaultTimeSlot(hhmm, targetMinutes || 60);
    setStartTime(nextSlot.startTime);
    setEndTime(nextSlot.endTime);
    setTargetMinutes(nextSlot.duration);
    setFormNotice((prev) => (prev?.type === 'error' ? null : prev));
  };

  const handleEditExisting = (block: DailyBlock) => {
    setEditingBlock(block);
    setTitle(block.title);
    setDomainId(block.domainId);
    setSelectedDates([block.date]);
    setActiveTimelineISO(block.date);
    const nextStart = block.startTime || '08:00';
    const nextEnd = block.endTime || '09:00';
    setStartTime(nextStart);
    setEndTime(nextEnd);
    setTargetMinutes(block.targetMinutes);
    setDeliverableNote(block.deliverableNote ?? '');
    setIsDistinctive(Boolean(block.isDistinctive));
    const validation = validateScheduleTimeRange(nextStart, nextEnd);
    if (!validation.valid && validation.error) {
      showNotice('error', validation.error);
    } else {
      setFormNotice(null);
    }
  };

  const handleCancelEdit = () => {
    setEditingBlock(null);
    setTitle('');
    setDeliverableNote('');
    setIsDistinctive(false);
    setFormNotice(null);
    setSelectedDates(weekDays.map((d) => d.iso));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showNotice('error', 'لطفاً عنوان برنامه را وارد کنید.');
      return;
    }
    const validation = validateScheduleTimeRange(startTime, endTime);
    if (!validation.valid || validation.durationMinutes === null) {
      showNotice(
        'error',
        validation.error ?? 'ساعت پایان باید بعد از ساعت شروع (و حداکثر تا 24:00) باشد.'
      );
      return;
    }
    const resolvedDomainId = domainMap.has(domainId)
      ? domainId
      : domains[0]?.id ?? 'academic';
    const validStart = validation.normalizedStart;
    const validEnd = validation.normalizedEnd;
    const computedDuration = validation.durationMinutes;
    const numericTarget = Number(targetMinutes);
    const duration = Math.max(
      5,
      Number.isFinite(numericTarget) && numericTarget > 0 ? numericTarget : computedDuration
    );

    if (editingBlock) {
      const targetDate = selectedDates[0] ?? editingBlock.date;
      const otherBlocks = blocks.filter((b) => b.id !== editingBlock.id);
      if (hasDuplicatePlannedBlock(otherBlocks, targetDate, validStart, validEnd, cleanTitle)) {
        showNotice(
          'error',
          'برنامه دیگری با همین عنوان و بازه زمانی برای این روز قبلاً ثبت شده است.'
        );
        return;
      }
      onSaveBlock({
        ...editingBlock,
        title: cleanTitle,
        domainId: resolvedDomainId,
        date: targetDate,
        startTime: validStart,
        endTime: validEnd,
        targetMinutes: duration,
        deliverableNote: deliverableNote.trim() || undefined,
        isDistinctive,
      });
      setEditingBlock(null);
      setTitle('');
      setDeliverableNote('');
      setIsDistinctive(false);
      showNotice('success', 'تغییرات برنامه با موفقیت ذخیره شد.');
    } else {
      const datesToCreate = selectedDates.length > 0 ? selectedDates : [weekStart];
      const nonDuplicateDates = datesToCreate.filter(
        (d) => !hasDuplicatePlannedBlock(blocks, d, validStart, validEnd, cleanTitle)
      );

      if (nonDuplicateDates.length === 0) {
        showNotice(
          'error',
          'این برنامه دقیقاً در همین روزها و بازه زمانی قبلاً ثبت شده است (جلوگیری از ثبت تکراری).'
        );
        return;
      }

      const created: DailyBlock[] = nonDuplicateDates.map((d) => ({
        id: generateId('blk'),
        date: d,
        title: cleanTitle,
        domainId: resolvedDomainId,
        startTime: validStart,
        endTime: validEnd,
        targetMinutes: duration,
        isUnplanned: false,
        deliverableNote: deliverableNote.trim() || undefined,
        isDistinctive,
        state: 'pending',
      }));
      onSaveBlocksBatch(created);

      const skippedCount = datesToCreate.length - nonDuplicateDates.length;
      const nextSlot = getNextDefaultTimeSlot(validEnd, duration);
      setStartTime(nextSlot.startTime);
      setEndTime(nextSlot.endTime);
      setTargetMinutes(nextSlot.duration);
      setTitle('');
      setDeliverableNote('');
      setIsDistinctive(false);
      showNotice(
        'success',
        skippedCount > 0
          ? `«${created[0].title}» در ${created.length.toLocaleString('fa-IR')} روز ثبت شد (${skippedCount.toLocaleString('fa-IR')} روز تکراری رد شد).`
          : `«${created[0].title}» ثبت شد · ساعت بعدی روی ${nextSlot.startTime} تا ${nextSlot.endTime} آماده است.`
      );
    }
  };

  const overlapIds = useMemo(() => {
    const ids = new Set<string>();
    weekBlocksByDate.forEach((list) => {
      for (let i = 0; i < list.length; i++) {
        const currStart = timeToMinutes(list[i].startTime);
        const currEnd = timeToMinutes(list[i].endTime, { allow24AsEnd: true });
        if (currStart === null || currEnd === null) continue;
        for (let j = i + 1; j < list.length; j++) {
          const oStart = timeToMinutes(list[j].startTime);
          const oEnd = timeToMinutes(list[j].endTime, { allow24AsEnd: true });
          if (oStart !== null && oEnd !== null && currStart < oEnd && currEnd > oStart) {
            ids.add(list[i].id);
            ids.add(list[j].id);
          }
        }
      }
    });
    return ids;
  }, [weekBlocksByDate]);

  const activeDayInfo = useMemo(
    () => weekDays.find((d) => d.iso === activeTimelineISO) ?? weekDays[0],
    [weekDays, activeTimelineISO]
  );
  const activeDayBlocks = weekBlocksByDate.get(activeTimelineISO) ?? [];

  // Check if tomorrow has distinctive items (Night Before Reminder)
  const tomorrowISO = useMemo(() => addDaysISO(todayISO, 1), [todayISO]);
  const tomorrowDistinctiveBlocks = useMemo(
    () => blocks.filter((b) => b.date === tomorrowISO && b.isDistinctive),
    [blocks, tomorrowISO]
  );

  return (
    <div className="space-y-6">
      {/* Night Before Reminder Banner */}
      {tomorrowDistinctiveBlocks.length > 0 && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs font-semibold text-amber-900 shadow-sm dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <Bell className="h-5 w-5 shrink-0 text-amber-600 animate-pulse" />
          <div>
            <span>یادآور شب قبل: فردا ({formatJalaliShort(tomorrowISO)}) برنامه‌های متمایز زیر در انتظار شماست:</span>
            <span className="mr-1.5 font-bold">
              {tomorrowDistinctiveBlocks.map((b) => b.title).join('، ')}
            </span>
          </div>
        </div>
      )}

      {/* Page Header + Week Navigator */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)]">
              <CalendarDays
                className="h-5 w-5"
                style={{ color: 'var(--app-active-icon-color)' }}
              />
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              برنامه هفتگی هم‌زمان (شنبه تا جمعه)
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            برنامه‌های هر ۷ روز هفته در یک نمای یکپارچه کنار هم قرار دارند؛ کلیک روی هر روز دایره یک‌نگاه آن را نمایش می‌دهد.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white p-1 dark:border-[#334155] dark:bg-[#1E293B]">
            <button
              type="button"
              onClick={() => handleWeekChange(-1)}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="هفته قبل"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="px-3 text-xs font-bold text-slate-800 dark:text-slate-200">
              {formatJalaliShort(weekStart)} تا {formatJalaliShort(weekEnd)}
            </span>
            <button
              type="button"
              onClick={() => handleWeekChange(1)}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="هفته بعد"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setWeekRefDate(todayISO);
              setActiveTimelineISO(todayISO);
              if (!editingBlock) {
                setSelectedDates(getPersianWeekDays(todayISO).map((d) => d.iso));
              }
            }}
            className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-200"
          >
            هفته جاری
          </button>
        </div>
      </div>

      {/* Fast 1..24h Schedule Entry Form (Always Accessible) */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-[#334155] dark:bg-[#1E293B]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {editingBlock ? 'ویرایش آیتم برنامه' : 'ثبت سریع برنامه در بازه ساعت ۱ تا ۲۴'}
          </h2>
          <div className="flex items-center gap-3 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            <span>مجموع برنامه این هفته: {formatMinutesToPersian(weekTotalMinutes)}</span>
            {editingBlock && (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="inline-flex items-center gap-1 text-rose-600 hover:underline"
              >
                <X className="h-3.5 w-3.5" />
                لغو ویرایش
              </button>
            )}
          </div>
        </div>

        {formNotice && (
          <div
            role={formNotice.type === 'error' ? 'alert' : 'status'}
            className={`mt-3 rounded-lg border px-3.5 py-2 text-xs font-medium ${
              formNotice.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
            }`}
          >
            {formNotice.text}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              عنوان برنامه *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثلاً: کلاس علوم، مطالعه پایان‌نامه، ورزش"
              required
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
            />
          </div>

          <div className="md:col-span-2">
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

          <div className="md:col-span-2">
            <TimeRangeSelect
              label="شروع (00:00 تا 23:59)"
              value={startTime}
              onChange={handleStartTimeChange}
            />
          </div>

          <div className="md:col-span-2">
            <TimeRangeSelect
              label="پایان (تا 24:00)"
              value={endTime}
              allow24AsEnd
              onChange={handleEndTimeChange}
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              مدت هدف (دقیقه)
            </label>
            <input
              type="number"
              min={5}
              max={720}
              value={targetMinutes}
              onChange={(e) => setTargetMinutes(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
            />
          </div>

          {/* Dated Week Days Selector */}
          <div className="md:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                {editingBlock
                  ? 'تاریخ برنامه در این هفته'
                  : 'روزهای هفته (همه روزها به‌صورت پیش‌فرض فعال‌اند)'}
              </span>
              {!editingBlock && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedDates(weekDays.map((d) => d.iso))}
                    className="font-medium text-[var(--app-accent)] hover:underline"
                  >
                    انتخاب کل هفته
                  </button>
                  {weekDays.some((d) => d.iso === todayISO) && (
                    <>
                      <span className="text-slate-300 dark:text-slate-700">|</span>
                      <button
                        type="button"
                        onClick={() => setSelectedDates([todayISO])}
                        className="font-medium text-slate-600 hover:underline dark:text-slate-400"
                      >
                        فقط امروز
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {weekDays.map((day) => {
                const isSelected = selectedDates.includes(day.iso);
                const isToday = day.iso === todayISO;
                return (
                  <button
                    key={day.iso}
                    type="button"
                    onClick={() => toggleDaySelection(day.iso)}
                    className={`relative rounded-xl border px-2.5 py-2.5 text-center transition-all ${
                      isSelected
                        ? 'border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)] text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:text-white'
                        : 'border-[#E2E8F0] bg-[#F1F5F9]/70 text-slate-600 hover:bg-slate-100 dark:border-[#334155] dark:bg-[#1A2436]/40 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1 text-xs font-bold">
                      {isSelected && (
                        <span
                          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: 'var(--app-active-icon-color)' }}
                        >
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                      <span>
                        {day.weekdayName}
                        {isToday && !isSelected ? ' (امروز)' : ''}
                      </span>
                    </div>
                    <div
                      className={`mt-1 text-[11px] tabular-nums ${
                        isSelected
                          ? 'font-semibold text-slate-700 dark:text-slate-200'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {day.jalaliShort}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-2 md:col-span-4">
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  خروجی یا نکته کوتاه (اختیاری)
                </label>
                <input
                  type="text"
                  value={deliverableNote}
                  onChange={(e) => setDeliverableNote(e.target.value)}
                  placeholder="مثلاً: مرور فصل اول و حل ۵ تست"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={isDistinctive}
                  onChange={(e) => setIsDistinctive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[var(--app-accent)] focus:ring-[var(--app-accent)] dark:border-[#334155]"
                />
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  علامت‌گذاری به عنوان کار متمایز/ویژه (با یادآور شب قبل)
                </span>
              </label>
            </div>

            <button
              type="submit"
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 py-2.5 text-sm font-bold text-white transition-opacity hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              {editingBlock
                ? 'ذخیره ویرایش برنامه'
                : `ثبت در ${selectedDates.length.toLocaleString('fa-IR')} روز انتخاب‌شده`}
            </button>
          </div>
        </div>
      </form>

      {/* 24-Hour Circular Timeline for Active Day */}
      {activeDayInfo && (
        <Circular24HourTimeline
          dayBlocks={activeDayBlocks}
          onSelectHour={handleTimelineHourClick}
          dayName={activeDayInfo.weekdayName}
          jalaliShort={activeDayInfo.jalaliShort}
        />
      )}

      {/* Dated Weekly Schedule Side-by-Side Grid (7 Days Saturday -> Friday) */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {weekDays.map((day) => {
          const dayList = weekBlocksByDate.get(day.iso) ?? [];
          const dayTotalMins = dayList.reduce((s, b) => s + b.targetMinutes, 0);
          const isToday = day.iso === todayISO;
          const isActive = activeTimelineISO === day.iso;

          return (
            <section
              key={day.iso}
              onClick={() => setActiveTimelineISO(day.iso)}
              className={`flex flex-col justify-between overflow-hidden rounded-2xl border bg-white cursor-pointer transition-all dark:bg-[#1E293B] ${
                isActive
                  ? 'border-[var(--app-accent)] ring-1 ring-[var(--app-accent)] shadow-md'
                  : isToday
                  ? 'border-[var(--app-active-icon-color)]'
                  : 'border-[#E2E8F0] dark:border-[#334155]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3 py-2.5 dark:border-[#334155]">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                        {day.weekdayName}
                      </h3>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {day.jalaliShort}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                      {dayList.length.toLocaleString('fa-IR')} کاره · {formatMinutesToPersian(dayTotalMins)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePrefillForDay(day.iso);
                    }}
                    className="rounded border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200"
                    title="انتخاب این روز برای ثبت برنامه"
                  >
                    +
                  </button>
                </div>

                {dayList.length === 0 ? (
                  <p className="px-3 py-6 text-center text-[11px] text-slate-400 dark:text-slate-500">
                    بدون برنامه
                  </p>
                ) : (
                  <div className="divide-y divide-[#E2E8F0] dark:divide-[#334155]">
                    {dayList.map((block) => {
                      const overlap = overlapIds.has(block.id);
                      return (
                        <div key={block.id} className="p-2.5">
                          <div className="flex items-start justify-between gap-1">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                {overlap && (
                                  <span title="تداخل زمانی">
                                    <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" />
                                  </span>
                                )}
                                <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                                  {block.title}
                                </span>
                              </div>

                              <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                <Clock className="h-2.5 w-2.5" />
                                <span>{block.startTime} تا {block.endTime}</span>
                              </div>

                              {block.isDistinctive && (
                                <div className="mt-1 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                  <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                                  <span>کار متمایز امروز</span>
                                </div>
                              )}

                              {block.deliverableNote && (
                                <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                  {block.deliverableNote}
                                </p>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditExisting(block);
                                }}
                                className="rounded p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white"
                                aria-label="ویرایش"
                              >
                                <Edit3 className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (editingBlock?.id === block.id) {
                                    handleCancelEdit();
                                  }
                                  onDeleteBlock(block.id);
                                }}
                                className="rounded p-1 text-slate-400 hover:text-rose-600"
                                aria-label="حذف"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-[#E2E8F0] bg-[#F1F5F9]/60 px-3 py-2 text-[11px] dark:border-[#334155] dark:bg-[#1A2436]">
                <span className="text-slate-500 tabular-nums dark:text-slate-400">
                  {dayList.filter((b) => b.state === 'done').length.toLocaleString('fa-IR')} موفق
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenMonitorForDate(day.iso);
                  }}
                  className="inline-flex items-center gap-0.5 font-semibold text-[var(--app-accent)] hover:underline"
                >
                  پایش
                  <ArrowLeft className="h-2.5 w-2.5" />
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
