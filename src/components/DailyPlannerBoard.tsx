import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, PanInfo } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  GripVertical,
  Layers,
  Plus,
  RotateCcw,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  DailyBlock,
  DomainCategory,
  DURATION_PRESETS,
  MISS_REASON_TAGS,
  TaskItem,
} from '../types';
import { ActualExecutionModal } from './ActualExecutionModal';
import {
  addDaysISO,
  formatJalaliDate,
  getTodayISO,
  hasDuplicatePlannedBlock,
  isValidISODate,
  minutesTo24hTime,
  timeToMinutes,
  validateTimeRange,
} from '../utils/dateUtils';
import {
  formatBlockMissReasonsDisplay,
  formatMinutesToPersian,
  generateId,
  getBlockMissReasons,
  normalizeMissReasonsList,
} from '../utils/formatters';

interface DailyPlannerBoardProps {
  domains: DomainCategory[];
  blocks: DailyBlock[];
  tasks: TaskItem[];
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  onSaveBlock: (block: DailyBlock) => void;
  onDeleteBlock: (id: string) => void;
  onOpenSchedule: () => void;
  customDurationPresets: number[];
  customMissReasons: string[];
  onAddCustomDuration: (minutes: number) => void;
  onRemoveCustomDuration: (minutes: number) => void;
  onAddCustomMissReason: (reason: string) => void;
  onRemoveCustomMissReason: (reason: string) => void;
}

const HOURS_0_TO_23 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const HOURS_0_TO_24 = Array.from({ length: 25 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_STEP = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55', '59'];

const FOCUS_LABELS: Record<number, string> = {
  1: 'خیلی کم',
  2: 'کم',
  3: 'متوسط',
  4: 'خوب',
  5: 'عالی و عمیق',
};

function getClosestPresetOrTarget(targetMinutes: number): number {
  if (targetMinutes <= 10) return 10;
  if (targetMinutes <= 60) {
    const exact = DURATION_PRESETS.find((p) => p.minutes === targetMinutes);
    if (exact) return exact.minutes;
  }
  return targetMinutes;
}

export const SUCCESS_SINGLE_CLICK_DELAY_MS = 230;

export function buildSuccessBlockPayload(
  block: DailyBlock,
  options?: {
    actualMinutes?: number;
    focusScore?: number;
    resolvedAt?: string;
  }
): DailyBlock {
  const mins = Math.max(
    1,
    Number(options?.actualMinutes ?? block.targetMinutes) || block.targetMinutes || 1
  );
  const focus = Math.min(5, Math.max(1, Number(options?.focusScore ?? 4) || 4));
  return {
    ...block,
    state: 'done',
    outcome: 'done',
    actualTitle: undefined,
    actualStartTime: block.startTime,
    actualEndTime: block.endTime,
    actualMinutes: mins,
    focusScore: focus,
    missReasons: undefined,
    missReasonTag: undefined,
    missReasonText: undefined,
    replacementBlockId: undefined,
    replacementTaskId: undefined,
    resolvedAt: options?.resolvedAt ?? new Date().toISOString(),
  };
}

export function resolveUnplannedTaskDefaults(
  tasks: ReadonlyArray<TaskItem>,
  taskId: string,
  domains: ReadonlyArray<DomainCategory>
): { linkedTaskId: string; title: string; domainId: string } {
  const fallbackDomain = domains[0]?.id ?? 'work';
  const found = tasks.find((t) => t.id === taskId);
  if (!found) {
    return {
      linkedTaskId: '',
      title: '',
      domainId: fallbackDomain,
    };
  }
  const domainExists = domains.some((d) => d.id === found.domainId);
  return {
    linkedTaskId: found.id,
    title: found.title,
    domainId: domainExists ? found.domainId : fallbackDomain,
  };
}

export function buildUnplannedBlockPayload(params: {
  date: string;
  title: string;
  domainId: string;
  minutes: number;
  focusScore: number;
  linkedTaskId?: string;
  startTime: string;
  endTime: string;
  resolvedAt?: string;
  id?: string;
}): DailyBlock {
  const mins = Math.max(5, Math.round(Number(params.minutes) || 5));
  const focus = Math.min(5, Math.max(1, Number(params.focusScore) || 4));
  const cleanLinkedTaskId = params.linkedTaskId?.trim() || undefined;
  return {
    id: params.id ?? generateId('blk'),
    date: params.date,
    title: params.title.trim(),
    domainId: params.domainId,
    startTime: params.startTime,
    endTime: params.endTime,
    targetMinutes: mins,
    isUnplanned: true,
    linkedTaskId: cleanLinkedTaskId,
    state: 'done',
    outcome: 'done',
    actualStartTime: params.startTime,
    actualEndTime: params.endTime,
    actualMinutes: mins,
    focusScore: focus,
    resolvedAt: params.resolvedAt ?? new Date().toISOString(),
  };
}

export function buildMissedBlockPayload(
  block: DailyBlock,
  options?: {
    reasons?: ReadonlyArray<string>;
    text?: string;
    resolvedAt?: string;
  }
): DailyBlock {
  const cleanReasons = normalizeMissReasonsList(options?.reasons ?? []);
  const cleanText = (options?.text ?? '').trim();
  return {
    ...block,
    state: 'missed',
    outcome: 'missed',
    actualTitle: undefined,
    actualStartTime: undefined,
    actualEndTime: undefined,
    actualMinutes: undefined,
    focusScore: undefined,
    missReasons: cleanReasons.length > 0 ? cleanReasons : undefined,
    missReasonTag: cleanReasons.length === 1 ? cleanReasons[0] : undefined,
    missReasonText: cleanText || undefined,
    replacementBlockId: undefined,
    replacementTaskId: undefined,
    resolvedAt: options?.resolvedAt ?? new Date().toISOString(),
  };
}

export function createSuccessClickController(delayMs = SUCCESS_SINGLE_CLICK_DELAY_MS) {
  const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const activeSubmissions = new Set<string>();

  const cancelPendingSingleClick = (blockId: string) => {
    const existing = pendingTimers.get(blockId);
    if (existing !== undefined) {
      clearTimeout(existing);
      pendingTimers.delete(blockId);
    }
  };

  const clearAll = () => {
    for (const timer of pendingTimers.values()) {
      clearTimeout(timer);
    }
    pendingTimers.clear();
    activeSubmissions.clear();
  };

  const handleClick = (
    blockId: string,
    detail: number,
    onSingleClick: () => void
  ) => {
    if (activeSubmissions.has(blockId)) return;
    cancelPendingSingleClick(blockId);
    if (detail >= 2) {
      return;
    }
    const timer = setTimeout(() => {
      pendingTimers.delete(blockId);
      if (!activeSubmissions.has(blockId)) {
        onSingleClick();
      }
    }, delayMs);
    pendingTimers.set(blockId, timer);
  };

  const handleDoubleClick = (
    blockId: string,
    onQuickSuccess: () => void
  ): boolean => {
    cancelPendingSingleClick(blockId);
    if (activeSubmissions.has(blockId)) return false;
    onQuickSuccess();
    return true;
  };

  const markSubmitting = (blockId: string): boolean => {
    cancelPendingSingleClick(blockId);
    if (activeSubmissions.has(blockId)) return false;
    activeSubmissions.add(blockId);
    return true;
  };

  const clearSubmission = (blockId: string) => {
    activeSubmissions.delete(blockId);
  };

  return {
    handleClick,
    handleDoubleClick,
    markSubmitting,
    clearSubmission,
    cancelPendingSingleClick,
    clearAll,
    hasPendingTimer: (blockId: string) => pendingTimers.has(blockId),
    isSubmitting: (blockId: string) => activeSubmissions.has(blockId),
  };
}

export const DailyPlannerBoard: React.FC<DailyPlannerBoardProps> = ({
  domains,
  blocks,
  tasks,
  selectedDate,
  onSelectDate,
  onSaveBlock,
  onDeleteBlock,
  onOpenSchedule,
  customDurationPresets,
  customMissReasons,
  onAddCustomDuration,
  onRemoveCustomDuration,
  onAddCustomMissReason,
  onRemoveCustomMissReason,
}) => {
  const [showAddModal, setShowAddModal] = useState<'planned' | 'unplanned' | null>(null);
  const [editingBlock, setEditingBlock] = useState<DailyBlock | null>(null);
  const [executingBlock, setExecutingBlock] = useState<DailyBlock | null>(null);

  // Active inline card decision panel
  const [activePanel, setActivePanel] = useState<{
    blockId: string;
    mode: 'done' | 'missed';
  } | null>(null);

  // Live drag feedback indicator per card
  const [dragPreview, setDragPreview] = useState<{
    blockId: string;
    side: 'right' | 'left' | null;
  } | null>(null);

  // Done ("موفقیت") form state + custom preset adder
  const [actualMinutesInput, setActualMinutesInput] = useState<number>(30);
  const [focusScoreInput, setFocusScoreInput] = useState<number>(4);
  const [showNewDurationInput, setShowNewDurationInput] = useState(false);
  const [newDurationDraft, setNewDurationDraft] = useState('');

  // Missed ("عدم تحقق برنامه") form state + custom reason adder (multi-select)
  const [missTagsInput, setMissTagsInput] = useState<string[]>([]);
  const [missTextInput, setMissTextInput] = useState<string>('');
  const [showNewReasonInput, setShowNewReasonInput] = useState(false);
  const [newReasonDraft, setNewReasonDraft] = useState('');

  // Animating throw state (brief green/soft-red highlight + flight before moving column)
  const [flyingCard, setFlyingCard] = useState<{
    id: string;
    direction: 'right' | 'left';
  } | null>(null);

  // Recent Undo toast
  const [lastThrown, setLastThrown] = useState<{
    id: string;
    title: string;
    direction: 'right' | 'left';
  } | null>(null);

  // Modal form fields
  const [formDate, setFormDate] = useState(selectedDate);
  const [formTitle, setFormTitle] = useState('');
  const [formDomainId, setFormDomainId] = useState(domains[0]?.id ?? 'academic');
  const [formLinkedTaskId, setFormLinkedTaskId] = useState('');
  const [formStartTime, setFormStartTime] = useState('09:00');
  const [formEndTime, setFormEndTime] = useState('10:00');
  const [formTargetMinutes, setFormTargetMinutes] = useState(60);
  const [formDeliverable, setFormDeliverable] = useState('');
  const [formUnplannedMinutes, setFormUnplannedMinutes] = useState(30);
  const [formUnplannedFocus, setFormUnplannedFocus] = useState(4);
  const [modalError, setModalError] = useState<string | null>(null);
  const flyingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deletingIdsRef = useRef<Set<string>>(new Set());
  const submittingMissedIdsRef = useRef<Set<string>>(new Set());
  const successClickCtrlRef = useRef(createSuccessClickController());

  useEffect(() => {
    const clickCtrl = successClickCtrlRef.current;
    const missedLock = submittingMissedIdsRef.current;
    return () => {
      if (flyingTimerRef.current) {
        clearTimeout(flyingTimerRef.current);
      }
      clickCtrl.clearAll();
      missedLock.clear();
    };
  }, []);

  // Keep transient local modal/panel state synchronized with external deletions
  useEffect(() => {
    const existingIds = new Set(blocks.map((b) => b.id));
    for (const delId of Array.from(deletingIdsRef.current)) {
      if (!existingIds.has(delId)) {
        deletingIdsRef.current.delete(delId);
      }
    }
    if (editingBlock && !existingIds.has(editingBlock.id)) {
      setEditingBlock(null);
      setModalError(null);
      setShowAddModal(null);
    }
    if (executingBlock && !existingIds.has(executingBlock.id)) {
      setExecutingBlock(null);
    }
    if (activePanel && !existingIds.has(activePanel.blockId)) {
      setActivePanel(null);
    }
    if (lastThrown && !existingIds.has(lastThrown.id)) {
      setLastThrown(null);
    }
  }, [blocks, editingBlock, executingBlock, activePanel, lastThrown]);

  const domainMap = useMemo(
    () => new Map(domains.map((d) => [d.id, d.name])),
    [domains]
  );

  const taskMap = useMemo(
    () => new Map(tasks.map((t) => [t.id, t])),
    [tasks]
  );

  const dayBlocks = useMemo(
    () =>
      blocks
        .filter((b) => b.date === selectedDate)
        .sort((a, b) => (a.startTime || '99:99').localeCompare(b.startTime || '99:99')),
    [blocks, selectedDate]
  );

  const pendingBlocks = dayBlocks.filter((b) => b.state === 'pending');
  const doneBlocks = dayBlocks.filter((b) => b.state === 'done');
  const missedBlocks = dayBlocks.filter((b) => b.state === 'missed');

  const closeAddEditModal = () => {
    setModalError(null);
    setShowAddModal(null);
    setEditingBlock(null);
    setFormLinkedTaskId('');
  };

  const handleSafeDelete = (id: string) => {
    if (deletingIdsRef.current.has(id)) return;
    if (!blocks.some((b) => b.id === id)) return;
    deletingIdsRef.current.add(id);

    if (flyingTimerRef.current && flyingCard?.id === id) {
      clearTimeout(flyingTimerRef.current);
      flyingTimerRef.current = null;
      setFlyingCard(null);
    }
    successClickCtrlRef.current.cancelPendingSingleClick(id);
    successClickCtrlRef.current.clearSubmission(id);
    submittingMissedIdsRef.current.delete(id);
    if (editingBlock?.id === id) {
      closeAddEditModal();
    }
    if (executingBlock?.id === id) {
      setExecutingBlock(null);
    }
    if (activePanel?.blockId === id) {
      setActivePanel(null);
    }
    if (lastThrown?.id === id) {
      setLastThrown(null);
    }
    onDeleteBlock(id);
  };

  const openPlannedForm = (existing?: DailyBlock) => {
    setModalError(null);
    if (existing) {
      const start = existing.startTime || '09:00';
      let end = existing.endTime || '10:00';
      const sM = timeToMinutes(start, { allow24AsEnd: false });
      const eM = timeToMinutes(end, { allow24AsEnd: true });
      if (sM !== null && (eM === null || eM <= sM)) {
        const computedEnd = Math.min(24 * 60, sM + Math.max(5, existing.targetMinutes || 30));
        end = minutesTo24hTime(computedEnd, { allow24AsEnd: true }) ?? '24:00';
      }
      setEditingBlock(existing);
      setFormDate(existing.date);
      setFormTitle(existing.title);
      setFormDomainId(domainMap.has(existing.domainId) ? existing.domainId : domains[0]?.id ?? 'academic');
      setFormStartTime(start);
      setFormEndTime(end);
      setFormTargetMinutes(existing.targetMinutes);
      setFormDeliverable(existing.deliverableNote ?? '');
    } else {
      setEditingBlock(null);
      setFormDate(selectedDate);
      setFormTitle('');
      setFormDomainId(domains[0]?.id ?? 'academic');
      setFormStartTime('09:00');
      setFormEndTime('10:00');
      setFormTargetMinutes(60);
      setFormDeliverable('');
    }
    setShowAddModal('planned');
  };

  const openUnplannedForm = () => {
    setModalError(null);
    setEditingBlock(null);
    setFormDate(selectedDate);
    setFormLinkedTaskId('');
    setFormTitle('');
    setFormDomainId(domains[0]?.id ?? 'work');
    setFormUnplannedMinutes(30);
    setFormUnplannedFocus(4);
    setShowAddModal('unplanned');
  };

  const handleSelectUnplannedTask = (taskId: string) => {
    if (!taskId) {
      setFormLinkedTaskId('');
      return;
    }
    const defaults = resolveUnplannedTaskDefaults(tasks, taskId, domains);
    setFormLinkedTaskId(defaults.linkedTaskId);
    if (defaults.linkedTaskId) {
      setFormTitle(defaults.title);
      setFormDomainId(defaults.domainId);
    }
  };

  const handleTimeChange = (start: string, end: string) => {
    setFormStartTime(start);
    setFormEndTime(end);
    const validation = validateTimeRange(start, end);
    if (!validation.valid) {
      setModalError(validation.error);
      return;
    }
    setModalError(null);
    if (validation.durationMinutes !== null) {
      setFormTargetMinutes(validation.durationMinutes);
    }
  };

  const handleSavePlanned = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = formTitle.trim();
    if (!cleanTitle) {
      setModalError('لطفاً عنوان برنامه را وارد کنید.');
      return;
    }
    const targetDate = isValidISODate(formDate) ? formDate : selectedDate;
    const validation = validateTimeRange(formStartTime, formEndTime);
    if (!validation.valid || validation.durationMinutes === null) {
      setModalError(validation.error ?? 'ساعت پایان باید بعد از ساعت شروع (و حداکثر تا 24:00) باشد.');
      return;
    }

    const validStart = validation.normalizedStart;
    const validEnd = validation.normalizedEnd;
    const otherBlocksOnTargetDate = blocks.filter(
      (b) => b.date === targetDate && b.id !== editingBlock?.id
    );
    if (
      !editingBlock?.isUnplanned &&
      hasDuplicatePlannedBlock(otherBlocksOnTargetDate, targetDate, validStart, validEnd, cleanTitle)
    ) {
      setModalError('این برنامه با همین بازه زمانی قبلاً برای این تاریخ ثبت شده است.');
      return;
    }

    const resolvedDomainId = domainMap.has(formDomainId)
      ? formDomainId
      : domains[0]?.id ?? 'academic';
    const targetMins = Math.max(
      5,
      Number.isFinite(Number(formTargetMinutes)) && Number(formTargetMinutes) > 0
        ? Math.round(Number(formTargetMinutes))
        : validation.durationMinutes
    );

    const item: DailyBlock = editingBlock
      ? {
          ...editingBlock,
          date: targetDate,
          title: cleanTitle,
          domainId: resolvedDomainId,
          startTime: validStart,
          endTime: validEnd,
          targetMinutes: targetMins,
          deliverableNote: formDeliverable.trim() || undefined,
        }
      : {
          id: generateId('blk'),
          date: targetDate,
          title: cleanTitle,
          domainId: resolvedDomainId,
          startTime: validStart,
          endTime: validEnd,
          targetMinutes: targetMins,
          isUnplanned: false,
          deliverableNote: formDeliverable.trim() || undefined,
          state: 'pending',
        };
    onSaveBlock(item);
    closeAddEditModal();
  };

  const handleSaveUnplanned = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = formTitle.trim();
    if (!cleanTitle) {
      setModalError('لطفاً عنوان فعالیت خارج از برنامه را وارد کنید.');
      return;
    }
    const parsedMins = Number(formUnplannedMinutes);
    if (!Number.isFinite(parsedMins) || parsedMins < 1 || parsedMins > 720) {
      setModalError('مدت زمان فعالیت باید بین ۱ تا ۷۲۰ دقیقه باشد.');
      return;
    }
    const now = new Date();
    const mins = Math.max(5, Math.round(parsedMins));
    const startMins = Math.min(23 * 60 + 55, now.getHours() * 60 + now.getMinutes());
    const endMins = Math.min(24 * 60, startMins + mins);
    const startStr = minutesTo24hTime(startMins, { allow24AsEnd: false }) ?? '09:00';
    const endStr = minutesTo24hTime(endMins, { allow24AsEnd: true }) ?? '24:00';
    const resolvedDomainId = domainMap.has(formDomainId)
      ? formDomainId
      : domains[0]?.id ?? 'work';

    const item = buildUnplannedBlockPayload({
      date: selectedDate,
      title: cleanTitle,
      domainId: resolvedDomainId,
      minutes: mins,
      focusScore: formUnplannedFocus,
      linkedTaskId: formLinkedTaskId || undefined,
      startTime: startStr,
      endTime: endStr,
    });
    onSaveBlock(item);
    closeAddEditModal();
  };

  const allDurationOptions = [
    ...DURATION_PRESETS.map((p) => ({
      minutes: p.minutes,
      label: p.label,
      isCustom: false,
    })),
    ...customDurationPresets
      .filter((m) => !DURATION_PRESETS.some((p) => p.minutes === m))
      .sort((a, b) => a - b)
      .map((m) => ({
        minutes: m,
        label: m === 60 ? '۱ ساعت' : `${m.toLocaleString('fa-IR')} دقیقه`,
        isCustom: true,
      })),
  ];

  const allMissReasonOptions = [
    ...MISS_REASON_TAGS.map((tag) => ({ tag, isCustom: false })),
    ...customMissReasons
      .filter((r) => !(MISS_REASON_TAGS as readonly string[]).includes(r))
      .map((tag) => ({ tag, isCustom: true })),
  ];

  const openRightSuccessForm = (block: DailyBlock) => {
    setActualMinutesInput(getClosestPresetOrTarget(block.targetMinutes));
    setFocusScoreInput(block.focusScore ?? 4);
    setShowNewDurationInput(false);
    setNewDurationDraft('');
    setActivePanel({ blockId: block.id, mode: 'done' });
  };

  const openLeftUnfulfilledForm = (block: DailyBlock) => {
    setMissTagsInput(getBlockMissReasons(block));
    setMissTextInput(block.missReasonText ?? '');
    setShowNewReasonInput(false);
    setNewReasonDraft('');
    setActivePanel({ blockId: block.id, mode: 'missed' });
  };

  const toggleMissReasonTag = (tag: string) => {
    setMissTagsInput((prev) =>
      prev.includes(tag)
        ? prev.filter((item) => item !== tag)
        : normalizeMissReasonsList([...prev, tag])
    );
  };

  const submitSuccessThrow = (
    block: DailyBlock,
    overrideMinutes?: number,
    overrideFocusScore?: number
  ) => {
    if (flyingCard?.id === block.id) return;
    if (!successClickCtrlRef.current.markSubmitting(block.id)) return;
    const mins = Math.max(
      1,
      Number(overrideMinutes ?? actualMinutesInput) || block.targetMinutes
    );
    const resolvedFocus = overrideFocusScore ?? focusScoreInput;
    setActivePanel(null);
    setFlyingCard({ id: block.id, direction: 'right' });

    if (flyingTimerRef.current) clearTimeout(flyingTimerRef.current);
    flyingTimerRef.current = setTimeout(() => {
      flyingTimerRef.current = null;
      successClickCtrlRef.current.clearSubmission(block.id);
      onSaveBlock(
        buildSuccessBlockPayload(block, {
          actualMinutes: mins,
          focusScore: resolvedFocus,
        })
      );
      setFlyingCard(null);
      setLastThrown({ id: block.id, title: block.title, direction: 'right' });
    }, 280);
  };

  const submitUnfulfilledThrow = (block: DailyBlock, overrideReasons?: ReadonlyArray<string>) => {
    if (flyingCard?.id === block.id) return;
    if (submittingMissedIdsRef.current.has(block.id)) return;
    submittingMissedIdsRef.current.add(block.id);
    const effectiveReasons =
      overrideReasons !== undefined
        ? normalizeMissReasonsList(overrideReasons)
        : normalizeMissReasonsList(missTagsInput);
    const effectiveText = missTextInput;
    setActivePanel(null);
    setFlyingCard({ id: block.id, direction: 'left' });

    if (flyingTimerRef.current) clearTimeout(flyingTimerRef.current);
    flyingTimerRef.current = setTimeout(() => {
      flyingTimerRef.current = null;
      submittingMissedIdsRef.current.delete(block.id);
      onSaveBlock(
        buildMissedBlockPayload(block, {
          reasons: effectiveReasons,
          text: effectiveText,
        })
      );
      setFlyingCard(null);
      setLastThrown({ id: block.id, title: block.title, direction: 'left' });
    }, 280);
  };

  const handleAddDurationPresetSubmit = () => {
    const val = Number(newDurationDraft);
    if (!val || val < 1 || val > 720) return;
    onAddCustomDuration(Math.round(val));
    setActualMinutesInput(Math.round(val));
    setNewDurationDraft('');
    setShowNewDurationInput(false);
  };

  const handleAddMissReasonSubmit = () => {
    const cleaned = newReasonDraft.trim();
    if (!cleaned) return;
    onAddCustomMissReason(cleaned);
    setMissTagsInput((prev) => normalizeMissReasonsList([...prev, cleaned]));
    setNewReasonDraft('');
    setShowNewReasonInput(false);
  };

  const handleUndoBlock = (block: DailyBlock) => {
    successClickCtrlRef.current.clearSubmission(block.id);
    submittingMissedIdsRef.current.delete(block.id);
    onSaveBlock({
      ...block,
      state: 'pending',
      outcome: undefined,
      actualTitle: undefined,
      actualStartTime: undefined,
      actualEndTime: undefined,
      actualMinutes: undefined,
      focusScore: undefined,
      missReasons: undefined,
      missReasonTag: undefined,
      missReasonText: undefined,
      replacementBlockId: undefined,
      replacementTaskId: undefined,
      rescheduleCandidate: undefined,
      resolvedAt: undefined,
    });
    if (lastThrown?.id === block.id) {
      setLastThrown(null);
    }
  };

  const handleCardDrag = (blockId: string, _event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x > 45) {
      setDragPreview({ blockId, side: 'right' });
    } else if (info.offset.x < -45) {
      setDragPreview({ blockId, side: 'left' });
    } else {
      setDragPreview(null);
    }
  };

  const handleCardDragEnd = (
    block: DailyBlock,
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    setDragPreview(null);
    if (info.offset.x > 65) {
      openRightSuccessForm(block);
    } else if (info.offset.x < -65) {
      openLeftUnfulfilledForm(block);
    }
  };

  const todayISO = getTodayISO();
  const isToday = selectedDate === todayISO;

  return (
    <div className="space-y-6">
      {/* Header & Date Controls */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)]">
              <Layers
                className="h-5 w-5"
                style={{ color: 'var(--app-active-icon-color)' }}
              />
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              پایش برنامه (کارت‌های تعاملی روزانه)
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            کارت‌های این صفحه بر پایه برنامه نوشته‌شده برای این تاریخ ساخته می‌شوند؛ هر کارت را برای ثبت «موفقیت» یا «عدم تحقق برنامه» انتخاب کنید یا بکشید.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Date Switcher */}
          <div className="flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white p-1 dark:border-[#334155] dark:bg-[#1E293B]">
            <button
              type="button"
              onClick={() => onSelectDate(addDaysISO(selectedDate, -1))}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1A2436]"
              aria-label="روز قبل"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <input
              type="date"
              value={selectedDate}
              onChange={(e) => isValidISODate(e.target.value) && onSelectDate(e.target.value)}
              className="bg-transparent px-2 text-xs font-medium text-slate-800 focus:outline-none dark:text-slate-200"
              aria-label="انتخاب تاریخ"
            />

            <button
              type="button"
              onClick={() => onSelectDate(addDaysISO(selectedDate, 1))}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1A2436]"
              aria-label="روز بعد"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            {!isToday && (
              <button
                type="button"
                onClick={() => onSelectDate(todayISO)}
                className="rounded-full bg-[#F1F5F9] px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-[#0F172A] dark:text-slate-200"
              >
                امروز
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={openUnplannedForm}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-200 dark:hover:bg-[#1A2436]"
          >
            <Zap className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            ثبت فعالیت خارج از برنامه
          </button>

          <button
            type="button"
            onClick={onOpenSchedule}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--app-accent)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            <CalendarDays className="h-4 w-4" />
            تنظیم برنامه هفته
          </button>
        </div>
      </div>

      {/* Selected Jalali Date + Quick Undo Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3 dark:border-[#334155] dark:bg-[#1E293B]">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-bold text-slate-900 dark:text-white">
            {formatJalaliDate(selectedDate, true)}
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span className="text-xs text-slate-600 tabular-nums dark:text-slate-400">
            در صف: {pendingBlocks.length.toLocaleString('fa-IR')} · موفقیت:{' '}
            {doneBlocks.length.toLocaleString('fa-IR')} · عدم تحقق برنامه:{' '}
            {missedBlocks.length.toLocaleString('fa-IR')}
          </span>
        </div>

        {lastThrown && (
          <div className="flex items-center gap-3 text-xs">
            <span
              className={`font-medium ${
                lastThrown.direction === 'right'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-300'
              }`}
            >
              «{lastThrown.title}» با وضعیت{' '}
              {lastThrown.direction === 'right'
                ? '«موفقیت»'
                : '«عدم تحقق برنامه»'}{' '}
              ثبت شد.
            </span>
            <button
              type="button"
              onClick={() => {
                const target = blocks.find((b) => b.id === lastThrown.id);
                if (target) handleUndoBlock(target);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              بازگردانی (Undo)
            </button>
          </div>
        )}
      </div>

      {/* Add / Edit Modal Form */}
      {showAddModal && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B]">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {showAddModal === 'unplanned'
                ? 'ثبت سریع فعالیت خارج از برنامه'
                : editingBlock
                ? 'ویرایش بلاک زمانی'
                : 'تعریف برنامه و بلاک زمانی جدید'}
            </h2>
            <button
              type="button"
              onClick={closeAddEditModal}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="بستن فرم"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {modalError && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
            >
              {modalError}
            </div>
          )}

          {showAddModal === 'planned' ? (
            <form onSubmit={handleSavePlanned} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  عنوان برنامه *
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="مثلاً: ۷:۰۰ تا ۸:۰۰ - کلاس الگوریتم"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  حوزه *
                </label>
                <select
                  value={formDomainId}
                  onChange={(e) => setFormDomainId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                >
                  {domains.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  زمان هدف (دقیقه)
                </label>
                <input
                  type="number"
                  min={5}
                  max={600}
                  value={formTargetMinutes}
                  onChange={(e) => setFormTargetMinutes(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  ساعت شروع (00 تا 23)
                </label>
                <div dir="ltr" className="mt-1 flex items-center gap-1">
                  <select
                    value={
                      HOURS_0_TO_23.includes((formStartTime || '09:00').split(':')[0])
                        ? (formStartTime || '09:00').split(':')[0]
                        : '09'
                    }
                    onChange={(e) =>
                      handleTimeChange(
                        `${e.target.value}:${(formStartTime || '09:00').split(':')[1] || '00'}`,
                        formEndTime
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm font-bold text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                  >
                    {HOURS_0_TO_23.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                  <span className="font-bold text-slate-400">:</span>
                  <select
                    value={(formStartTime || '09:00').split(':')[1] || '00'}
                    onChange={(e) =>
                      handleTimeChange(
                        `${(formStartTime || '09:00').split(':')[0] || '09'}:${e.target.value}`,
                        formEndTime
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm font-bold text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                  >
                    {(
                      /^\d{2}$/.test((formStartTime || '09:00').split(':')[1] || '') &&
                      !MINUTES_STEP.includes((formStartTime || '09:00').split(':')[1])
                        ? [...MINUTES_STEP, (formStartTime || '09:00').split(':')[1]].sort()
                        : MINUTES_STEP
                    ).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  ساعت پایان (تا 24:00)
                </label>
                <div dir="ltr" className="mt-1 flex items-center gap-1">
                  <select
                    value={
                      HOURS_0_TO_24.includes((formEndTime || '10:00').split(':')[0])
                        ? (formEndTime || '10:00').split(':')[0]
                        : '10'
                    }
                    onChange={(e) => {
                      const nextH = e.target.value;
                      handleTimeChange(
                        formStartTime,
                        `${nextH}:${nextH === '24' ? '00' : (formEndTime || '10:00').split(':')[1] || '00'}`
                      );
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm font-bold text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                  >
                    {HOURS_0_TO_24.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                  <span className="font-bold text-slate-400">:</span>
                  <select
                    disabled={(formEndTime || '10:00').split(':')[0] === '24'}
                    value={(formEndTime || '10:00').split(':')[0] === '24' ? '00' : (formEndTime || '10:00').split(':')[1] || '00'}
                    onChange={(e) =>
                      handleTimeChange(
                        formStartTime,
                        `${(formEndTime || '10:00').split(':')[0] || '10'}:${e.target.value}`
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm font-bold text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none disabled:opacity-60 dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                  >
                    {((formEndTime || '10:00').split(':')[0] === '24'
                      ? ['00']
                      : /^\d{2}$/.test((formEndTime || '10:00').split(':')[1] || '') &&
                        !MINUTES_STEP.includes((formEndTime || '10:00').split(':')[1])
                      ? [...MINUTES_STEP, (formEndTime || '10:00').split(':')[1]].sort()
                      : MINUTES_STEP
                    ).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  خروجی مورد انتظار (اختیاری)
                </label>
                <input
                  type="text"
                  value={formDeliverable}
                  onChange={(e) => setFormDeliverable(e.target.value)}
                  placeholder="مثلاً: اتمام بخش دوم و نوشتن جمع‌بندی"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  تاریخ برنامه
                </label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => isValidISODate(e.target.value) && setFormDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 md:col-span-4">
                <button
                  type="button"
                  onClick={closeAddEditModal}
                  className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#334155] dark:text-slate-300 dark:hover:bg-[#1A2436]"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[var(--app-accent)] px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
                >
                  {editingBlock ? 'ذخیره تغییرات' : 'افزودن کارت به تایم‌لاین'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSaveUnplanned} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-4">
              <div className="md:col-span-4">
                <label
                  htmlFor="unplanned-linked-task"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  اتصال به تسک / هدف (اختیاری)
                </label>
                <select
                  id="unplanned-linked-task"
                  value={formLinkedTaskId}
                  onChange={(e) => handleSelectUnplannedTask(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                >
                  <option value="">بدون اتصال به تسک</option>
                  {tasks.map((task) => {
                    const domainName = domainMap.get(task.domainId);
                    return (
                      <option key={task.id} value={task.id}>
                        {task.title}
                        {domainName ? ` (${domainName})` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  عنوان فعالیت خارج از برنامه *
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="مثلاً: پاسخ فوری به ایمیل استاد یا رفع مشکل سیستم"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  حوزه
                </label>
                <select
                  value={formDomainId}
                  onChange={(e) => setFormDomainId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                >
                  {domains.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  مدت زمان انجام کار
                </label>
                <input
                  type="number"
                  min={5}
                  max={600}
                  value={formUnplannedMinutes}
                  onChange={(e) => setFormUnplannedMinutes(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>

              <div className="md:col-span-4">
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  انتخاب سریع بازه زمانی
                </span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {DURATION_PRESETS.map((preset) => (
                    <button
                      key={preset.minutes}
                      type="button"
                      onClick={() => setFormUnplannedMinutes(preset.minutes)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors tabular-nums ${
                        formUnplannedMinutes === preset.minutes
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  میزان تمرکز (۱ تا ۵)
                </label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 5].map((score) => (
                    <button
                      key={score}
                      type="button"
                      onClick={() => setFormUnplannedFocus(score)}
                      className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                        formUnplannedFocus === score
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {score.toLocaleString('fa-IR')} · {FOCUS_LABELS[score]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 md:col-span-4">
                <button
                  type="button"
                  onClick={closeAddEditModal}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  ثبت با وضعیت موفقیت
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 3-Column Throwing Workspace: Physical LEFT (عدم تحقق برنامه) — CENTER (تایم‌لاین شناور) — Physical RIGHT (موفقیت) */}
      <div dir="ltr" className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* PHYSICAL LEFT COLUMN: عدم تحقق برنامه (قرمز ملایم/هشدار) */}
        <section
          dir="rtl"
          className="order-3 rounded-xl border border-rose-200/70 bg-rose-50/35 p-4 lg:order-1 lg:col-span-3 dark:border-rose-900/40 dark:bg-rose-950/15"
        >
          <div className="flex items-center justify-between border-b border-rose-200/60 pb-3 dark:border-rose-900/40">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
              <ArrowLeft className="h-4 w-4" />
              <h2 className="text-sm font-bold">عدم تحقق برنامه</h2>
            </div>
            <span className="text-xs font-bold text-rose-700 tabular-nums dark:text-rose-300">
              {missedBlocks.length.toLocaleString('fa-IR')}
            </span>
          </div>

          <div className="mt-3 space-y-2.5">
            {missedBlocks.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                موردی در بخش عدم تحقق برنامه ثبت نشده است.
              </p>
            ) : (
              <AnimatePresence initial={false}>
                {missedBlocks.map((block) => (
                  <motion.div
                    key={block.id}
                    layout
                    initial={{ opacity: 0, x: 40 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -40 }}
                    transition={{ duration: 0.2 }}
                    className="rounded-lg border border-rose-200/90 bg-white p-3.5 dark:border-rose-900/50 dark:bg-[#1E293B]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                        {block.title}
                      </h3>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            openPlannedForm(block);
                          }}
                          className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          aria-label="ویرایش برنامه"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSafeDelete(block.id);
                          }}
                          className="rounded p-0.5 text-slate-400 hover:text-rose-600"
                          aria-label="حذف"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{domainMap.get(block.domainId) ?? 'سایر'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        زمان هدف: {block.targetMinutes.toLocaleString('fa-IR')} دقیقه
                      </span>
                      {block.linkedTaskId && taskMap.has(block.linkedTaskId) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            تسک: {taskMap.get(block.linkedTaskId)?.title}
                          </span>
                        </>
                      )}
                    </div>
                    {(() => {
                      const blockReasons = getBlockMissReasons(block);
                      const hasText = Boolean(block.missReasonText?.trim());
                      if (blockReasons.length === 0 && !hasText) return null;
                      return (
                        <div className="mt-2 space-y-1.5">
                          {blockReasons.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1">
                              {blockReasons.map((reason) => (
                                <span
                                  key={reason}
                                  className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
                                >
                                  {reason}
                                </span>
                              ))}
                            </div>
                          )}
                          {hasText && (
                            <p
                              className="text-xs font-medium text-rose-700 dark:text-rose-300"
                              title={formatBlockMissReasonsDisplay(block)}
                            >
                              توضیح: {block.missReasonText}
                            </p>
                          )}
                        </div>
                      );
                    })()}
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setExecutingBlock(block);
                        }}
                        className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        ثبت / ویرایش عملکرد
                      </button>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleUndoBlock(block);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                      >
                        <RotateCcw className="h-3 w-3" />
                        بازگردانی
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </div>
        </section>

        {/* PHYSICAL CENTER COLUMN: FLOATING RECTANGULAR CARDS */}
        <section dir="rtl" className="order-1 space-y-4 lg:order-2 lg:col-span-6">
          {pendingBlocks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E2E8F0] bg-white px-6 py-14 text-center dark:border-[#334155] dark:bg-[#1E293B]">
              <p className="text-base font-bold text-slate-800 dark:text-slate-200">
                {dayBlocks.length === 0
                  ? 'هنوز برنامه‌ای برای این تاریخ نوشته نشده است'
                  : 'تمامی کارت‌های این روز پایش و ثبت شده‌اند'}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {dayBlocks.length === 0
                  ? 'در بخش «برنامه» برنامه‌های این روز را تعریف کنید یا فعالیت خارج از برنامه ثبت نمایید.'
                  : 'می‌توانید نتیجه کارت‌های ثبت‌شده را در ستون‌های کناری مرور کنید یا فعالیت خارج از برنامه بیفزایید.'}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={onOpenSchedule}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-medium text-white hover:opacity-90"
                >
                  <CalendarDays className="h-4 w-4" />
                  رفتن به بخش برنامه
                </button>
                <button
                  type="button"
                  onClick={openUnplannedForm}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Zap className="h-4 w-4 text-amber-600" />
                  ثبت فعالیت خارج از برنامه
                </button>
              </div>
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {pendingBlocks.map((block) => {
                const isDoneFormOpen =
                  activePanel?.blockId === block.id && activePanel.mode === 'done';
                const isMissedFormOpen =
                  activePanel?.blockId === block.id && activePanel.mode === 'missed';
                const isAnyFormOpen =
                  isDoneFormOpen ||
                  isMissedFormOpen ||
                  executingBlock?.id === block.id ||
                  editingBlock?.id === block.id ||
                  flyingCard?.id === block.id ||
                  showAddModal !== null;
                const isFlyingRight =
                  flyingCard?.id === block.id && flyingCard.direction === 'right';
                const isFlyingLeft =
                  flyingCard?.id === block.id && flyingCard.direction === 'left';
                const isDraggingRight =
                  dragPreview?.blockId === block.id && dragPreview.side === 'right';
                const isDraggingLeft =
                  dragPreview?.blockId === block.id && dragPreview.side === 'left';

                return (
                  <motion.div
                    key={block.id}
                    layout
                    drag={isAnyFormOpen ? false : 'x'}
                    dragConstraints={{ left: -120, right: 120 }}
                    dragElastic={0.35}
                    dragSnapToOrigin
                    onDrag={(event, info) => handleCardDrag(block.id, event, info)}
                    onDragEnd={(event, info) => handleCardDragEnd(block, event, info)}
                    whileDrag={{ scale: 1.01, cursor: 'grabbing' }}
                    initial={{ opacity: 0, y: 12 }}
                    animate={
                      isFlyingRight
                        ? {
                            x: 180,
                            rotate: 4,
                            opacity: 0,
                            scale: 0.96,
                          }
                        : isFlyingLeft
                        ? {
                            x: -180,
                            rotate: -4,
                            opacity: 0,
                            scale: 0.96,
                          }
                        : { x: 0, y: 0, rotate: 0, opacity: 1, scale: 1 }
                    }
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                    className={`overflow-hidden rounded-xl border shadow-sm transition-colors ${
                      isFlyingRight || isDraggingRight
                        ? 'border-emerald-500 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/50'
                        : isFlyingLeft || isDraggingLeft
                        ? 'border-rose-400 bg-rose-50/70 dark:border-rose-500 dark:bg-rose-950/50'
                        : 'border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]'
                    }`}
                  >
                    {/* Physical 3-Zone Rectangular Floating Card: Left Option (عدم تحقق برنامه) | Center Content | Right Option (موفقیت) */}
                    <div dir="ltr" className="flex items-stretch">
                      {/* PHYSICAL LEFT OPTION: عدم تحقق برنامه */}
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isMissedFormOpen) {
                            setActivePanel(null);
                          } else {
                            openLeftUnfulfilledForm(block);
                          }
                        }}
                        className={`flex w-24 shrink-0 flex-col items-center justify-center gap-1.5 border-r px-2 py-4 text-center transition-colors sm:w-28 ${
                          isMissedFormOpen || isDraggingLeft
                            ? 'border-rose-200 bg-rose-600 text-white dark:border-rose-900'
                            : 'border-slate-100 bg-rose-50/40 text-rose-700 hover:bg-rose-50 dark:border-slate-800 dark:bg-rose-950/20 dark:text-rose-300 dark:hover:bg-rose-950/40'
                        }`}
                        title="عدم تحقق برنامه"
                      >
                        <ArrowLeft className="h-4 w-4" />
                        <span className="text-[11px] font-bold leading-snug">
                          عدم تحقق برنامه
                        </span>
                      </button>

                      {/* CENTER CARD CONTENT (DRAGGABLE) */}
                      <div
                        dir="rtl"
                        className={`flex min-w-0 flex-1 flex-col justify-between p-4 ${
                          !isAnyFormOpen ? 'cursor-grab active:cursor-grabbing' : ''
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2">
                              <GripVertical
                                className="mt-1 h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600"
                                aria-hidden="true"
                              />
                              <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                                {block.title}
                              </h3>
                            </div>
                            <div
                              className="flex shrink-0 items-center gap-1.5"
                              onPointerDown={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExecutingBlock(block);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                title="ثبت عملکرد واقعی و مقایسه"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--app-accent)]" />
                                ثبت عملکرد
                              </button>
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openPlannedForm(block);
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                aria-label="ویرایش برنامه"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSafeDelete(block.id);
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                                aria-label="حذف برنامه"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-2 pr-6 text-xs text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1 font-medium text-slate-700 tabular-nums dark:text-slate-300">
                              <Clock className="h-3.5 w-3.5 text-slate-400" />
                              {block.startTime} تا {block.endTime}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              زمان هدف: {formatMinutesToPersian(block.targetMinutes)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{domainMap.get(block.domainId) ?? 'سایر'}</span>
                            {block.linkedTaskId && taskMap.has(block.linkedTaskId) && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-slate-700 dark:text-slate-300">
                                  تسک: {taskMap.get(block.linkedTaskId)?.title}
                                </span>
                              </>
                            )}
                          </div>

                          {block.deliverableNote && (
                            <p className="mt-1.5 pr-6 text-xs text-slate-600 dark:text-slate-300">
                              خروجی: {block.deliverableNote}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* PHYSICAL RIGHT OPTION: موفقیت (سبز) */}
                      <div
                        className={`flex w-24 shrink-0 flex-col border-l transition-colors sm:w-28 ${
                          isDoneFormOpen || isDraggingRight
                            ? 'border-emerald-200 bg-emerald-600 text-white dark:border-emerald-900'
                            : 'border-slate-100 bg-emerald-50/40 text-emerald-700 dark:border-slate-800 dark:bg-emerald-950/20 dark:text-emerald-400'
                        }`}
                      >
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            successClickCtrlRef.current.handleClick(
                              block.id,
                              e.detail,
                              () => {
                                if (isDoneFormOpen) {
                                  setActivePanel(null);
                                } else {
                                  openRightSuccessForm(block);
                                }
                              }
                            );
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            successClickCtrlRef.current.handleDoubleClick(
                              block.id,
                              () => submitSuccessThrow(block, block.targetMinutes, 4)
                            );
                          }}
                          className={`flex flex-1 flex-col items-center justify-center gap-1.5 px-2 py-3 text-center transition-colors ${
                            isDoneFormOpen || isDraggingRight
                              ? 'hover:bg-emerald-700/40'
                              : 'hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                          }`}
                          title="موفقیت (تک‌کلیک: باز کردن فرم | دوبار کلیک: ثبت فوری با زمان هدف)"
                        >
                          <ArrowRight className="h-4 w-4" />
                          <span className="text-xs font-bold leading-snug">موفقیت</span>
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            submitSuccessThrow(block, block.targetMinutes, 4);
                          }}
                          className={`flex items-center justify-center gap-1 border-t px-1.5 py-1.5 text-[10px] font-bold transition-colors ${
                            isDoneFormOpen || isDraggingRight
                              ? 'border-emerald-400/40 text-emerald-50 hover:bg-emerald-700/60'
                              : 'border-emerald-200/70 text-emerald-700 hover:bg-emerald-100/70 dark:border-emerald-900/50 dark:text-emerald-300 dark:hover:bg-emerald-900/40'
                          }`}
                          aria-label="ثبت سریع موفقیت با زمان هدف"
                          title={`ثبت فوری با زمان هدف (${block.targetMinutes.toLocaleString('fa-IR')} دقیقه و تمرکز ۴)`}
                        >
                          <Zap className="h-3 w-3" />
                          <span>ثبت فوری</span>
                        </button>
                      </div>
                    </div>

                    {/* INLINE FORM FOR RIGHT OPTION: موفقیت (Duration Presets + Custom Add + Double-Click Quick Submit + Keep Submit/Cancel Buttons) */}
                    {isDoneFormOpen && (
                      <div
                        dir="rtl"
                        className="border-t border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20"
                      >
                        <div className="space-y-4">
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                ۱. مدت زمان انجام کار را انتخاب کنید
                              </span>
                              <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                تک‌کلیک: انتخاب · دوبار کلیک: ثبت فوری · هدف: {block.targetMinutes.toLocaleString('fa-IR')} د
                              </span>
                            </div>

                            {/* Duration Presets (10..60 + user-added custom options) */}
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {allDurationOptions.map((preset) => {
                                const isSelected = actualMinutesInput === preset.minutes;
                                return (
                                  <div key={preset.minutes} className="inline-flex items-center">
                                    <button
                                      type="button"
                                      onClick={() => setActualMinutesInput(preset.minutes)}
                                      onDoubleClick={() => submitSuccessThrow(block, preset.minutes)}
                                      title="تک‌کلیک: انتخاب زمان | دوبار کلیک: ثبت فوری موفقیت"
                                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors tabular-nums ${
                                        isSelected
                                          ? 'border-emerald-600 bg-emerald-600 text-white'
                                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200 dark:hover:bg-slate-800'
                                      }`}
                                    >
                                      <span>{preset.label}</span>
                                      {preset.isCustom && (
                                        <span
                                          role="button"
                                          tabIndex={0}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onRemoveCustomDuration(preset.minutes);
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                              e.stopPropagation();
                                              onRemoveCustomDuration(preset.minutes);
                                            }
                                          }}
                                          className="mr-0.5 rounded px-0.5 text-[10px] opacity-75 hover:opacity-100"
                                          aria-label="حذف مورد پیشنهادی"
                                        >
                                          ×
                                        </span>
                                      )}
                                    </button>
                                  </div>
                                );
                              })}

                              {/* Add new suggested duration button */}
                              {!showNewDurationInput ? (
                                <button
                                  type="button"
                                  onClick={() => setShowNewDurationInput(true)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-dashed border-emerald-400 bg-white/80 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-400"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  افزودن مورد پیشنهادی جدید
                                </button>
                              ) : (
                                <div className="flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2 py-1 dark:border-emerald-800 dark:bg-slate-900">
                                  <input
                                    type="number"
                                    min={1}
                                    max={720}
                                    value={newDurationDraft}
                                    onChange={(e) => setNewDurationDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleAddDurationPresetSubmit();
                                      }
                                    }}
                                    placeholder="دقیقه (مثلاً ۴۵)"
                                    className="w-24 bg-transparent text-xs font-bold text-slate-900 tabular-nums focus:outline-none dark:text-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={handleAddDurationPresetSubmit}
                                    className="rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                                  >
                                    افزودن
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShowNewDurationInput(false);
                                      setNewDurationDraft('');
                                    }}
                                    className="text-slate-400 hover:text-slate-600"
                                    aria-label="بستن"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Custom Minute Input */}
                            <div className="mt-2.5 flex items-center gap-2">
                              <label
                                htmlFor={`custom-min-${block.id}`}
                                className="text-xs text-slate-600 dark:text-slate-400"
                              >
                                یا عدد دلخواه (دقیقه):
                              </label>
                              <input
                                id={`custom-min-${block.id}`}
                                type="number"
                                min={1}
                                max={720}
                                value={actualMinutesInput}
                                onChange={(e) => setActualMinutesInput(Number(e.target.value))}
                                className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 tabular-nums focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                              ۲. میزان تمرکز (۱ تا ۵)
                            </label>
                            <div className="mt-2 grid grid-cols-5 gap-1.5">
                              {[1, 2, 3, 4, 5].map((score) => (
                                <button
                                  key={score}
                                  type="button"
                                  onClick={() => setFocusScoreInput(score)}
                                  className={`rounded-lg border py-2 text-center text-xs font-bold transition-colors tabular-nums ${
                                    focusScoreInput === score
                                      ? 'border-emerald-600 bg-emerald-600 text-white'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200'
                                  }`}
                                >
                                  {score.toLocaleString('fa-IR')}
                                </button>
                              ))}
                            </div>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                              سطح تمرکز: {FOCUS_LABELS[focusScoreInput]}
                            </p>
                          </div>

                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setActivePanel(null)}
                              className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              انصراف
                            </button>
                            <button
                              type="button"
                              onClick={() => submitSuccessThrow(block)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-emerald-700"
                            >
                              <ArrowRight className="h-3.5 w-3.5" />
                              ثبت
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* INLINE FORM FOR LEFT OPTION: عدم تحقق برنامه (Multi-Select Reasons + Custom Add + Optional Note + Submit/Cancel) */}
                    {isMissedFormOpen && (
                      <div
                        dir="rtl"
                        className="border-t border-rose-200/80 bg-rose-50/40 p-4 dark:border-rose-900/40 dark:bg-rose-950/20"
                      >
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                              ثبت دلایل عدم تحقق در این بازه (اختیاری — چندانتخابی)
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              کلیک برای انتخاب یا لغو هم‌زمان چند دلیل
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {allMissReasonOptions.map(({ tag, isCustom }) => {
                              const selected = missTagsInput.includes(tag);
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => toggleMissReasonTag(tag)}
                                  title="کلیک برای انتخاب یا لغو انتخاب دلیل"
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                    selected
                                      ? 'border-rose-600 bg-rose-600 text-white'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200'
                                  }`}
                                >
                                  {selected && <Check className="h-3 w-3 shrink-0" />}
                                  <span>{tag}</span>
                                  {isCustom && (
                                    <span
                                      role="button"
                                      tabIndex={0}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setMissTagsInput((prev) =>
                                          prev.filter((item) => item !== tag)
                                        );
                                        onRemoveCustomMissReason(tag);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.stopPropagation();
                                          setMissTagsInput((prev) =>
                                            prev.filter((item) => item !== tag)
                                          );
                                          onRemoveCustomMissReason(tag);
                                        }
                                      }}
                                      className="mr-0.5 rounded px-0.5 text-[10px] opacity-75 hover:opacity-100"
                                      aria-label="حذف مورد پیشنهادی"
                                    >
                                      ×
                                    </span>
                                  )}
                                </button>
                              );
                            })}

                            {/* Add new suggested reason button */}
                            {!showNewReasonInput ? (
                              <button
                                type="button"
                                onClick={() => setShowNewReasonInput(true)}
                                className="inline-flex items-center gap-1 rounded-lg border border-dashed border-rose-300 bg-white/80 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                افزودن مورد پیشنهادی جدید
                              </button>
                            ) : (
                              <div className="flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-2 py-1 dark:border-rose-800 dark:bg-slate-900">
                                <input
                                  type="text"
                                  value={newReasonDraft}
                                  onChange={(e) => setNewReasonDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleAddMissReasonSubmit();
                                    }
                                  }}
                                  placeholder="عنوان علت جدید..."
                                  className="w-32 bg-transparent text-xs font-medium text-slate-900 focus:outline-none dark:text-white"
                                />
                                <button
                                  type="button"
                                  onClick={handleAddMissReasonSubmit}
                                  className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-rose-700"
                                >
                                  افزودن
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowNewReasonInput(false);
                                    setNewReasonDraft('');
                                  }}
                                  className="text-slate-400 hover:text-slate-600"
                                  aria-label="بستن"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          {missTagsInput.length > 0 ? (
                            <div className="rounded-lg border border-rose-200/80 bg-white/80 px-3 py-2 dark:border-rose-900/40 dark:bg-slate-900/70">
                              <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                دلایل انتخاب‌شده ({missTagsInput.length.toLocaleString('fa-IR')} مورد):
                              </span>
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {missTagsInput.map((reason) => (
                                  <span
                                    key={reason}
                                    className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
                                  >
                                    <span>{reason}</span>
                                    <button
                                      type="button"
                                      onClick={() => toggleMissReasonTag(reason)}
                                      className="text-rose-500 hover:text-rose-800 dark:hover:text-rose-200"
                                      aria-label={`حذف ${reason}`}
                                    >
                                      ×
                                    </button>
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              می‌توانید بدون انتخاب دلیل نیز این مورد را ثبت کنید.
                            </p>
                          )}

                          <input
                            type="text"
                            value={missTextInput}
                            onChange={(e) => setMissTextInput(e.target.value)}
                            placeholder="توضیح کوتاه اختیاری (یا بدون توضیح ثبت کنید)..."
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-rose-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />

                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setActivePanel(null)}
                              className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              انصراف
                            </button>
                            <button
                              type="button"
                              onClick={() => submitUnfulfilledThrow(block)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-rose-700"
                            >
                              <ArrowLeft className="h-3.5 w-3.5" />
                              ثبت
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}
        </section>

        {/* PHYSICAL RIGHT COLUMN: موفقیت (سبز) */}
        <section
          dir="rtl"
          className="order-2 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 lg:order-3 lg:col-span-3 dark:border-emerald-900/50 dark:bg-emerald-950/15"
        >
          <div className="flex items-center justify-between border-b border-emerald-200/70 pb-3 dark:border-emerald-900/40">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <ArrowRight className="h-4 w-4" />
              <h2 className="text-sm font-bold">موفقیت</h2>
            </div>
            <span className="text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              {doneBlocks.length.toLocaleString('fa-IR')}
            </span>
          </div>

          <div className="mt-3 space-y-2.5">
            {doneBlocks.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                هنوز کارتی با وضعیت موفقیت ثبت نشده است.
              </p>
            ) : (
              <AnimatePresence initial={false}>
                {doneBlocks.map((block) => (
                  <motion.div
                    key={block.id}
                    layout
                    initial={{ opacity: 0, x: -40 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 40 }}
                    transition={{ duration: 0.2 }}
                    className="rounded-xl border border-emerald-200 bg-white p-3.5 dark:border-emerald-900/60 dark:bg-[#1E293B]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                          {block.outcome === 'replaced' && block.actualTitle
                            ? block.actualTitle
                            : block.title}
                        </h3>
                        {block.outcome === 'replaced' && block.actualTitle && (
                          <p className="mt-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                            جایگزین برنامه اولیه: «{block.title}»
                          </p>
                        )}
                        {block.outcome === 'incomplete' && (
                          <span className="mt-0.5 inline-block text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            انجام ناقص
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            openPlannedForm(block);
                          }}
                          className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          aria-label="ویرایش برنامه"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSafeDelete(block.id);
                          }}
                          className="rounded p-0.5 text-slate-400 hover:text-rose-600"
                          aria-label="حذف"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{domainMap.get(block.domainId) ?? 'سایر'}</span>
                      {block.isUnplanned && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-amber-700 dark:text-amber-400">
                            خارج از برنامه
                          </span>
                        </>
                      )}
                      {block.linkedTaskId && taskMap.has(block.linkedTaskId) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            تسک: {taskMap.get(block.linkedTaskId)?.title}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs tabular-nums">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        مدت اجرا: {(block.actualMinutes ?? 0).toLocaleString('fa-IR')} دقیقه
                        {!block.isUnplanned &&
                          ` (هدف ${block.targetMinutes.toLocaleString('fa-IR')})`}
                      </span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                        تمرکز {(block.focusScore ?? 0).toLocaleString('fa-IR')}/۵
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setExecutingBlock(block);
                        }}
                        className="text-xs font-medium text-slate-600 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-400"
                      >
                        ویرایش عملکرد واقعی
                      </button>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleUndoBlock(block);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                      >
                        <RotateCcw className="h-3 w-3" />
                        بازگردانی
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </div>
        </section>
      </div>
      {executingBlock && (
        <ActualExecutionModal
          block={executingBlock}
          tasks={tasks}
          allBlocks={blocks}
          domains={domains}
          onClose={() => setExecutingBlock(null)}
          onSaveExecution={(updated, reschedule) => {
            onSaveBlock(updated);
            if (reschedule) {
              onSaveBlock(reschedule);
            }
            setExecutingBlock(null);
          }}
        />
      )}
    </div>
  );
};
