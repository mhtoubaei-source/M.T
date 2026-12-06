import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { DailyBlock, DomainCategory, NavTab } from '../types';
import {
  addDaysISO,
  computeDurationMinutes,
  formatJalaliShort,
  getNextDefaultTimeSlot,
  getPersianWeekDays,
  getPersianWeekStartISO,
  getTodayISO,
  timeToMinutes,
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

const HOURS_1_TO_24 = Array.from({ length: 24 }, (_, i) => String(i + 1).padStart(2, '0'));
const MINUTES_STEP = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55', '59'];

interface TimeRangeSelectProps {
  label: string;
  value: string; // HH:MM (01..24)
  onChange: (next: string) => void;
}

const TimeRangeSelect: React.FC<TimeRangeSelectProps> = ({ label, value, onChange }) => {
  const [hh, mm] = (value || '08:00').split(':');
  const safeH = HOURS_1_TO_24.includes(hh) ? hh : hh === '00' ? '01' : hh === '25' ? '24' : '08';
  const safeM = mm && mm.length === 2 ? mm : '00';

  return (
    <div>
      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
        {label}
      </label>
      <div dir="ltr" className="mt-1 flex items-center gap-1">
        <select
          value={safeH}
          onChange={(e) => onChange(`${e.target.value}:${safeM}`)}
          aria-label={`${label} - ساعت`}
          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm font-bold text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          {HOURS_1_TO_24.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <span className="font-bold text-slate-400">:</span>
        <select
          value={MINUTES_STEP.includes(safeM) ? safeM : '00'}
          onChange={(e) => onChange(`${safeH}:${e.target.value}`)}
          aria-label={`${label} - دقیقه`}
          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm font-bold text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          {MINUTES_STEP.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};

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
  const [justAddedNotice, setJustAddedNotice] = useState<string | null>(null);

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
        list.sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime))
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
    if (!editingBlock) {
      setSelectedDates(nextDays.map((d) => d.iso));
    }
  };

  const toggleDaySelection = (iso: string) => {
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
    const startM = timeToMinutes(nextStart);
    const endM = timeToMinutes(endTime);
    if (endM <= startM) {
      if (startM >= 24 * 60) {
        const clampedEnd = Math.min(24 * 60 + 59, startM + 30);
        const h = String(Math.floor(clampedEnd / 60)).padStart(2, '0');
        const m = String(clampedEnd % 60).padStart(2, '0');
        setEndTime(`${h}:${m}`);
        setTargetMinutes(Math.max(5, clampedEnd - startM));
      } else {
        const nextSlot = getNextDefaultTimeSlot(nextStart, targetMinutes || 60);
        setEndTime(nextSlot.endTime);
        setTargetMinutes(nextSlot.duration);
      }
    } else {
      setTargetMinutes(computeDurationMinutes(nextStart, endTime));
    }
  };

  const handleEndTimeChange = (nextEnd: string) => {
    setEndTime(nextEnd);
    setTargetMinutes(computeDurationMinutes(startTime, nextEnd));
  };

  const handlePrefillForDay = (iso: string) => {
    setEditingBlock(null);
    setSelectedDates([iso]);
    const existing = weekBlocksByDate.get(iso) ?? [];
    if (existing.length > 0) {
      const last = existing[existing.length - 1];
      const nextSlot = getNextDefaultTimeSlot(last.endTime, last.targetMinutes);
      setStartTime(nextSlot.startTime);
      setEndTime(nextSlot.endTime);
      setTargetMinutes(nextSlot.duration);
    }
  };

  const handleEditExisting = (block: DailyBlock) => {
    setEditingBlock(block);
    setTitle(block.title);
    setDomainId(block.domainId);
    setSelectedDates([block.date]);
    setStartTime(block.startTime || '08:00');
    setEndTime(block.endTime || '09:00');
    setTargetMinutes(block.targetMinutes);
    setDeliverableNote(block.deliverableNote ?? '');
  };

  const handleCancelEdit = () => {
    setEditingBlock(null);
    setTitle('');
    setDeliverableNote('');
    setSelectedDates(weekDays.map((d) => d.iso));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const duration = Math.max(5, Number(targetMinutes) || computeDurationMinutes(startTime, endTime));

    if (editingBlock) {
      onSaveBlock({
        ...editingBlock,
        title: title.trim(),
        domainId,
        date: selectedDates[0] ?? editingBlock.date,
        startTime,
        endTime,
        targetMinutes: duration,
        deliverableNote: deliverableNote.trim() || undefined,
      });
      setEditingBlock(null);
      setTitle('');
      setDeliverableNote('');
      setJustAddedNotice('تغییرات برنامه با موفقیت ذخیره شد.');
    } else {
      const datesToCreate = selectedDates.length > 0 ? selectedDates : [weekStart];
      const created: DailyBlock[] = datesToCreate.map((d) => ({
        id: generateId('blk'),
        date: d,
        title: title.trim(),
        domainId,
        startTime,
        endTime,
        targetMinutes: duration,
        isUnplanned: false,
        deliverableNote: deliverableNote.trim() || undefined,
        state: 'pending',
      }));
      onSaveBlocksBatch(created);

      // Auto-default next time slot based on previous endTime and duration!
      const nextSlot = getNextDefaultTimeSlot(endTime, duration);
      setStartTime(nextSlot.startTime);
      setEndTime(nextSlot.endTime);
      setTargetMinutes(nextSlot.duration);
      setTitle('');
      setDeliverableNote('');
      setJustAddedNotice(
        `«${created[0].title}» ثبت شد · ساعت بعدی روی ${nextSlot.startTime} تا ${nextSlot.endTime} آماده است.`
      );
    }
    setTimeout(() => setJustAddedNotice(null), 4000);
  };

  const hasOverlap = (list: DailyBlock[], idx: number): boolean => {
    const curr = list[idx];
    const currStart = timeToMinutes(curr.startTime);
    const currEnd = timeToMinutes(curr.endTime);
    return list.some((other, j) => {
      if (iIsEqual(idx, j)) return false;
      const oStart = timeToMinutes(other.startTime);
      const oEnd = timeToMinutes(other.endTime);
      return currStart < oEnd && currEnd > oStart;
    });
  };

  function iIsEqual(a: number, b: number) {
    return a === b;
  }

  return (
    <div className="space-y-6">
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
              برنامه (هفتگی، تاریخ‌دار و بازه ۱ تا ۲۴)
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            برنامه‌های هفته را با تاریخ دقیق و در بازه ساعت ۱ تا ۲۴ ثبت کنید؛ کارت‌های بخش «پایش برنامه» مستقیم از همین جدول ساخته می‌شوند.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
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
              if (!editingBlock) {
                setSelectedDates(getPersianWeekDays(todayISO).map((d) => d.iso));
              }
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            هفته جاری
          </button>
        </div>
      </div>

      {/* Fast 1..24h Schedule Entry Form (Always Accessible) */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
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

        {justAddedNotice && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
            {justAddedNotice}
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
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              حوزه *
            </label>
            <select
              value={domainId}
              onChange={(e) => setDomainId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
              label="شروع (۱ تا ۲۴)"
              value={startTime}
              onChange={handleStartTimeChange}
            />
          </div>

          <div className="md:col-span-2">
            <TimeRangeSelect
              label="پایان (۱ تا ۲۴)"
              value={endTime}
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
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {/* Dated Week Days Selector */}
          <div className="md:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                {editingBlock
                  ? 'تاریخ برنامه در این هفته'
                  : 'روزهای هفته (همه روزها به‌صورت پیش‌فرض فعال‌اند؛ روزهای غیرمرتبط را لغو انتخاب کنید)'}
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
                        : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300'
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
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                خروجی یا نکته کوتاه (اختیاری)
              </label>
              <input
                type="text"
                value={deliverableNote}
                onChange={(e) => setDeliverableNote(e.target.value)}
                placeholder="مثلاً: مرور فصل اول و حل ۵ تست"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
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

      {/* Dated Weekly Schedule Grid (7 Days Saturday -> Friday) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {weekDays.map((day) => {
          const dayList = weekBlocksByDate.get(day.iso) ?? [];
          const dayTotalMins = dayList.reduce((s, b) => s + b.targetMinutes, 0);
          const isToday = day.iso === todayISO;

          return (
            <section
              key={day.iso}
              className={`flex flex-col justify-between overflow-hidden rounded-2xl border bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:bg-slate-900 ${
                isToday
                  ? 'border-[var(--app-active-icon-color)]'
                  : 'border-slate-200/90 dark:border-slate-800'
              }`}
            >
              <div>
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {day.weekdayName}
                      </h3>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {day.jalaliShort}
                      </span>
                      {isToday && (
                        <span className="text-xs font-bold text-[var(--app-accent)]">
                          · امروز
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {dayList.length.toLocaleString('fa-IR')} برنامه ·{' '}
                      {formatMinutesToPersian(dayTotalMins)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePrefillForDay(day.iso)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    title="تنظیم ساعت بعدی برای این روز"
                  >
                    + انتخاب روز
                  </button>
                </div>

                {dayList.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                    برنامه‌ای برای این تاریخ نوشته نشده است.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {dayList.map((block, idx) => {
                      const overlap = hasOverlap(dayList, idx);
                      return (
                        <div key={block.id} className="density-row px-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                {overlap && (
                                  <span title="تداخل زمانی با برنامه دیگر در این روز">
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                                  </span>
                                )}
                                <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                  {block.title}
                                </span>
                              </div>

                              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                <span className="inline-flex items-center gap-1 font-medium text-slate-700 tabular-nums dark:text-slate-300">
                                  <Clock className="h-3 w-3" />
                                  {block.startTime} تا {block.endTime}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{domainMap.get(block.domainId) ?? 'سایر'}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  {block.targetMinutes.toLocaleString('fa-IR')} دقیقه
                                </span>
                              </div>

                              {block.deliverableNote && (
                                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                  خروجی: {block.deliverableNote}
                                </p>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleEditExisting(block)}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white"
                                aria-label="ویرایش"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteBlock(block.id)}
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                                aria-label="حذف"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/30">
                <span className="text-slate-500 tabular-nums dark:text-slate-400">
                  وضعیت پایش: {dayList.filter((b) => b.state === 'done').length.toLocaleString('fa-IR')} موفق ·{' '}
                  {dayList.filter((b) => b.state === 'pending').length.toLocaleString('fa-IR')} در صف
                </span>
                <button
                  type="button"
                  onClick={() => onOpenMonitorForDate(day.iso)}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--app-accent)] hover:underline"
                >
                  پایش این روز
                  <ArrowLeft className="h-3 w-3" />
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
