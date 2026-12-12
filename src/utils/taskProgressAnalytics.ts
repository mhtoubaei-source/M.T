import {
  DailyBlock,
  TaskItem,
  TaskMilestone,
  TaskTimeLog,
} from '../types';
import {
  computeDurationMinutes,
  isValidISODate,
  timeToMinutes,
  validateTimeRange,
} from './dateUtils';

export interface MilestoneStats {
  totalCount: number;
  completedCount: number;
  inProgressCount: number;
  notStartedCount: number;
  completionPercent: number | null;
  hasData: boolean;
}

export interface MilestoneTimeAggregation {
  milestoneId: string;
  totalMinutes: number;
  logCount: number;
  latestDate: string | null;
  latestTitle: string | null;
}

export interface UnifiedActivityEntry {
  id: string;
  source: 'manual' | 'daily_block';
  date: string;
  title: string;
  startTime: string;
  endTime: string;
  rawMinutes: number;
  countedMinutes: number;
  deduplicatedOverlapMinutes: number;
  milestoneId?: string;
  linkedBlockId?: string;
  notes?: string;
  focusScore?: number;
  logRef?: TaskTimeLog;
  blockRef?: DailyBlock;
}

export interface DailyTaskProgressRow {
  date: string;
  actualMinutes: number;
  targetMinutes: number | null;
  remainingMinutes: number | null;
  achievementPercent: number | null;
  activityCount: number;
  manualMinutes: number;
  blockMinutes: number;
}

export interface TaskProgressAnalytics {
  milestones: TaskMilestone[];
  milestoneStats: MilestoneStats;
  logs: TaskTimeLog[];
  linkedBlocks: DailyBlock[];
  resolvedLinkedBlocks: DailyBlock[];
  unifiedTimeline: UnifiedActivityEntry[];
  totalActualMinutes: number;
  selectedDateActualMinutes: number;
  dailyTargetMinutes: number | null;
  selectedDateRemainingMinutes: number | null;
  selectedDateAchievementPercent: number | null;
  dailyBreakdown: DailyTaskProgressRow[];
  activeDaysCount: number;
  averageDailyMinutes: number | null;
  latestActivityDate: string | null;
  milestoneTimeMap: Map<string, MilestoneTimeAggregation>;
}

export function getTaskMilestones(task: TaskItem): TaskMilestone[] {
  const list = Array.isArray(task.milestones) ? task.milestones : [];
  return [...list].sort((a, b) => a.order - b.order);
}

export function computeMilestoneStats(milestones: ReadonlyArray<TaskMilestone>): MilestoneStats {
  const totalCount = milestones.length;
  let completedCount = 0;
  let inProgressCount = 0;
  let notStartedCount = 0;

  for (const m of milestones) {
    if (m.status === 'completed') completedCount += 1;
    else if (m.status === 'in_progress') inProgressCount += 1;
    else notStartedCount += 1;
  }

  return {
    totalCount,
    completedCount,
    inProgressCount,
    notStartedCount,
    completionPercent: totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : null,
    hasData: totalCount > 0,
  };
}

export function collectTaskTimeLogs(
  task: TaskItem,
  dbTaskTimeLogs?: ReadonlyArray<TaskTimeLog>
): TaskTimeLog[] {
  const byId = new Map<string, TaskTimeLog>();
  if (Array.isArray(dbTaskTimeLogs)) {
    for (const log of dbTaskTimeLogs) {
      if (log.taskId === task.id) {
        byId.set(log.id, log);
      }
    }
  }
  if (Array.isArray(task.timeLogs)) {
    for (const log of task.timeLogs) {
      if (log.taskId === task.id && !byId.has(log.id)) {
        byId.set(log.id, log);
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return b.startTime.localeCompare(a.startTime);
  });
}

export function isDailyBlockExecutedForTask(block: DailyBlock, taskId: string): boolean {
  if (block.linkedTaskId === taskId) {
    return block.state === 'done' && block.outcome !== 'missed' && block.outcome !== 'replaced';
  }
  if (block.outcome === 'replaced' && block.replacementBlockId === `tsk_${taskId}`) {
    return block.state === 'done';
  }
  return false;
}

export function getLinkedBlocksForTask(
  blocks: ReadonlyArray<DailyBlock>,
  taskId: string
): DailyBlock[] {
  return blocks
    .filter(
      (b) =>
        b.linkedTaskId === taskId ||
        (b.outcome === 'replaced' && b.replacementBlockId === `tsk_${taskId}`)
    )
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.startTime || '').localeCompare(a.startTime || '');
    });
}

export interface TimeLogValidationResult {
  valid: boolean;
  error: string | null;
  durationMinutes: number | null;
  normalizedStart: string;
  normalizedEnd: string;
}

export function validateNewTimeLog(params: {
  taskId: string;
  date: string;
  title: string;
  startTime: string;
  endTime: string;
  existingLogs: ReadonlyArray<TaskTimeLog>;
  editingLogId?: string;
}): TimeLogValidationResult {
  const cleanTitle = params.title.trim();
  if (!cleanTitle) {
    return {
      valid: false,
      error: 'عنوان فعالیت نباید خالی باشد.',
      durationMinutes: null,
      normalizedStart: params.startTime,
      normalizedEnd: params.endTime,
    };
  }
  const cleanDate = params.date.trim();
  if (!isValidISODate(cleanDate)) {
    return {
      valid: false,
      error: 'تاریخ انتخاب‌شده معتبر نیست.',
      durationMinutes: null,
      normalizedStart: params.startTime,
      normalizedEnd: params.endTime,
    };
  }

  const timeCheck = validateTimeRange(params.startTime, params.endTime);
  if (!timeCheck.valid || timeCheck.durationMinutes === null) {
    return {
      valid: false,
      error: timeCheck.error ?? 'بازه زمانی نامعتبر است.',
      durationMinutes: null,
      normalizedStart: timeCheck.normalizedStart,
      normalizedEnd: timeCheck.normalizedEnd,
    };
  }

  const normTitle = cleanTitle.toLowerCase();
  const isDuplicate = params.existingLogs.some(
    (log) =>
      log.id !== params.editingLogId &&
      log.taskId === params.taskId &&
      log.date === cleanDate &&
      log.startTime === timeCheck.normalizedStart &&
      log.endTime === timeCheck.normalizedEnd &&
      log.title.trim().toLowerCase() === normTitle
  );

  if (isDuplicate) {
    return {
      valid: false,
      error: 'گزارش تکراری با همین عنوان، تاریخ و بازه زمانی قبلاً ثبت شده است.',
      durationMinutes: null,
      normalizedStart: timeCheck.normalizedStart,
      normalizedEnd: timeCheck.normalizedEnd,
    };
  }

  return {
    valid: true,
    error: null,
    durationMinutes: timeCheck.durationMinutes,
    normalizedStart: timeCheck.normalizedStart,
    normalizedEnd: timeCheck.normalizedEnd,
  };
}

function getBlockEffectiveDuration(block: DailyBlock): number {
  if (typeof block.actualMinutes === 'number' && block.actualMinutes > 0) {
    return Math.round(block.actualMinutes);
  }
  const s = block.actualStartTime || block.startTime;
  const e = block.actualEndTime || block.endTime;
  return computeDurationMinutes(s, e) ?? 0;
}

function sumMergedIntervalOverlap(
  intervalStart: number,
  intervalEnd: number,
  candidates: Array<{ start: number; end: number }>
): number {
  if (intervalEnd <= intervalStart || candidates.length === 0) return 0;
  const clipped = candidates
    .map((c) => ({
      start: Math.max(intervalStart, c.start),
      end: Math.min(intervalEnd, c.end),
    }))
    .filter((c) => c.end > c.start)
    .sort((a, b) => a.start - b.start);

  if (clipped.length === 0) return 0;
  let total = 0;
  let curStart = clipped[0].start;
  let curEnd = clipped[0].end;
  for (let i = 1; i < clipped.length; i++) {
    const next = clipped[i];
    if (next.start <= curEnd) {
      curEnd = Math.max(curEnd, next.end);
    } else {
      total += curEnd - curStart;
      curStart = next.start;
      curEnd = next.end;
    }
  }
  total += curEnd - curStart;
  return total;
}

export function computeTaskProgressAnalytics(params: {
  task: TaskItem;
  taskTimeLogs?: ReadonlyArray<TaskTimeLog>;
  blocks: ReadonlyArray<DailyBlock>;
  selectedDate: string;
}): TaskProgressAnalytics {
  const { task, taskTimeLogs, blocks, selectedDate } = params;
  const milestones = getTaskMilestones(task);
  const milestoneStats = computeMilestoneStats(milestones);
  const logs = collectTaskTimeLogs(task, taskTimeLogs);
  const linkedBlocks = getLinkedBlocksForTask(blocks, task.id);
  const resolvedLinkedBlocks = linkedBlocks.filter((b) =>
    isDailyBlockExecutedForTask(b, task.id)
  );

  // Build unified activity list without double-counting between TaskTimeLog and DailyBlock
  const unifiedTimeline: UnifiedActivityEntry[] = [];
  const manualIntervalsByDate = new Map<string, Array<{ start: number; end: number }>>();
  const linkedBlockIdsCoveredByLogs = new Set<string>();

  for (const log of logs) {
    const duration =
      Number.isFinite(log.durationMinutes) && log.durationMinutes > 0
        ? Math.round(log.durationMinutes)
        : computeDurationMinutes(log.startTime, log.endTime) ?? 0;

    if (log.linkedBlockId) {
      linkedBlockIdsCoveredByLogs.add(log.linkedBlockId);
    }

    const sM = timeToMinutes(log.startTime, { allow24AsEnd: false });
    const eM = timeToMinutes(log.endTime, { allow24AsEnd: true });
    if (sM !== null && eM !== null && eM > sM) {
      const list = manualIntervalsByDate.get(log.date) ?? [];
      list.push({ start: sM, end: eM });
      manualIntervalsByDate.set(log.date, list);
    }

    unifiedTimeline.push({
      id: log.id,
      source: log.source,
      date: log.date,
      title: log.title,
      startTime: log.startTime,
      endTime: log.endTime,
      rawMinutes: duration,
      countedMinutes: duration,
      deduplicatedOverlapMinutes: 0,
      milestoneId: log.milestoneId,
      linkedBlockId: log.linkedBlockId,
      notes: log.notes,
      logRef: log,
    });
  }

  for (const block of resolvedLinkedBlocks) {
    const rawDuration = getBlockEffectiveDuration(block);
    if (rawDuration <= 0) continue;

    const effStart = block.actualStartTime || block.startTime || '00:00';
    const effEnd = block.actualEndTime || block.endTime || '00:00';
    const displayTitle =
      block.outcome === 'replaced' && block.actualTitle
        ? block.actualTitle
        : block.title;

    let overlapMinutes = 0;
    if (linkedBlockIdsCoveredByLogs.has(block.id)) {
      overlapMinutes = rawDuration;
    } else {
      const bStartM = timeToMinutes(effStart, { allow24AsEnd: false });
      const bEndM = timeToMinutes(effEnd, { allow24AsEnd: true });
      const sameDayLogs = manualIntervalsByDate.get(block.date) ?? [];
      if (bStartM !== null && bEndM !== null && bEndM > bStartM) {
        overlapMinutes = Math.min(
          rawDuration,
          sumMergedIntervalOverlap(bStartM, bEndM, sameDayLogs)
        );
      } else {
        // Handle unplanned block where startTime === endTime: match exact title on same date if already logged
        const normTitle = displayTitle.trim().toLowerCase();
        const hasTitleMatch = logs.some(
          (l) => l.date === block.date && l.title.trim().toLowerCase() === normTitle
        );
        if (hasTitleMatch) {
          overlapMinutes = rawDuration;
        }
      }
    }

    const countedMinutes = Math.max(0, rawDuration - overlapMinutes);
    unifiedTimeline.push({
      id: `blk_entry_${block.id}`,
      source: 'daily_block',
      date: block.date,
      title: displayTitle,
      startTime: effStart,
      endTime: effEnd,
      rawMinutes: rawDuration,
      countedMinutes,
      deduplicatedOverlapMinutes: overlapMinutes,
      linkedBlockId: block.id,
      notes: block.deliverableNote,
      focusScore: block.focusScore,
      blockRef: block,
    });
  }

  unifiedTimeline.sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return b.startTime.localeCompare(a.startTime);
  });

  const dailyTargetMinutes =
    typeof task.dailyTargetMinutes === 'number' &&
    Number.isFinite(task.dailyTargetMinutes) &&
    task.dailyTargetMinutes > 0
      ? Math.round(task.dailyTargetMinutes)
      : null;

  let totalActualMinutes = 0;
  let selectedDateActualMinutes = 0;
  const byDate = new Map<
    string,
    { actual: number; count: number; manual: number; block: number }
  >();

  for (const entry of unifiedTimeline) {
    totalActualMinutes += entry.countedMinutes;
    if (entry.date === selectedDate) {
      selectedDateActualMinutes += entry.countedMinutes;
    }
    if (entry.countedMinutes > 0) {
      const cur = byDate.get(entry.date) ?? { actual: 0, count: 0, manual: 0, block: 0 };
      cur.actual += entry.countedMinutes;
      cur.count += 1;
      if (entry.source === 'manual') cur.manual += entry.countedMinutes;
      else cur.block += entry.countedMinutes;
      byDate.set(entry.date, cur);
    }
  }

  const dailyBreakdown: DailyTaskProgressRow[] = Array.from(byDate.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, stats]) => ({
      date,
      actualMinutes: stats.actual,
      targetMinutes: dailyTargetMinutes,
      remainingMinutes:
        dailyTargetMinutes !== null ? Math.max(0, dailyTargetMinutes - stats.actual) : null,
      achievementPercent:
        dailyTargetMinutes !== null
          ? Math.round((stats.actual / dailyTargetMinutes) * 100)
          : null,
      activityCount: stats.count,
      manualMinutes: stats.manual,
      blockMinutes: stats.block,
    }));

  const activeDaysCount = dailyBreakdown.length;
  const averageDailyMinutes =
    activeDaysCount > 0 ? Math.round(totalActualMinutes / activeDaysCount) : null;
  const latestActivityDate = dailyBreakdown.length > 0 ? dailyBreakdown[0].date : null;

  const selectedDateRemainingMinutes =
    dailyTargetMinutes !== null
      ? Math.max(0, dailyTargetMinutes - selectedDateActualMinutes)
      : null;
  const selectedDateAchievementPercent =
    dailyTargetMinutes !== null
      ? Math.round((selectedDateActualMinutes / dailyTargetMinutes) * 100)
      : null;

  // Milestone <-> Time Log Aggregation (strictly computed from logs with milestoneId)
  const milestoneTimeMap = new Map<string, MilestoneTimeAggregation>();
  for (const m of milestones) {
    milestoneTimeMap.set(m.id, {
      milestoneId: m.id,
      totalMinutes: 0,
      logCount: 0,
      latestDate: null,
      latestTitle: null,
    });
  }
  for (const log of logs) {
    if (!log.milestoneId) continue;
    const agg = milestoneTimeMap.get(log.milestoneId) ?? {
      milestoneId: log.milestoneId,
      totalMinutes: 0,
      logCount: 0,
      latestDate: null,
      latestTitle: null,
    };
    const mins =
      Number.isFinite(log.durationMinutes) && log.durationMinutes > 0
        ? Math.round(log.durationMinutes)
        : computeDurationMinutes(log.startTime, log.endTime) ?? 0;
    agg.totalMinutes += mins;
    agg.logCount += 1;
    if (!agg.latestDate || log.date > agg.latestDate) {
      agg.latestDate = log.date;
      agg.latestTitle = log.title;
    }
    milestoneTimeMap.set(log.milestoneId, agg);
  }

  return {
    milestones,
    milestoneStats,
    logs,
    linkedBlocks,
    resolvedLinkedBlocks,
    unifiedTimeline,
    totalActualMinutes,
    selectedDateActualMinutes,
    dailyTargetMinutes,
    selectedDateRemainingMinutes,
    selectedDateAchievementPercent,
    dailyBreakdown,
    activeDaysCount,
    averageDailyMinutes,
    latestActivityDate,
    milestoneTimeMap,
  };
}
