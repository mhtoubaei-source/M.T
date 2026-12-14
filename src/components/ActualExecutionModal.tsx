import React, { useMemo, useState } from 'react';
import {
  Search,
  X,
  Check,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
  Plus,
} from 'lucide-react';
import { DailyBlock, DomainCategory, ExecutionOutcome, MISS_REASON_TAGS, TaskItem } from '../types';
import {
  formatJalaliShort,
  isValidISODate,
  validateTimeRange,
} from '../utils/dateUtils';
import {
  formatMinutesToPersian,
  generateId,
  getBlockMissReasons,
  normalizeMissReasonsList,
} from '../utils/formatters';
import {
  checkBlockOverlap,
  findRescheduleSuggestions,
} from '../utils/performanceAnalytics';

interface ActualExecutionModalProps {
  block: DailyBlock;
  tasks: TaskItem[];
  allBlocks: DailyBlock[];
  domains: DomainCategory[];
  onClose: () => void;
  onSaveExecution: (updatedBlock: DailyBlock, rescheduleNewBlock?: DailyBlock) => void;
}

type RescheduleMode = 'none' | 'defer' | 'schedule';

export const ActualExecutionModal: React.FC<ActualExecutionModalProps> = ({
  block,
  tasks,
  allBlocks,
  domains,
  onClose,
  onSaveExecution,
}) => {
  const initialOutcome: ExecutionOutcome =
    block.state === 'pending'
      ? 'incomplete'
      : block.outcome ?? (block.state === 'missed' ? 'missed' : 'done');

  const [outcome, setOutcome] = useState<ExecutionOutcome>(initialOutcome);
  const [actualTitle, setActualTitle] = useState<string>(
    block.outcome === 'replaced' ? block.actualTitle ?? '' : block.title
  );
  const [actualStart, setActualStart] = useState<string>(
    block.actualStartTime ?? (block.startTime || '09:00')
  );
  const [actualEnd, setActualEnd] = useState<string>(
    block.actualEndTime ??
      (block.endTime && block.endTime !== block.startTime ? block.endTime : '10:00')
  );
  const [actualMinutesInput, setActualMinutesInput] = useState<number>(
    block.actualMinutes ?? block.targetMinutes
  );
  const [focusScore, setFocusScore] = useState<number>(block.focusScore ?? 4);
  const [selectedReasons, setSelectedReasons] = useState<string[]>(() =>
    getBlockMissReasons(block)
  );
  const [customReasonDraft, setCustomReasonDraft] = useState<string>('');
  const [reasonText, setReasonText] = useState<string>(block.missReasonText ?? '');
  const [replacementTaskId, setReplacementTaskId] = useState<string>(
    block.replacementTaskId ?? ''
  );
  const [replacementBlockId, setReplacementBlockId] = useState<string>(
    block.replacementBlockId ?? ''
  );
  const [drawerSearch, setDrawerSearch] = useState<string>('');
  const [isOtherDrawerInput, setIsOtherDrawerInput] = useState<boolean>(
    block.outcome === 'replaced' &&
      !block.replacementTaskId &&
      !block.replacementBlockId &&
      Boolean(block.actualTitle)
  );
  const [otherTitleInput, setOtherTitleInput] = useState<string>(
    block.outcome === 'replaced' &&
      !block.replacementTaskId &&
      !block.replacementBlockId
      ? block.actualTitle ?? ''
      : ''
  );
  const [formError, setFormError] = useState<string | null>(null);

  const suggestions = useMemo(
    () => findRescheduleSuggestions(allBlocks, block.date, block.targetMinutes, 5),
    [allBlocks, block.date, block.targetMinutes]
  );

  const [rescheduleMode, setRescheduleMode] = useState<RescheduleMode>(
    block.rescheduleCandidate ? 'defer' : 'none'
  );
  const [rescheduleDate, setRescheduleDate] = useState<string>(
    suggestions[0]?.date ?? block.date
  );
  const [rescheduleStart, setRescheduleStart] = useState<string>(
    suggestions[0]?.startTime ?? ''
  );
  const [rescheduleEnd, setRescheduleEnd] = useState<string>(() => {
    const first = suggestions[0];
    if (!first) return '';
    const v = validateTimeRange(first.startTime, first.endTime);
    if (!v.valid || v.startMinutes === null) return first.endTime;
    const endM = Math.min(24 * 60, v.startMinutes + block.targetMinutes);
    return `${String(Math.floor(endM / 60)).padStart(2, '0')}:${String(endM % 60).padStart(2, '0')}`;
  });

  const domainMap = useMemo(() => new Map(domains.map((d) => [d.id, d.name])), [domains]);

  // Quick-select drawer items (deduplicated by task/block identity)
  const drawerItems = useMemo(() => {
    const list: Array<{
      key: string;
      rawId: string;
      title: string;
      subtitle: string;
      type: 'task' | 'block';
    }> = [];
    const seenKeys = new Set<string>();

    tasks.forEach((t) => {
      const key = `task:${t.id}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      list.push({
        key,
        rawId: t.id,
        title: t.title,
        subtitle: `تسک (${domainMap.get(t.domainId) ?? 'سایر'}) — خروجی: ${t.deliverable}`,
        type: 'task',
      });
    });

    allBlocks
      .filter((b) => b.id !== block.id)
      .forEach((b) => {
        const key = `block:${b.id}`;
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        list.push({
          key,
          rawId: b.id,
          title: b.title,
          subtitle: `برنامه (${formatJalaliShort(b.date)} · ${b.startTime}-${b.endTime})`,
          type: 'block',
        });
      });
    return list;
  }, [tasks, allBlocks, block.id, domainMap]);

  const filteredDrawerItems = useMemo(() => {
    if (!drawerSearch.trim()) return drawerItems.slice(0, 12);
    const q = drawerSearch.trim().toLowerCase();
    return drawerItems
      .filter(
        (i) =>
          i.title.toLowerCase().includes(q) || i.subtitle.toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [drawerItems, drawerSearch]);

  const handleSelectDrawerItem = (
    item: { rawId: string; title: string; type: 'task' | 'block' }
  ) => {
    setFormError(null);
    setActualTitle(item.title);
    if (item.type === 'task') {
      setReplacementTaskId(item.rawId);
      setReplacementBlockId('');
    } else {
      setReplacementBlockId(item.rawId);
      setReplacementTaskId('');
    }
    setIsOtherDrawerInput(false);
    setOtherTitleInput('');
  };

  const handleActualTimeChange = (nextStart: string, nextEnd: string) => {
    setActualStart(nextStart);
    setActualEnd(nextEnd);
    const v = validateTimeRange(nextStart, nextEnd);
    if (v.valid && v.durationMinutes !== null) {
      setActualMinutesInput(v.durationMinutes);
      setFormError(null);
    }
  };

  const handlePickSuggestion = (s: {
    date: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
  }) => {
    setFormError(null);
    setRescheduleMode('schedule');
    setRescheduleDate(s.date);
    setRescheduleStart(s.startTime);
    const v = validateTimeRange(s.startTime, s.endTime);
    if (v.valid && v.startMinutes !== null) {
      const cappedEndM = Math.min(
        24 * 60,
        v.endMinutes ?? s.durationMinutes,
        v.startMinutes + Math.max(15, block.targetMinutes)
      );
      setRescheduleEnd(
        `${String(Math.floor(cappedEndM / 60)).padStart(2, '0')}:${String(cappedEndM % 60).padStart(2, '0')}`
      );
    } else {
      setRescheduleEnd(s.endTime);
    }
  };

  const handleSave = () => {
    setFormError(null);

    let validatedStart: string | undefined;
    let validatedEnd: string | undefined;
    let duration: number | undefined;
    let cleanReplacementTitle: string | undefined;

    if (outcome !== 'missed') {
      const timeCheck = validateTimeRange(actualStart, actualEnd);
      if (!timeCheck.valid || timeCheck.durationMinutes === null) {
        setFormError(
          timeCheck.error ??
            'ساعت شروع و پایان واقعی نامعتبر است (ساعت پایان باید بعد از شروع و حداکثر تا 24:00 باشد).'
        );
        return;
      }
      const parsedMins = Number(actualMinutesInput);
      if (!Number.isFinite(parsedMins) || parsedMins < 1 || parsedMins > 720) {
        setFormError('مدت زمان واقعی باید بین ۱ تا ۷۲۰ دقیقه باشد.');
        return;
      }
      validatedStart = timeCheck.normalizedStart;
      validatedEnd = timeCheck.normalizedEnd;
      duration = Math.round(parsedMins);

      if (outcome === 'replaced') {
        const cleaned = (isOtherDrawerInput ? otherTitleInput : actualTitle).trim();
        if (!cleaned) {
          setFormError('لطفاً عنوان فعالیت جایگزین واقعی را انتخاب یا وارد کنید.');
          return;
        }
        cleanReplacementTitle = cleaned;
      }
    }

    let newBlockForReschedule: DailyBlock | undefined;
    const canReschedule = outcome === 'incomplete' || outcome === 'missed';

    if (canReschedule && rescheduleMode === 'schedule') {
      if (!isValidISODate(rescheduleDate)) {
        setFormError('تاریخ انتخاب‌شده برای جبران معتبر نیست.');
        return;
      }
      const resCheck = validateTimeRange(rescheduleStart, rescheduleEnd);
      if (!resCheck.valid || resCheck.durationMinutes === null) {
        setFormError(
          resCheck.error ?? 'بازه زمانی انتخاب‌شده برای جبران معتبر نیست.'
        );
        return;
      }
      const blocksOnTargetDay = allBlocks.filter(
        (b) => b.date === rescheduleDate && b.id !== block.id
      );
      const overlapping = checkBlockOverlap(
        blocksOnTargetDay,
        resCheck.normalizedStart,
        resCheck.normalizedEnd
      );
      if (overlapping) {
        setFormError(
          `بازه ${resCheck.normalizedStart} تا ${resCheck.normalizedEnd} در این تاریخ با «${overlapping.title}» (${overlapping.startTime}-${overlapping.endTime}) تداخل دارد.`
        );
        return;
      }

      newBlockForReschedule = {
        id: generateId('blk'),
        date: rescheduleDate,
        title: block.title.startsWith('جبرانی:') ? block.title : `جبرانی: ${block.title}`,
        domainId: block.domainId,
        startTime: resCheck.normalizedStart,
        endTime: resCheck.normalizedEnd,
        targetMinutes: resCheck.durationMinutes,
        isUnplanned: false,
        linkedTaskId: block.linkedTaskId,
        deliverableNote: block.deliverableNote,
        isDistinctive: block.isDistinctive,
        state: 'pending',
        rescheduleCandidate: true,
      };
    }

    const mergedReasons = normalizeMissReasonsList(
      customReasonDraft.trim()
        ? [...selectedReasons, customReasonDraft.trim()]
        : selectedReasons
    );

    const updated: DailyBlock = {
      ...block,
      state: outcome === 'missed' ? 'missed' : 'done',
      outcome,
      actualTitle: outcome === 'replaced' ? cleanReplacementTitle : undefined,
      actualStartTime: outcome === 'missed' ? undefined : validatedStart,
      actualEndTime: outcome === 'missed' ? undefined : validatedEnd,
      actualMinutes: outcome === 'missed' ? undefined : duration,
      focusScore: outcome === 'missed' ? undefined : focusScore,
      missReasonTag: mergedReasons.length === 1 ? mergedReasons[0] : undefined,
      missReasons: mergedReasons.length > 0 ? mergedReasons : undefined,
      missReasonText: reasonText.trim() || undefined,
      replacementBlockId:
        outcome === 'replaced' && replacementBlockId ? replacementBlockId : undefined,
      replacementTaskId:
        outcome === 'replaced' && replacementTaskId ? replacementTaskId : undefined,
      rescheduleCandidate: canReschedule ? rescheduleMode !== 'none' : false,
      resolvedAt: new Date().toISOString(),
    };

    onSaveExecution(updated, newBlockForReschedule);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      dir="rtl"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl dark:bg-[#1E293B]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-700">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              ثبت عملکرد واقعی و مقایسه با برنامه اولیه
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              برنامه اولیه:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {block.title}
              </strong>{' '}
              ({block.startTime} تا {block.endTime} ·{' '}
              {formatMinutesToPersian(block.targetMinutes)})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
            aria-label="بستن"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {formError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
          >
            {formError}
          </div>
        )}

        <div className="mt-5 space-y-5">
          {/* Section 1: Independent Execution Outcomes (duplicate موفقیت/عدم موفقیت are handled via card right/left controls) */}
          <div>
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
              ۱. وضعیت اجرای فعالیت
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              {[
                { id: 'incomplete', label: 'انجام ناقص شد', color: 'amber' },
                { id: 'replaced', label: 'جایگزین شد', color: 'blue' },
              ].map((opt) => {
                const isSelected = outcome === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      const nextOutcome = opt.id as ExecutionOutcome;
                      setOutcome(nextOutcome);
                      setFormError(null);
                      if (nextOutcome === 'replaced') {
                        setRescheduleMode('none');
                      }
                    }}
                    className={`rounded-xl border p-3 text-center text-xs font-bold transition-all ${
                      isSelected
                        ? opt.color === 'amber'
                          ? 'border-amber-600 bg-amber-600 text-white shadow'
                          : 'border-blue-600 bg-blue-600 text-white shadow'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Replacement Drawer if Replaced */}
          {outcome === 'replaced' && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900/60 dark:bg-blue-950/20">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                ۲. انتخاب فعالیت جایگزین (برنامه اولیه «{block.title}» محفوظ می‌ماند)
              </label>

              <div className="mt-2.5 flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={drawerSearch}
                    onChange={(e) => setDrawerSearch(e.target.value)}
                    placeholder="جستجو در تسک‌ها و برنامه‌ها..."
                    className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-8 pl-3 text-xs text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsOtherDrawerInput(true);
                    setReplacementTaskId('');
                    setReplacementBlockId('');
                    setActualTitle(otherTitleInput);
                  }}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isOtherDrawerInput
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  سایر (جدید)
                </button>
              </div>

              {isOtherDrawerInput ? (
                <div className="mt-3">
                  <input
                    type="text"
                    value={otherTitleInput}
                    onChange={(e) => {
                      setOtherTitleInput(e.target.value);
                      setActualTitle(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="عنوان فعالیت جایگزین واقعی (مثلاً: مطالعه شیمی)..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              ) : (
                <div className="mt-2.5 max-h-36 space-y-1 overflow-y-auto pr-1">
                  {filteredDrawerItems.map((item) => {
                    const isPicked =
                      (item.type === 'task' && replacementTaskId === item.rawId) ||
                      (item.type === 'block' && replacementBlockId === item.rawId) ||
                      (!replacementTaskId &&
                        !replacementBlockId &&
                        actualTitle === item.title);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => handleSelectDrawerItem(item)}
                        className={`flex w-full flex-col items-start rounded-lg border p-2 text-right transition-colors ${
                          isPicked
                            ? 'border-blue-600 bg-blue-100 text-blue-950 dark:bg-blue-950/60 dark:text-blue-200'
                            : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        <span className="text-xs font-bold">{item.title}</span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          {item.subtitle}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Section 3: Actual Time & Focus (only when actually performed) */}
          {outcome !== 'missed' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  ساعت شروع واقعی
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={actualStart}
                  onChange={(e) => handleActualTimeChange(e.target.value, actualEnd)}
                  placeholder="09:00"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-center text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  ساعت پایان واقعی
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={actualEnd}
                  onChange={(e) => handleActualTimeChange(actualStart, e.target.value)}
                  placeholder="10:00"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-center text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  مدت واقعی (دقیقه)
                </label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={actualMinutesInput}
                  onChange={(e) => setActualMinutesInput(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  میزان تمرکز (۱ تا ۵)
                </label>
                <select
                  value={focusScore}
                  onChange={(e) => setFocusScore(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value={5}>۵ - عالی و عمیق</option>
                  <option value={4}>۴ - خوب</option>
                  <option value={3}>۳ - متوسط</option>
                  <option value={2}>۲ - کم</option>
                  <option value={1}>۱ - خیلی کم</option>
                </select>
              </div>
            </div>
          )}

          {/* Section 4: Multi-select Reasons & Notes */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                علت تغییر یا عدم تحقق برنامه (اختیاری، چندانتخابی)
              </label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {normalizeMissReasonsList([...MISS_REASON_TAGS, ...selectedReasons]).map((tag) => {
                  const isChecked = selectedReasons.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={isChecked}
                      onClick={() =>
                        setSelectedReasons((prev) =>
                          prev.includes(tag)
                            ? prev.filter((item) => item !== tag)
                            : normalizeMissReasonsList([...prev, tag])
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        isChecked
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {isChecked && <Check className="h-3 w-3" />}
                      <span>{tag}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="text"
                  value={customReasonDraft}
                  onChange={(e) => setCustomReasonDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const cleaned = customReasonDraft.trim();
                      if (!cleaned) return;
                      setSelectedReasons((prev) => normalizeMissReasonsList([...prev, cleaned]));
                      setCustomReasonDraft('');
                    }
                  }}
                  placeholder="افزودن علت دیگر..."
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const cleaned = customReasonDraft.trim();
                    if (!cleaned) return;
                    setSelectedReasons((prev) => normalizeMissReasonsList([...prev, cleaned]));
                    setCustomReasonDraft('');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  افزودن
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                توضیحات تکمیلی (اختیاری)
              </label>
              <input
                type="text"
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder="جزئیات بیشتر..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Section 5: Smart Reschedule Offer (Real Free Slots, No Forced Move) */}
          {(outcome === 'incomplete' || outcome === 'missed') && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="flex-1 space-y-2.5">
                  <div>
                    <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                      پیشنهاد جبران فعالیت انجام‌نشده (بر اساس بازه‌های آزاد واقعی)
                    </h4>
                    <p className="mt-1 text-xs text-amber-800/90 dark:text-amber-300">
                      بدون تأیید شما هیچ برنامه‌ای جابه‌جا یا ایجاد نمی‌شود. وضعیت جبران را انتخاب کنید:
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: 'none', label: 'نیازی به جبران نیست' },
                      { id: 'defer', label: 'فعلاً علامت‌گذاری به عنوان نامزد جبران' },
                      { id: 'schedule', label: 'ثبت زمان جبرانی در بازه آزاد' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setRescheduleMode(opt.id as RescheduleMode);
                          setFormError(null);
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                          rescheduleMode === opt.id
                            ? 'border-amber-600 bg-amber-600 text-white'
                            : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100/70 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {rescheduleMode === 'schedule' && (
                    <div className="mt-2 space-y-2.5 rounded-lg border border-amber-200 bg-white/90 p-3 dark:border-amber-800/70 dark:bg-slate-900/80">
                      <div>
                        <span className="flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                          <CalendarClock className="h-3.5 w-3.5 text-amber-600" />
                          بازه‌های آزاد پیشنهادی:
                        </span>
                        {suggestions.length === 0 ? (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            بازه خالی با ظرفیت کافی در ۵ روز آینده یافت نشد؛ می‌توانید تاریخ و ساعت را دستی تنظیم کنید.
                          </p>
                        ) : (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {suggestions.slice(0, 6).map((s, idx) => (
                              <button
                                key={`${s.date}-${s.startTime}-${idx}`}
                                type="button"
                                onClick={() => handlePickSuggestion(s)}
                                className={`rounded-md border px-2 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                                  rescheduleDate === s.date &&
                                  rescheduleStart === s.startTime
                                    ? 'border-[var(--app-accent)] bg-[color-mix(in_srgb,var(--app-accent)_14%,transparent)] text-slate-900 dark:text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                }`}
                              >
                                {formatJalaliShort(s.date)} · {s.startTime} تا {s.endTime}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            تاریخ جبران
                          </label>
                          <input
                            type="date"
                            value={rescheduleDate}
                            onChange={(e) => setRescheduleDate(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            شروع جبران
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={rescheduleStart}
                            onChange={(e) => setRescheduleStart(e.target.value)}
                            placeholder="14:00"
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-center text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            پایان جبران
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={rescheduleEnd}
                            onChange={(e) => setRescheduleEnd(e.target.value)}
                            placeholder="15:00"
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-center text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-5 py-2 text-xs font-bold text-white hover:opacity-90"
            >
              <CheckCircle2 className="h-4 w-4" />
              ذخیره گزارش عملکرد واقعی
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
