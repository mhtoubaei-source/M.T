import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  Clock,
  Plus,
  Search,
  X,
  AlertTriangle,
  ArrowLeft,
} from 'lucide-react';
import { DailyBlock, DomainCategory, TaskItem } from '../types';
import { findFreeTimeSlots, recommendSlotsForTask, FreeTimeSlot } from '../utils/performanceAnalytics';
import { formatMinutesToPersian, generateId } from '../utils/formatters';

interface SendTaskModalProps {
  task: TaskItem;
  domains: DomainCategory[];
  existingBlocks: DailyBlock[];
  onClose: () => void;
  onConfirmBlock: (block: DailyBlock) => void;
}

export const SendTaskToScheduleModal: React.FC<SendTaskModalProps> = ({
  task,
  domains,
  existingBlocks,
  onClose,
  onConfirmBlock,
}) => {
  const [targetDate, setTargetDate] = useState<string>(task.dueDate || new Date().toISOString().slice(0, 10));
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [selectedSlot, setSelectedSlot] = useState<FreeTimeSlot | null>(null);
  const [customStart, setCustomStart] = useState<string>('09:00');
  const [customEnd, setCustomEnd] = useState<string>('10:00');
  const [mode, setMode] = useState<'recommended' | 'custom'>('recommended');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const domainMap = useMemo(() => new Map(domains.map((d) => [d.id, d.name])), [domains]);

  // Filter blocks on targetDate
  const dayBlocks = useMemo(
    () => existingBlocks.filter((b) => b.date === targetDate && !b.isUnplanned),
    [existingBlocks, targetDate]
  );

  const freeSlots = useMemo(() => findFreeTimeSlots(dayBlocks), [dayBlocks]);
  const recommendedSlots = useMemo(() => recommendSlotsForTask(dayBlocks, durationMinutes), [dayBlocks, durationMinutes]);

  const handleSelectSlot = (slot: FreeTimeSlot) => {
    setSelectedSlot(slot);
    setCustomStart(slot.startTime);
    // adjust end to fit duration if slot is longer
    const [sH, sM] = slot.startTime.split(':').map(Number);
    const totalM = sH * 60 + sM + durationMinutes;
    const eH = Math.min(24, Math.floor(totalM / 60));
    const eMin = Math.min(59, totalM % 60);
    const endStr = `${String(eH).padStart(2, '0')}:${String(eMin).padStart(2, '0')}`;
    setCustomEnd(endStr);
  };

  const handleConfirm = () => {
    setErrorMsg(null);
    const start = mode === 'recommended' && selectedSlot ? selectedSlot.startTime : customStart;
    const end = mode === 'recommended' && selectedSlot ? customEnd : customEnd;

    if (!start || !end) {
      setErrorMsg('لطفاً ساعت شروع و پایان را مشخص کنید.');
      return;
    }

    // Check overlap with dayBlocks
    const [sH, sM] = start.split(':').map(Number);
    const [eH, eM] = end.split(':').map(Number);
    const startM = sH * 60 + sM;
    const endM = eH * 60 + eM;

    if (endM <= startM) {
      setErrorMsg('ساعت پایان باید بعد از ساعت شروع باشد.');
      return;
    }

    const hasOverlap = dayBlocks.some((b) => {
      const [bsH, bsM] = b.startTime.split(':').map(Number);
      const [beH, beM] = b.endTime.split(':').map(Number);
      const bStart = bsH * 60 + bsM;
      const bEnd = beH * 60 + beM;
      return startM < bEnd && endM > bStart;
    });

    if (hasOverlap) {
      setErrorMsg('هشدار تداخل زمانی: در این بازه، فعالیت دیگری در برنامه ثبت شده است.');
      return;
    }

    const block: DailyBlock = {
      id: generateId('blk'),
      date: targetDate,
      title: task.title,
      domainId: task.domainId,
      startTime: start,
      endTime: end,
      targetMinutes: endM - startM,
      isUnplanned: false,
      linkedTaskId: task.id,
      deliverableNote: task.deliverable,
      state: 'pending',
    };

    onConfirmBlock(block);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm" dir="rtl">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl dark:bg-[#1E293B]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-[var(--app-accent)]" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              ارسال هوشمند تسک به برنامه روزانه
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-900">
            <span className="text-xs font-medium text-slate-500">تسک انتخابی:</span>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{task.title}</h3>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>حوزه: {domainMap.get(task.domainId) ?? 'سایر'}</span>
              <span>·</span>
              <span>خروجی: {task.deliverable}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                تاریخ هدف برنامه
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                مدت زمان مورد نیاز (دقیقه)
              </label>
              <input
                type="number"
                min={10}
                max={480}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value) || 60)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                بازه‌های زمانی خالی و پیشنهادی سامانه:
              </span>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {freeSlots.length.toLocaleString('fa-IR')} بازه آزاد
              </span>
            </div>

            <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-1">
              {freeSlots.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  بازه خالی بازی در این تاریخ یافت نشد؛ می‌توانید دستی وارد کنید.
                </p>
              ) : (
                freeSlots.map((slot, idx) => {
                  const isSelected = selectedSlot?.startTime === slot.startTime;
                  const isRecommended = recommendedSlots.some((r) => r.startTime === slot.startTime);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSelectSlot(slot)}
                      className={`w-full flex items-center justify-between rounded-lg border p-2.5 text-xs transition-all ${
                        isSelected
                          ? 'border-[var(--app-accent)] bg-[color-mix(in_srgb,var(--app-accent)_14%,transparent)] font-bold text-slate-900 dark:text-white'
                          : isRecommended
                          ? 'border-emerald-300 bg-emerald-50/60 text-slate-800 dark:border-emerald-950 dark:bg-emerald-950/20 dark:text-emerald-300'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {slot.startTime} تا {slot.endTime}
                      </span>
                      <span className="rounded bg-slate-200/70 px-2 py-0.5 text-[11px] tabular-nums dark:bg-slate-800">
                        {formatMinutesToPersian(slot.durationMinutes)} آزاد
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                ساعت شروع
              </label>
              <input
                type="text"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                placeholder="09:00"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                ساعت پایان
              </label>
              <input
                type="text"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                placeholder="10:00"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          {errorMsg && (
            <div role="alert" className="rounded-lg bg-rose-50 p-2.5 text-xs font-medium text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-5 py-2 text-xs font-bold text-white hover:opacity-90"
            >
              <Check className="h-4 w-4" />
              تایید و افزودن به برنامه امروز
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
