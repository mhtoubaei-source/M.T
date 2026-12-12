import { DailyBlock } from '../types';
import { addDaysISO, getTodayISO, isValidISODate, minutesTo24hTime, timeToMinutes } from './dateUtils';

export interface FreeTimeSlot {
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  durationMinutes: number;
}

export interface RescheduleSuggestion extends FreeTimeSlot {
  date: string; // YYYY-MM-DD
}

function getOccupiedIntervals(dayBlocks: ReadonlyArray<DailyBlock>): Array<{ start: number; end: number }> {
  const occupied: Array<{ start: number; end: number }> = [];

  for (const b of dayBlocks) {
    // Missed blocks do not occupy actual or future planned time
    if (b.outcome === 'missed' || b.state === 'missed') continue;

    // Use actual times if replaced and valid, otherwise planned start/end
    const rawStart =
      b.outcome === 'replaced' && b.actualStartTime ? b.actualStartTime : b.startTime;
    const rawEnd =
      b.outcome === 'replaced' && b.actualEndTime ? b.actualEndTime : b.endTime;

    const sM = timeToMinutes(rawStart, { allow24AsEnd: false });
    const eM = timeToMinutes(rawEnd, { allow24AsEnd: true });

    if (sM !== null && eM !== null && eM > sM) {
      occupied.push({ start: sM, end: eM });
    } else if (sM !== null && b.isUnplanned) {
      // Legacy unplanned blocks stored startTime === endTime; derive occupied span from actualMinutes/targetMinutes
      const dur = Math.max(1, b.actualMinutes ?? b.targetMinutes ?? 30);
      const computedEnd = Math.min(24 * 60, sM + dur);
      if (computedEnd > sM) {
        occupied.push({ start: sM, end: computedEnd });
      }
    }
  }

  occupied.sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [];
  for (const interval of occupied) {
    if (merged.length === 0) {
      merged.push({ ...interval });
    } else {
      const last = merged[merged.length - 1];
      if (interval.start <= last.end) {
        last.end = Math.max(last.end, interval.end);
      } else {
        merged.push({ ...interval });
      }
    }
  }

  return merged;
}

/**
 * Checks whether [startTime, endTime] overlaps any active planned or unplanned block on the day.
 */
export function checkBlockOverlap(
  dayBlocks: ReadonlyArray<DailyBlock>,
  startTime: string,
  endTime: string,
  excludeBlockId?: string
): DailyBlock | null {
  const startM = timeToMinutes(startTime, { allow24AsEnd: false });
  const endM = timeToMinutes(endTime, { allow24AsEnd: true });
  if (startM === null || endM === null || endM <= startM) return null;

  for (const b of dayBlocks) {
    if (excludeBlockId && b.id === excludeBlockId) continue;
    if (b.outcome === 'missed' || b.state === 'missed') continue;

    const bStartM = timeToMinutes(b.startTime, { allow24AsEnd: false });
    let bEndM = timeToMinutes(b.endTime, { allow24AsEnd: true });
    if (bStartM !== null && (bEndM === null || bEndM <= bStartM) && b.isUnplanned) {
      bEndM = Math.min(24 * 60, bStartM + Math.max(1, b.actualMinutes ?? b.targetMinutes ?? 30));
    }
    if (bStartM === null || bEndM === null || bEndM <= bStartM) continue;

    if (startM < bEndM && endM > bStartM) {
      return b;
    }
  }
  return null;
}

/**
 * Finds all available (unoccupied) time gaps in a given day's blocks between 06:00 and 24:00.
 * Includes both planned and unplanned (isUnplanned) blocks as occupied intervals.
 */
export function findFreeTimeSlots(dayBlocks: ReadonlyArray<DailyBlock>): FreeTimeSlot[] {
  const dayStartM = 6 * 60; // 06:00
  const dayEndM = 24 * 60; // 24:00
  const merged = getOccupiedIntervals(dayBlocks);

  const freeSlots: FreeTimeSlot[] = [];
  let cursor = dayStartM;

  for (const interval of merged) {
    if (interval.start > cursor) {
      const dur = interval.start - cursor;
      if (dur >= 10) {
        const startStr = minutesTo24hTime(cursor, { allow24AsEnd: false });
        const endStr = minutesTo24hTime(interval.start, { allow24AsEnd: true });
        if (startStr && endStr) {
          freeSlots.push({ startTime: startStr, endTime: endStr, durationMinutes: dur });
        }
      }
    }
    cursor = Math.max(cursor, interval.end);
  }

  if (dayEndM > cursor) {
    const dur = dayEndM - cursor;
    if (dur >= 10) {
      const startStr = minutesTo24hTime(cursor, { allow24AsEnd: false });
      const endStr = minutesTo24hTime(dayEndM, { allow24AsEnd: true });
      if (startStr && endStr) {
        freeSlots.push({ startTime: startStr, endTime: endStr, durationMinutes: dur });
      }
    }
  }

  return freeSlots;
}

/**
 * Strictly recommends only free slots whose duration is >= requiredMinutes.
 * Never returns slots shorter than requiredMinutes.
 */
export function recommendSlotsForTask(
  dayBlocks: ReadonlyArray<DailyBlock>,
  requiredMinutes = 60
): FreeTimeSlot[] {
  const minRequired = Math.max(1, Math.round(requiredMinutes));
  const free = findFreeTimeSlots(dayBlocks);
  return free.filter((slot) => slot.durationMinutes >= minRequired);
}

/**
 * Finds real free slots across preferredDate and upcoming days for rescheduling missed/incomplete blocks.
 */
export function findRescheduleSuggestions(
  allBlocks: ReadonlyArray<DailyBlock>,
  preferredDate: string,
  requiredMinutes: number,
  daysAhead = 5
): RescheduleSuggestion[] {
  const baseDate = isValidISODate(preferredDate) ? preferredDate : getTodayISO();
  const minRequired = Math.max(5, Math.round(requiredMinutes));
  const suggestions: RescheduleSuggestion[] = [];

  for (let offset = 0; offset <= daysAhead; offset++) {
    const targetDate = addDaysISO(baseDate, offset);
    const blocksOnDate = allBlocks.filter((b) => b.date === targetDate);
    const matching = recommendSlotsForTask(blocksOnDate, minRequired);
    for (const slot of matching) {
      suggestions.push({
        date: targetDate,
        startTime: slot.startTime,
        endTime: slot.endTime,
        durationMinutes: slot.durationMinutes,
      });
    }
    if (suggestions.length >= 8) break;
  }

  return suggestions.slice(0, 8);
}

export interface PerformanceReportKPIs {
  plannedTotalMinutes: number;
  evaluablePlannedMinutes: number;
  actualTotalMinutes: number;
  matchedProgramMinutes: number;
  replacementMinutes: number;
  missedMinutes: number;
  incompleteMinutes: number;
  unplannedMinutes: number;
  unreportedCount: number;
  incompleteCount: number;
  completeCount: number;
  replacedCount: number;
  missedCount: number;
  complianceRate: number | null; // 0..100 (%) or null when insufficient data
  timeUtilityRate: number | null; // 0..100 (%) or null when plannedTotalMinutes === 0
}

function sumMergedIntervals(intervals: Array<{ start: number; end: number }>): number {
  if (intervals.length === 0) return 0;
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [];
  for (const iv of sorted) {
    if (merged.length === 0) {
      merged.push({ ...iv });
    } else {
      const last = merged[merged.length - 1];
      if (iv.start <= last.end) {
        last.end = Math.max(last.end, iv.end);
      } else {
        merged.push({ ...iv });
      }
    }
  }
  return merged.reduce((sum, iv) => sum + Math.max(0, iv.end - iv.start), 0);
}

/**
 * Computes independent Compliance Rate and Time Utility Rate according to Section 7 rules:
 * - Unreported pending blocks are never counted as done/incomplete/actual time.
 * - Replaced activities do NOT count toward compliance with initial plan.
 * - Missed activities have 0 actual time.
 * - Overlapping actual time intervals on the same day are merged so time is never double-counted.
 * - Returns null for rates when evaluable data is absent ("نامشخص").
 */
export function computePerformanceKPIs(rangeBlocks: ReadonlyArray<DailyBlock>): PerformanceReportKPIs {
  let plannedSum = 0;
  let evaluablePlannedSum = 0;
  let matchedSum = 0;
  let replacementSum = 0;
  let missedSum = 0;
  let incompleteSum = 0;
  let unplannedSum = 0;

  let unreportedCnt = 0;
  let incompleteCnt = 0;
  let completeCnt = 0;
  let replacedCnt = 0;
  let missedCnt = 0;

  // Track actual time per date with interval deduplication to prevent double counting overlaps
  const timedIntervalsByDate = new Map<string, Array<{ start: number; end: number }>>();
  let untimedActualMinutes = 0;

  const recordActualTime = (b: DailyBlock, mins: number) => {
    if (mins <= 0) return;
    const rawS = b.actualStartTime ?? (b.isUnplanned ? b.startTime : undefined);
    const rawE = b.actualEndTime ?? (b.isUnplanned ? b.endTime : undefined);
    const sM = rawS ? timeToMinutes(rawS, { allow24AsEnd: false }) : null;
    const eM = rawE ? timeToMinutes(rawE, { allow24AsEnd: true }) : null;

    if (sM !== null && eM !== null && eM > sM && Math.abs(eM - sM - mins) <= 1) {
      const dateKey = b.date || 'undated';
      const list = timedIntervalsByDate.get(dateKey) ?? [];
      list.push({ start: sM, end: eM });
      timedIntervalsByDate.set(dateKey, list);
    } else {
      untimedActualMinutes += mins;
    }
  };

  for (const b of rangeBlocks) {
    if (!b.isUnplanned) {
      plannedSum += Math.max(0, b.targetMinutes);
    }

    const effectiveOutcome: 'done' | 'incomplete' | 'missed' | 'replaced' | 'pending' =
      b.outcome ?? (b.state === 'done' ? 'done' : b.state === 'missed' ? 'missed' : 'pending');

    if (effectiveOutcome === 'pending') {
      unreportedCnt += 1;
      continue;
    }

    if (!b.isUnplanned) {
      evaluablePlannedSum += Math.max(0, b.targetMinutes);
    }

    if (effectiveOutcome === 'done') {
      completeCnt += 1;
      const actM = Math.max(0, b.actualMinutes ?? b.targetMinutes);
      recordActualTime(b, actM);
      if (b.isUnplanned) {
        unplannedSum += actM;
      } else {
        matchedSum += Math.min(Math.max(0, b.targetMinutes), actM);
      }
    } else if (effectiveOutcome === 'incomplete') {
      incompleteCnt += 1;
      const actM = Math.max(0, b.actualMinutes ?? 0);
      incompleteSum += actM;
      recordActualTime(b, actM);
      if (!b.isUnplanned) {
        matchedSum += Math.min(Math.max(0, b.targetMinutes), actM);
      }
    } else if (effectiveOutcome === 'replaced') {
      replacedCnt += 1;
      // Replaced activity: planned activity is NOT compliant & counts toward missed planned program
      if (!b.isUnplanned) {
        missedSum += Math.max(0, b.targetMinutes);
      }
      // Replacement activity's real time is counted ONCE
      const actM = Math.max(0, b.actualMinutes ?? 0);
      replacementSum += actM;
      recordActualTime(b, actM);
    } else if (effectiveOutcome === 'missed') {
      missedCnt += 1;
      // Missed activity NEVER adds actual minutes
      if (!b.isUnplanned) {
        missedSum += Math.max(0, b.targetMinutes);
      }
    }
  }

  let dedupTimedMinutes = 0;
  timedIntervalsByDate.forEach((intervals) => {
    dedupTimedMinutes += sumMergedIntervals(intervals);
  });

  const actualTotalMinutes = dedupTimedMinutes + untimedActualMinutes;

  const complianceRate =
    evaluablePlannedSum > 0
      ? Math.min(100, Math.round((matchedSum / evaluablePlannedSum) * 100))
      : null;

  const timeUtilityRate =
    plannedSum > 0
      ? Math.min(100, Math.round((actualTotalMinutes / plannedSum) * 100))
      : null;

  return {
    plannedTotalMinutes: plannedSum,
    evaluablePlannedMinutes: evaluablePlannedSum,
    actualTotalMinutes,
    matchedProgramMinutes: matchedSum,
    replacementMinutes: replacementSum,
    missedMinutes: missedSum,
    incompleteMinutes: incompleteSum,
    unplannedMinutes: unplannedSum,
    unreportedCount: unreportedCnt,
    incompleteCount: incompleteCnt,
    completeCount: completeCnt,
    replacedCount: replacedCnt,
    missedCount: missedCnt,
    complianceRate,
    timeUtilityRate,
  };
}
