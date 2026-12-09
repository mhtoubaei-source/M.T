import { DailyBlock, ExecutionOutcome, TaskItem } from '../types';
import { timeToMinutes, minutesTo24hTime } from './dateUtils';

export interface FreeTimeSlot {
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  durationMinutes: number;
}

/**
 * Finds all available (unoccupied) time gaps in a given day's blocks between 06:00 and 24:00.
 */
export function findFreeTimeSlots(dayBlocks: DailyBlock[]): FreeTimeSlot[] {
  const dayStartM = 6 * 60; // 06:00
  const dayEndM = 24 * 60; // 24:00

  const occupied: Array<{ start: number; end: number }> = [];
  for (const b of dayBlocks) {
    if (b.outcome === 'missed') continue; // missed blocks do not occupy time
    const sM = timeToMinutes(b.startTime, { allow24AsEnd: false });
    const eM = timeToMinutes(b.endTime, { allow24AsEnd: true });
    if (sM !== null && eM !== null && eM > sM) {
      occupied.push({ start: sM, end: eM });
    }
  }

  // Sort and merge overlapping intervals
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
 * Recommends best fit free slot(s) for a task needing `requiredMinutes`.
 */
export function recommendSlotsForTask(
  dayBlocks: DailyBlock[],
  requiredMinutes = 60
): FreeTimeSlot[] {
  const free = findFreeTimeSlots(dayBlocks);
  const matching = free.filter((slot) => slot.durationMinutes >= Math.min(30, requiredMinutes));
  return matching.length > 0 ? matching : free;
}

export interface PerformanceReportKPIs {
  plannedTotalMinutes: number;
  actualTotalMinutes: number;
  matchedProgramMinutes: number;
  replacementMinutes: number;
  missedMinutes: number;
  incompleteCount: number;
  completeCount: number;
  complianceRate: number; // 0..100 (%)
  timeUtilityRate: number; // 0..100 (%)
}

/**
 * Computes independent Compliance Rate and Time Utility Rate according to Section 7 rules.
 */
export function computePerformanceKPIs(rangeBlocks: DailyBlock[]): PerformanceReportKPIs {
  let plannedSum = 0;
  let actualSum = 0;
  let matchedSum = 0;
  let replacementSum = 0;
  let missedSum = 0;
  let incompleteCnt = 0;
  let completeCnt = 0;

  for (const b of rangeBlocks) {
    if (!b.isUnplanned) {
      plannedSum += b.targetMinutes;
    }

    const outcome = b.outcome ?? (b.state === 'done' ? 'done' : b.state === 'missed' ? 'missed' : 'incomplete');

    if (outcome === 'done') {
      completeCnt += 1;
      const actM = b.actualMinutes ?? b.targetMinutes;
      actualSum += actM;
      if (!b.isUnplanned) {
        matchedSum += Math.min(b.targetMinutes, actM);
      }
    } else if (outcome === 'incomplete') {
      incompleteCnt += 1;
      const actM = b.actualMinutes ?? Math.round(b.targetMinutes * 0.5);
      actualSum += actM;
      if (!b.isUnplanned) {
        matchedSum += Math.min(b.targetMinutes, actM);
      }
    } else if (outcome === 'replaced') {
      replacementSum += b.actualMinutes ?? b.targetMinutes;
      actualSum += b.actualMinutes ?? b.targetMinutes;
    } else if (outcome === 'missed') {
      missedSum += b.targetMinutes;
    }
  }

  const resolvedBlocks = rangeBlocks.filter((b) => Boolean(b.outcome || b.state !== 'pending'));
  const complianceRate =
    resolvedBlocks.length > 0
      ? Math.round(
          (rangeBlocks.filter((b) => (b.outcome ?? b.state) === 'done').length / resolvedBlocks.length) *
            100
        )
      : 0;

  const timeUtilityRate =
    plannedSum > 0 ? Math.round((Math.min(plannedSum, actualSum) / plannedSum) * 100) : 0;

  return {
    plannedTotalMinutes: plannedSum,
    actualTotalMinutes: actualSum,
    matchedProgramMinutes: matchedSum,
    replacementMinutes: replacementSum,
    missedMinutes: missedSum,
    incompleteCount: incompleteCnt,
    completeCount: completeCnt,
    complianceRate,
    timeUtilityRate,
  };
}
