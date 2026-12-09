import React, { useMemo, useState } from 'react';
import { Search, Plus, X, Clock, Zap, CheckCircle2, AlertCircle, ArrowLeft, AlertTriangle } from 'lucide-react';
import { DailyBlock, DomainCategory, ExecutionOutcome, TaskItem } from '../types';
import { formatMinutesToPersian, generateId } from '../utils/formatters';

interface ActualExecutionModalProps {
  block: DailyBlock;
  tasks: TaskItem[];
  allBlocks: DailyBlock[];
  domains: DomainCategory[];
  onClose: () => void;
  onSaveExecution: (updatedBlock: DailyBlock, rescheduleNewBlock?: DailyBlock) => void;
}

export const ActualExecutionModal: React.FC<ActualExecutionModalProps> = ({
  block,
  tasks,
  allBlocks,
  domains,
  onClose,
  onSaveExecution,
}) => {
  const [outcome, setOutcome] = useState<ExecutionOutcome>(block.outcome ?? 'done');
  const [actualTitle, setActualTitle] = useState<string>(block.actualTitle ?? block.title);
  const [actualStart, setActualStart] = useState<string>(block.actualStartTime ?? block.startTime);
  const [actualEnd, setActualEnd] = useState<string>(block.actualEndTime ?? block.endTime);
  const [focusScore, setFocusScore] = useState<number>(block.focusScore ?? 4);
  const [reasonTag, setReasonTag] = useState<string>(block.missReasonTag ?? '');
  const [reasonText, setReasonText] = useState<string>(block.missReasonText ?? '');
  const [replacementChoiceId, setReplacementChoiceId] = useState<string>(block.replacementBlockId ?? '');
  const [drawerSearch, setDrawerSearch] = useState<string>('');
  const [isOtherDrawerInput, setIsOtherDrawerInput] = useState<boolean>(false);
  const [otherTitleInput, setOtherTitleInput] = useState<string>('');
  const [reschedulePrompt, setReschedulePrompt] = useState<boolean>(false);

  const domainMap = useMemo(() => new Map(domains.map((d) => [d.id, d.name])), [domains]);

  // Quick-select drawer items
  const drawerItems = useMemo(() => {
    const list: Array<{ id: string; title: string; subtitle: string; type: 'task' | 'block' | 'other' }> = [];
    tasks.forEach((t) => {
      list.push({
        id: `tsk_${t.id}`,
        title: t.title,
        subtitle: `تسک (${domainMap.get(t.domainId) ?? 'سایر'}) — خروجی: ${t.deliverable}`,
        type: 'task',
      });
    });
    allBlocks
      .filter((b) => b.id !== block.id)
      .forEach((b) => {
        list.push({
          id: `blk_${b.id}`,
          title: b.title,
          subtitle: `برنامه روزانه (${b.date} · ${b.startTime}-${b.endTime})`,
          type: 'block',
        });
      });
    return list;
  }, [tasks, allBlocks, block.id, domainMap]);

  const filteredDrawerItems = useMemo(() => {
    if (!drawerSearch.trim()) return drawerItems.slice(0, 12);
    const q = drawerSearch.trim().toLowerCase();
    return drawerItems.filter((i) => i.title.toLowerCase().includes(q) || i.subtitle.toLowerCase().includes(q)).slice(0, 15);
  }, [drawerItems, drawerSearch]);

  const handleSelectDrawerItem = (title: string, id: string) => {
    setActualTitle(title);
    setReplacementChoiceId(id);
    setIsOtherDrawerInput(false);
  };

  const handleSave = () => {
    const sM = actualStart.split(':').reduce((acc, v, i) => acc + Number(v) * (i === 0 ? 60 : 1), 0);
    const eM = actualEnd.split(':').reduce((acc, v, i) => acc + Number(v) * (i === 0 ? 60 : 1), 0);
    const duration = Math.max(1, eM > sM ? eM - sM : block.targetMinutes);

    const updated: DailyBlock = {
      ...block,
      state: outcome === 'done' || outcome === 'incomplete' ? 'done' : outcome === 'replaced' ? 'done' : 'missed',
      outcome,
      actualTitle: outcome === 'replaced' ? actualTitle : undefined,
      actualStartTime: actualStart,
      actualEndTime: actualEnd,
      actualMinutes: duration,
      focusScore,
      missReasonTag: reasonTag || undefined,
      missReasonText: reasonText.trim() || undefined,
      replacementBlockId: replacementChoiceId || undefined,
      resolvedAt: new Date().toISOString(),
    };

    let newBlockForReschedule: DailyBlock | undefined;
    if (reschedulePrompt && (outcome === 'incomplete' || outcome === 'missed' || outcome === 'replaced')) {
      newBlockForReschedule = {
        ...block,
        id: generateId('blk'),
        title: `جبرانی: ${block.title}`,
        startTime: '17:00',
        endTime: '18:00',
        targetMinutes: block.targetMinutes,
        state: 'pending',
        outcome: undefined,
        actualMinutes: undefined,
        focusScore: undefined,
        resolvedAt: undefined,
        rescheduleCandidate: true,
      };
    }

    onSaveExecution(updated, newBlockForReschedule);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm" dir="rtl">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl dark:bg-[#1E293B]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-700">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              ثبت عملکرد واقعی و مقایسه با برنامه اولیه
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              برنامه اولیه: <strong className="text-slate-800 dark:text-slate-200">{block.title}</strong> ({block.startTime} تا {block.endTime})
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* Section 1: Outcomes */}
          <div>
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
              ۱. وضعیت اجرای فعالیت
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { id: 'done', label: 'انجام شد', color: 'emerald' },
                { id: 'incomplete', label: 'انجام ناقص شد', color: 'amber' },
                { id: 'missed', label: 'انجام نشد', color: 'rose' },
                { id: 'replaced', label: 'جایگزین شد', color: 'blue' },
              ].map((opt) => {
                const isSelected = outcome === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setOutcome(opt.id as ExecutionOutcome);
                      if (opt.id !== 'replaced') setReschedulePrompt(opt.id === 'missed' || opt.id === 'incomplete');
                    }}
                    className={`rounded-xl border p-3 text-center text-xs font-bold transition-all ${
                      isSelected
                        ? opt.color === 'emerald'
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow'
                          : opt.color === 'amber'
                          ? 'border-amber-600 bg-amber-600 text-white shadow'
                          : opt.color === 'rose'
                          ? 'border-rose-600 bg-rose-600 text-white shadow'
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
                ۲. انتخاب فعالیت جایگزین (کشوی انتخاب سریع)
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
                    setActualTitle('');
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
                    }}
                    placeholder="عنوان فعالیت جایگزین واقعی..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              ) : (
                <div className="mt-2.5 max-h-36 space-y-1 overflow-y-auto pr-1">
                  {filteredDrawerItems.map((item) => {
                    const isPicked = actualTitle === item.title;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectDrawerItem(item.title, item.id)}
                        className={`w-full flex flex-col items-start rounded-lg border p-2 text-right transition-colors ${
                          isPicked
                            ? 'border-blue-600 bg-blue-100 text-blue-950 dark:bg-blue-950/60 dark:text-blue-200'
                            : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        <span className="text-xs font-bold">{item.title}</span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">{item.subtitle}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Section 3: Actual Time & Focus */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                ساعت شروع واقعی
              </label>
              <input
                type="text"
                value={actualStart}
                onChange={(e) => setActualStart(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                ساعت پایان واقعی
              </label>
              <input
                type="text"
                value={actualEnd}
                onChange={(e) => setActualEnd(e.target.value)}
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

          {/* Section 4: Reason & Notes */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                علت تغییر یا عدم تحقق برنامه (اختیاری)
              </label>
              <input
                type="text"
                value={reasonTag}
                onChange={(e) => setReasonTag(e.target.value)}
                placeholder="مثلاً: تداخل برنامه، خستگی، تماس فوری..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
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

          {/* Section 5: Reschedule Offer (Section 6) */}
          {(outcome === 'incomplete' || outcome === 'missed') && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                    پیشنهاد جبران فعالیت انجام‌نشده (بخش ۶)
                  </h4>
                  <p className="mt-1 text-xs text-amber-800/90 dark:text-amber-300">
                    آیا مایلید سامانه این فعالیت را به عنوان پیشنهاد جبرانی به بازه آزاد دیگری در برنامه منتقل کند؟ (بدون تأیید شما جابه‌جا نمی‌شود).
                  </p>
                  <label className="mt-2.5 flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reschedulePrompt}
                      onChange={(e) => setReschedulePrompt(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                    <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                      ثبت پیشنهاد جبران فعالیت
                    </span>
                  </label>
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
