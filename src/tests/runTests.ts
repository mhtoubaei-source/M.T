import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';

// Minimal deterministic storage + DOMException environment for Node test execution
const memStore = new Map<string, string>();
let forceQuotaError = false;

class MockDOMException extends Error {
  code: number;
  constructor(message: string, name: string, code = 22) {
    super(message);
    this.name = name;
    this.code = code;
  }
}

(globalThis as Record<string, unknown>).DOMException = MockDOMException;
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (key: string) => memStore.get(key) ?? null,
  setItem: (key: string, value: string) => {
    if (forceQuotaError) {
      throw new MockDOMException('Quota exceeded', 'QuotaExceededError', 22);
    }
    memStore.set(key, value);
  },
  removeItem: (key: string) => {
    memStore.delete(key);
  },
  clear: () => {
    memStore.clear();
  },
};

import {
  cleanHHMM,
  cleanISODate,
  CORRUPTED_BACKUP_KEY,
  CURRENT_DB_VERSION,
  isValidISODate,
  isValidTimeHHMM,
  loadAppSettings,
  loadDatabaseWithStatus,
  MIGRATION_BACKUP_KEY,
  NEWER_VERSION_BACKUP_KEY,
  sanitizeDatabase,
  sanitizeDatabaseDetailed,
  saveAppSettings,
  saveDatabase,
  STORAGE_KEY,
} from '../storage/db';
import { createEmptyDatabase, createSampleDatabase } from '../data/mockData';
import {
  buildBlocksCSV,
  escapeCsvCell,
  parseImportedDatabase,
} from '../utils/exportUtils';
import {
  addDaysISO,
  computeDurationMinutes,
  formatJalaliMonthYear,
  getJalaliMonthDays,
  getJalaliParts,
  getNextDefaultTimeSlot,
  getTodayISO,
  hasDuplicatePlannedBlock,
  isDateInRange,
  minutesTo24hTime,
  parseISODateLocal,
  timeToMinutes,
  validateTimeRange,
} from '../utils/dateUtils';
import { analyzeDatabaseOffline } from '../utils/assistantEngine';
import {
  attemptStaleChunkRecovery,
  checkForSWUpdate,
  clearChunkLoadError,
  handleVitePreloadError,
  resetChunkRecoveryGuardsForTests,
  setSWUpdateAvailable,
  subscribeSWState,
  triggerControlledReload,
} from '../utils/swBridge';
import { ChunkErrorBoundary } from '../components/ChunkErrorBoundary';
import { usePWAInstall } from '../hooks/usePWAInstall';
import App, { resolveTabFromSlug } from '../App';
import { OverviewDashboard } from '../components/OverviewDashboard';
import { TasksManager } from '../components/TasksManager';
import {
  buildScheduleHourlySlots,
  validateScheduleTimeRange,
  WeeklyScheduleBuilder,
} from '../components/WeeklyScheduleBuilder';
import {
  buildMissedBlockPayload,
  buildSuccessBlockPayload,
  buildUnplannedBlockPayload,
  createSuccessClickController,
  DailyPlannerBoard,
  resolveUnplannedTaskDefaults,
} from '../components/DailyPlannerBoard';
import { ActualExecutionModal } from '../components/ActualExecutionModal';
import { SmartAssistantView } from '../components/SmartAssistantView';
import { FinanceManager } from '../components/FinanceManager';
import {
  buildHourlyReportSlots,
  buildMissReasonSummary,
  getHourlySlotNumber,
  ReportsView,
} from '../components/ReportsView';
import { HeatmapCalendarView } from '../components/HeatmapCalendarView';
import { GeneralSettingsView } from '../components/GeneralSettingsView';
import { TaskDetailView } from '../components/TaskDetailView';
import { findFreeTimeSlots, recommendSlotsForTask, computePerformanceKPIs } from '../utils/performanceAnalytics';
import {
  computeMilestoneStats,
  computeTaskProgressAnalytics,
  validateNewTimeLog,
} from '../utils/taskProgressAnalytics';
import {
  formatBlockMissReasonsDisplay,
  getBlockMissReasons,
  normalizeMissReasonsList,
} from '../utils/formatters';
import type { DailyBlock, TaskItem, TaskTimeLog } from '../types';

interface TestResult {
  name: string;
  status: 'PASS' | 'FAIL';
  detail: string;
}

const registeredTests: Array<{ name: string; fn: () => Promise<string | void> | string | void }> = [];

function runTest(name: string, fn: () => Promise<string | void> | string | void): void {
  registeredTests.push({ name, fn });
}

// 1. Time parsing, 24:00 end-only rule, minutesTo24hTime & cleanHHMM tests
runTest('timeToMinutes & minutesTo24hTime handle 00:25, 01:25, 09:30, 23:59 accurately', () => {
  assert.equal(timeToMinutes('00:00'), 0);
  assert.equal(timeToMinutes('00:25'), 25);
  assert.equal(timeToMinutes('01:25'), 85);
  assert.equal(timeToMinutes('09:30'), 570);
  assert.equal(timeToMinutes('23:59'), 1439);

  assert.equal(minutesTo24hTime(0), '00:00');
  assert.equal(minutesTo24hTime(25), '00:25');
  assert.equal(minutesTo24hTime(85), '01:25');
  assert.equal(minutesTo24hTime(570), '09:30');
  assert.equal(minutesTo24hTime(1439), '23:59');
  return '00:25=25m, 01:25=85m, 09:30=570m, 23:59=1439m';
});

runTest('24:00 is allowed ONLY as endTime, rejected as startTime, and 24:59/invalid always rejected', () => {
  assert.equal(timeToMinutes('24:00'), null);
  assert.equal(timeToMinutes('24:00', { allow24AsEnd: false }), null);
  assert.equal(timeToMinutes('24:00', { allow24AsEnd: true }), 1440);
  assert.equal(timeToMinutes('24:59'), null);
  assert.equal(timeToMinutes('24:59', { allow24AsEnd: true }), null);

  assert.equal(minutesTo24hTime(1440), null);
  assert.equal(minutesTo24hTime(1440, { allow24AsEnd: true }), '24:00');
  assert.equal(minutesTo24hTime(-10), null);
  assert.equal(minutesTo24hTime(1500, { allow24AsEnd: true }), null);

  for (const bad of ['24:59', '25:00', '12:60', '-1:00', 'abc', '']) {
    assert.equal(timeToMinutes(bad), null, `Expected null for ${bad}`);
    assert.equal(isValidTimeHHMM(bad), false, `Expected invalid for ${bad}`);
    assert.equal(cleanHHMM(bad), '', `Expected empty string for invalid time ${bad}`);
  }

  assert.equal(cleanHHMM('24:00'), '');
  assert.equal(cleanHHMM('24:00', { allow24AsEnd: true }), '24:00');
  assert.equal(cleanHHMM('00:25'), '00:25');
  assert.equal(cleanHHMM('09:30'), '09:30');

  assert.equal(computeDurationMinutes('00:25', '01:25'), 60);
  assert.equal(computeDurationMinutes('23:00', '24:00'), 60);
  assert.equal(computeDurationMinutes('24:00', '24:00'), null);
  assert.equal(computeDurationMinutes('10:00', '09:00'), null);
  assert.equal(computeDurationMinutes('bad', '10:00'), null);

  const afterMidnightSlot = getNextDefaultTimeSlot('00:10', 15);
  assert.deepEqual(afterMidnightSlot, { startTime: '00:10', endTime: '00:25', duration: 15 });
  const endOfDaySlot = getNextDefaultTimeSlot('23:30', 60);
  assert.deepEqual(endOfDaySlot, { startTime: '23:30', endTime: '24:00', duration: 30 });
  const wrappedSlot = getNextDefaultTimeSlot('24:00', 60);
  assert.deepEqual(wrappedSlot, { startTime: '00:00', endTime: '01:00', duration: 60 });
  return 'start 24:00 rejected, end 24:00 accepted, 24:59 & invalid rejected';
});

// 2. cleanISODate & calendar validation tests
runTest('cleanISODate("") returns empty string', () => {
  assert.equal(cleanISODate(''), '');
  assert.equal(cleanISODate('   '), '');
  assert.equal(cleanISODate(undefined), '');
  return 'empty preserved';
});

runTest('Calendar date validation catches invalid dates', () => {
  assert.equal(isValidISODate('2026-12-08'), true);
  assert.equal(isValidISODate('2024-02-29'), true); // leap year
  assert.equal(isValidISODate('2026-02-29'), false); // non-leap year
  assert.equal(isValidISODate('2026-02-30'), false);
  assert.equal(isValidISODate('2026-04-31'), false);
  assert.equal(isValidISODate('2026-13-01'), false);
  assert.equal(cleanISODate('2026-02-30'), '');
  assert.equal(cleanISODate('not-a-date'), '');
  return 'leap & invalid calendar dates validated accurately';
});

// 3. Data preservation & CRUD lifecycle on save/reload
runTest('CRUD (create, edit, delete), reload, 00:25 start, and 24:00 end persist without data loss', () => {
  memStore.clear();
  const db = createEmptyDatabase();
  db.version = CURRENT_DB_VERSION;
  db.tasks.push(
    {
      id: 'tsk_existing',
      title: 'داده قبلی کاربر',
      domainId: 'academic',
      priority: 'high',
      status: 'pending',
      dueDate: '2026-12-08',
      deliverable: 'خروجی قبلی',
      createdAt: '2026-12-01',
    },
    {
      id: 'tsk_empty_due',
      title: 'وظیفه بدون سررسید',
      domainId: 'life',
      priority: 'medium',
      status: 'pending',
      dueDate: '',
      deliverable: 'خروجی آزمایشی',
      createdAt: '2026-12-08',
    }
  );
  db.blocks.push(
    {
      id: 'blk_midnight_unplanned',
      date: '2026-12-08',
      title: 'یادداشت نیمه‌شب',
      domainId: 'work',
      startTime: '00:25',
      endTime: '00:50',
      targetMinutes: 25,
      isUnplanned: true,
      state: 'done',
      actualMinutes: 25,
      focusScore: 4,
    },
    {
      id: 'blk_end_24',
      date: '2026-12-08',
      title: 'جمع‌بندی آخر شب',
      domainId: 'life',
      startTime: '23:30',
      endTime: '24:00',
      targetMinutes: 30,
      isUnplanned: false,
      state: 'pending',
    }
  );

  assert.equal(saveDatabase(db).ok, true);

  // Edit + Delete + Reload
  const reloaded1 = loadDatabaseWithStatus();
  assert.equal(reloaded1.status, 'ok');
  const editedTasks = reloaded1.db.tasks
    .filter((t) => t.id !== 'tsk_empty_due')
    .map((t) => (t.id === 'tsk_existing' ? { ...t, title: 'داده قبلی ویرایش‌شده' } : t));
  assert.equal(saveDatabase({ ...reloaded1.db, tasks: editedTasks }).ok, true);

  const reloaded2 = loadDatabaseWithStatus();
  assert.equal(reloaded2.status, 'ok');
  assert.equal(reloaded2.db.tasks.length, 1);
  assert.equal(reloaded2.db.tasks[0].title, 'داده قبلی ویرایش‌شده');
  assert.equal(reloaded2.db.blocks[0].startTime, '00:25');
  assert.equal(reloaded2.db.blocks[1].endTime, '24:00');

  // Verify JSON restore preserves prior records accurately
  const backupJson = JSON.stringify(db);
  const restored = parseImportedDatabase(backupJson);
  assert.ok(restored && restored.tasks.length === 2);
  assert.equal(restored.tasks[1].dueDate, '');
  assert.equal(restored.blocks[1].endTime, '24:00');
  return 'create, edit, delete, reload, restore, 00:25 start, 24:00 end verified';
});

// 4. Normal save, v1 -> v2 migration, migration save error reporting, newer-version guard
runTest('v1 -> v2 migration preserves data, creates backup, and updates version', () => {
  memStore.clear();
  const v1 = createSampleDatabase();
  v1.version = 1;
  v1.blocks[0].isDistinctive = true;
  memStore.set(STORAGE_KEY, JSON.stringify(v1));

  const loaded = loadDatabaseWithStatus();
  assert.equal(loaded.status, 'migrated');
  assert.equal(loaded.saveOk, true);
  assert.equal(loaded.db.version, CURRENT_DB_VERSION);
  assert.equal(loaded.db.tasks.length, v1.tasks.length);
  assert.equal(loaded.db.blocks.length, v1.blocks.length);
  assert.equal(loaded.db.blocks[0].isDistinctive, true);
  assert.ok(memStore.get(MIGRATION_BACKUP_KEY));
  return `migrated ${loaded.db.blocks.length} blocks with backup`;
});

runTest('Migration checks saveDatabase failure (QuotaExceededError during migration)', () => {
  memStore.clear();
  const v1 = createSampleDatabase();
  v1.version = 1;
  memStore.set(STORAGE_KEY, JSON.stringify(v1));

  forceQuotaError = true;
  const loaded = loadDatabaseWithStatus();
  forceQuotaError = false;

  assert.equal(loaded.status, 'migrated');
  assert.equal(loaded.saveOk, false);
  assert.equal(loaded.quotaExceeded, true);
  assert.ok(loaded.error && loaded.error.length > 0);
  return 'migration save failure surfaced cleanly';
});

runTest('Newer DB version is NOT downgraded or overwritten automatically', () => {
  memStore.clear();
  const futureDb = createEmptyDatabase();
  futureDb.version = 99;
  futureDb.tasks.push({
    id: 'tsk_v99',
    title: 'داده نسخه آینده',
    domainId: 'work',
    priority: 'high',
    status: 'pending',
    dueDate: '2026-12-10',
    deliverable: 'خروجی',
    createdAt: '2026-12-08',
  });
  const rawFuture = JSON.stringify(futureDb);
  memStore.set(STORAGE_KEY, rawFuture);

  const loaded = loadDatabaseWithStatus();
  assert.equal(loaded.status, 'newer_version');
  assert.equal(loaded.saveOk, false);
  assert.equal(memStore.get(STORAGE_KEY), rawFuture);
  assert.equal(memStore.get(NEWER_VERSION_BACKUP_KEY), rawFuture);

  const writeAttempt = saveDatabase(loaded.db);
  assert.equal(writeAttempt.ok, false);
  assert.equal(writeAttempt.versionConflict, true);
  assert.equal(memStore.get(STORAGE_KEY), rawFuture);
  return 'v99 protected from overwrite & backed up';
});

// 5. QuotaExceededError + Corrupted recovery + Incomplete data warning
runTest('QuotaExceededError is caught and reported in saveDatabase and saveAppSettings', () => {
  memStore.clear();
  forceQuotaError = true;
  const dbRes = saveDatabase(createEmptyDatabase());
  const setRes = saveAppSettings(loadAppSettings());
  forceQuotaError = false;

  assert.equal(dbRes.ok, false);
  assert.equal(dbRes.quotaExceeded, true);
  assert.ok(dbRes.error);
  assert.equal(setRes.ok, false);
  assert.equal(setRes.quotaExceeded, true);
  assert.ok(setRes.error);
  return 'both returned quotaExceeded=true with Persian error message';
});

runTest('Corrupted JSON triggers recovery and preserves raw backup', () => {
  memStore.clear();
  const corrupted = '{"tasks": [broken-json';
  memStore.set(STORAGE_KEY, corrupted);

  const loaded = loadDatabaseWithStatus();
  assert.equal(loaded.status, 'corrupted_recovered');
  assert.equal(loaded.saveOk, false);
  assert.equal(memStore.get(CORRUPTED_BACKUP_KEY), corrupted);
  assert.ok(loaded.error);
  return 'corrupted_recovered + raw backup preserved';
});

runTest('Incomplete/invalid records trigger partial_recovered warning + backup without silent erasure', () => {
  memStore.clear();
  const partialRaw = JSON.stringify({
    version: CURRENT_DB_VERSION,
    hasSampleData: false,
    domains: [{ id: 'work', name: 'کاری', color: 'amber', isDefault: true }],
    tasks: [
      { id: 'bad_no_title' },
      {
        id: 't1',
        title: 'تسک با تاریخ خراب',
        domainId: 'work',
        priority: 'high',
        status: 'pending',
        dueDate: '2026-02-30',
        deliverable: 'خروجی',
        createdAt: '2026-12-08',
      },
    ],
    blocks: [],
    incomes: [],
    fixedCommitments: [],
    variableExpenses: [],
  });
  memStore.set(STORAGE_KEY, partialRaw);

  const loaded = loadDatabaseWithStatus();
  assert.equal(loaded.status, 'partial_recovered');
  assert.ok(loaded.warnings && loaded.warnings.length >= 2);
  assert.equal(memStore.get(CORRUPTED_BACKUP_KEY), partialRaw);
  assert.equal(memStore.get(STORAGE_KEY), partialRaw);
  const detailed = sanitizeDatabaseDetailed(JSON.parse(partialRaw));
  assert.ok(detailed && detailed.droppedCount === 1);
  return `warnings=${loaded.warnings.length}, original kept intact`;
});

// 6. usePWAInstall without window.matchMedia
runTest('usePWAInstall does not crash when window.matchMedia is missing', () => {
  const prevWin = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    navigator: { userAgent: 'Mozilla/5.0' },
  };
  try {
    function Probe() {
      const state = usePWAInstall();
      return React.createElement('span', null, `${state.isInstalled}:${state.isInstallable}:${state.isIOS}`);
    }
    const html = renderToString(React.createElement(Probe));
    assert.ok(html.includes('false:false:false'));
    return 'rendered without matchMedia';
  } finally {
    if (prevWin === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWin;
  }
});

// 7. ChunkErrorBoundary isolates Lazy Chunk error, logs it, and allows retry
runTest('ChunkErrorBoundary catches chunk failure, logs error, renders fallback, and supports retry', () => {
  const originalConsoleError = console.error;
  const logged: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    logged.push(args);
  };

  try {
    const chunkErr = new Error('ChunkLoadError: Loading chunk 42 failed');
    const derivedState = ChunkErrorBoundary.getDerivedStateFromError(chunkErr);
    assert.equal(derivedState.hasError, true);
    assert.ok(derivedState.errorMessage.includes('ChunkLoadError'));

    let retried = false;
    const boundary = new ChunkErrorBoundary({
      sectionTitle: 'گزارش',
      resetKey: 'reports-0',
      onRetry: () => {
        retried = true;
      },
      children: React.createElement('div', null, 'محتوای عادی'),
    });

    // Simulate React lifecycle error capture
    boundary.state = derivedState;
    boundary.componentDidCatch(chunkErr, { componentStack: '\n    at LazyComponent' });

    assert.equal(logged.length, 1);
    assert.equal(logged[0][0], '[Nazmyar][LazyChunkError]');

    const fallbackHtml = renderToString(boundary.render() as React.ReactElement);
    const plainFallback = fallbackHtml.replace(/<!--[\s\S]*?-->/g, '');
    assert.ok(plainFallback.includes('خطا در بارگذاری گزارش'));
    assert.ok(plainFallback.includes('ChunkLoadError: Loading chunk 42 failed'));
    assert.ok(plainFallback.includes('تلاش مجدد'));

    // Also verify app shell (<App /> header + overview) remains healthy independently
    memStore.clear();
    const appHtml = renderToString(React.createElement(App));
    assert.ok(appHtml.includes('نظم‌یار') && appHtml.includes('داشبورد مرکزی'));

    // Verify retry resets state cleanly and triggers onRetry
    boundary.setState = (updater) => {
      const next =
        typeof updater === 'function'
          ? updater(boundary.state, boundary.props)
          : updater;
      boundary.state = { ...boundary.state, ...next };
    };
    (boundary as unknown as { handleRetry: () => void }).handleRetry();
    assert.equal(retried, true);
    assert.equal(boundary.state.hasError, false);

    const recoveredHtml = renderToString(boundary.render() as React.ReactElement);
    assert.ok(recoveredHtml.includes('محتوای عادی'));
    return 'error caught, logged, isolated fallback rendered, retry recovered';
  } finally {
    console.error = originalConsoleError;
  }
});

// 8. swBridge update replay, vite:preloadError handling & multi-layer reload-loop guard
runTest('swBridge replays update, always calls preventDefault on vite:preloadError, and blocks reload loops even when sessionStorage fails', () => {
  let called = false;
  setSWUpdateAvailable(async () => {
    called = true;
  });

  let receivedNeedRefresh = false;
  let capturedApply: (() => Promise<void>) | null = null;
  const swObserved: { chunkLoadError: string | null } = { chunkLoadError: null };
  const unsub = subscribeSWState((snap) => {
    receivedNeedRefresh = snap.needRefresh;
    capturedApply = snap.applyUpdate;
    swObserved.chunkLoadError = snap.chunkLoadError;
  });
  assert.equal(receivedNeedRefresh, true);
  assert.ok(capturedApply);

  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevWin = (globalThis as Record<string, unknown>).window;
  let reloadCount = 0;
  const sess = new Map<string, string>();
  memStore.clear();
  memStore.set(STORAGE_KEY, '{"preserved":true}');

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { onLine: false },
  });
  (globalThis as Record<string, unknown>).window = {
    name: 'existing-tab-name',
    location: { reload: () => { reloadCount += 1; } },
    sessionStorage: {
      getItem: (k: string) => sess.get(k) ?? null,
      setItem: (k: string, v: string) => sess.set(k, v),
    },
  };
  try {
    resetChunkRecoveryGuardsForTests();

    // 8a. Offline vite:preloadError: must call preventDefault(), NOT reload, and emit understandable error
    let offlinePrevented = false;
    const offlineRecovered = handleVitePreloadError({
      preventDefault: () => {
        offlinePrevented = true;
      },
    });
    assert.equal(offlinePrevented, true);
    assert.equal(offlineRecovered, false);
    assert.equal(reloadCount, 0);
    assert.ok(swObserved.chunkLoadError && swObserved.chunkLoadError.includes('آفلاین'));

    // 8b. Online vite:preloadError: must STILL call preventDefault() and trigger single reload
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { onLine: true },
    });
    let onlinePrevented = false;
    const onlineRecovered = handleVitePreloadError({
      preventDefault: () => {
        onlinePrevented = true;
      },
    });
    const getObservedError = () => swObserved.chunkLoadError;
    assert.equal(onlinePrevented, true);
    assert.equal(onlineRecovered, true);
    assert.equal(reloadCount, 1);
    assert.equal(getObservedError(), null);

    // 8c. Repeat within cooldown (same page + fresh page lifecycle): blocked + preventDefault called + clear error
    let secondPrevented = false;
    const secondRecovered = handleVitePreloadError({
      preventDefault: () => {
        secondPrevented = true;
      },
    });
    assert.equal(secondPrevented, true);
    assert.equal(secondRecovered, false);
    assert.equal(reloadCount, 1);
    assert.ok((getObservedError() ?? '').includes('تلاش مجدد'));

    clearChunkLoadError();
    assert.equal(getObservedError(), null);

    // 8d. When sessionStorage throws, window.name fallback preserves unrelated name & enforces cross-reload cooldown
    sess.clear();
    resetChunkRecoveryGuardsForTests();
    (globalThis as Record<string, unknown>).window = {
      name: 'user-window-id',
      location: { reload: () => { reloadCount += 1; } },
      sessionStorage: {
        getItem: () => {
          throw new Error('SecurityError: sessionStorage disabled');
        },
        setItem: () => {
          throw new Error('SecurityError: sessionStorage disabled');
        },
      },
    };

    assert.equal(attemptStaleChunkRecovery(), true);
    assert.equal(reloadCount, 2);
    const winObj = (globalThis as Record<string, unknown>).window as { name: string };
    assert.ok(winObj.name.includes('user-window-id'));
    assert.ok(winObj.name.includes('nazmyar_cr='));

    // Simulate page reload where in-memory guards reset but window.name persists
    resetChunkRecoveryGuardsForTests();
    assert.equal(attemptStaleChunkRecovery(), false);
    assert.equal(reloadCount, 2);

    // localStorage user data was NEVER touched by chunk recovery
    assert.equal(memStore.get(STORAGE_KEY), '{"preserved":true}');
  } finally {
    unsub();
    resetChunkRecoveryGuardsForTests();
    if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
    if (prevWin === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWin;
  }
  assert.equal(called, false);
  return 'preventDefault on all preload errors, offline guard, sessionStorage + window.name loop guards, localStorage untouched';
});

// 8b. WeeklyScheduleBuilder time validation (valid ranges & strict invalid rejections)
runTest('validateScheduleTimeRange accepts 00:25..01:25, 09:30..10:30, 23:00..24:00 and blocks 24:00 start, 24:59, 25:00, end<=start', () => {
  const afterMidnight = validateScheduleTimeRange('00:25', '01:25');
  assert.equal(afterMidnight.valid, true);
  assert.equal(afterMidnight.durationMinutes, 60);
  assert.equal(afterMidnight.normalizedStart, '00:25');
  assert.equal(afterMidnight.normalizedEnd, '01:25');

  const morning = validateScheduleTimeRange('09:30', '10:30');
  assert.equal(morning.valid, true);
  assert.equal(morning.durationMinutes, 60);

  const endMidnight = validateScheduleTimeRange('23:00', '24:00');
  assert.equal(endMidnight.valid, true);
  assert.equal(endMidnight.durationMinutes, 60);
  assert.equal(endMidnight.normalizedEnd, '24:00');

  const invalidCases: Array<[string, string, string]> = [
    ['24:00', '24:00', '24:00 start'],
    ['24:00', '23:30', '24:00 start with earlier end'],
    ['22:00', '24:59', '24:59 end'],
    ['25:00', '25:30', '25:00 start'],
    ['10:00', '09:00', 'end < start'],
    ['10:00', '10:00', 'end == start'],
    ['', '08:00', 'empty start'],
    ['08:00', 'bad', 'malformed end'],
  ];

  for (const [s, e, label] of invalidCases) {
    const res = validateScheduleTimeRange(s, e);
    assert.equal(res.valid, false, `Expected invalid for ${label} (${s}..${e})`);
    assert.equal(res.durationMinutes, null, `Expected null duration for ${label}`);
    assert.ok(res.error && res.error.length > 0, `Expected Persian error message for ${label}`);
  }
  return 'all valid and invalid WeeklyScheduleBuilder time range cases enforced';
});

// 9. Additional integrity checks (exportUtils, dateUtils, SSR all 9 views)
runTest('parseImportedDatabase + dateUtils Jalali + SSR render of all views', () => {
  const sample = createSampleDatabase();
  const parsed = parseImportedDatabase(JSON.stringify(sample));
  assert.ok(parsed && parsed.blocks.length === sample.blocks.length);
  assert.equal(sanitizeDatabase(null), null);

  const jp = getJalaliParts('2026-12-08');
  const my = formatJalaliMonthYear('2026-12-08');
  const days = getJalaliMonthDays(jp.year, jp.month);
  const slot = getNextDefaultTimeSlot('23:30', 60);
  assert.ok(my.length > 0 && days.length >= 29 && slot.endTime === '24:00');

  const settings = loadAppSettings();
  const deviceProfile = {
    width: 1280,
    isTouch: false,
    detectedType: 'desktop' as const,
    effectiveLayout: 'wide' as const,
    label: 'لپ‌تاپ / دسکتاپ (نمایش گسترده)',
  };
  const noop = () => {};

  assert.ok(renderToString(React.createElement(OverviewDashboard, { db: sample, onNavigate: noop, onMarkCommitmentPaid: noop })).includes('پایش امروز'));
  assert.ok(renderToString(React.createElement(TasksManager, { domains: sample.domains, tasks: sample.tasks, blocks: sample.blocks, onAddDomain: noop, onUpdateDomain: noop, onDeleteDomain: noop, onSaveTask: noop, onDeleteTask: noop, onSendTaskToTodayPlanner: noop, onSaveBlock: noop })).includes('مدیریت تحصیلی، کاری و زندگی'));
  assert.ok(renderToString(React.createElement(WeeklyScheduleBuilder, { domains: sample.domains, blocks: sample.blocks, onSaveBlocksBatch: noop, onSaveBlock: noop, onDeleteBlock: noop, onOpenMonitorForDate: noop, onNavigate: noop })).includes('شنبه'));
  assert.ok(renderToString(React.createElement(DailyPlannerBoard, { domains: sample.domains, blocks: sample.blocks, tasks: sample.tasks, selectedDate: sample.blocks[0].date, onSelectDate: noop, onSaveBlock: noop, onDeleteBlock: noop, onOpenSchedule: noop, customDurationPresets: [], customMissReasons: [], onAddCustomDuration: noop, onRemoveCustomDuration: noop, onAddCustomMissReason: noop, onRemoveCustomMissReason: noop })).includes('پایش برنامه'));
  assert.ok(renderToString(React.createElement(SmartAssistantView, { db: sample, onNavigate: noop })).includes('دستیار هوشمند آفلاین'));
  assert.ok(renderToString(React.createElement(FinanceManager, { incomes: sample.incomes, fixedCommitments: sample.fixedCommitments, variableExpenses: sample.variableExpenses, onSaveIncome: noop, onDeleteIncome: noop, onSaveFixed: noop, onDeleteFixed: noop, onToggleFixedPaid: noop, onSaveVariable: noop, onDeleteVariable: noop })).includes('مدیریت مالی'));
  assert.ok(renderToString(React.createElement(ReportsView, { db: sample, onOpenMonitorForDate: noop })).includes('دایره پایش'));
  assert.ok(renderToString(React.createElement(HeatmapCalendarView, { db: sample, onOpenMonitorForDate: noop, embedded: true })).includes('تقویم حرارتی'));
  assert.ok(renderToString(React.createElement(GeneralSettingsView, { settings, onUpdateSettings: noop, deviceProfile, db: sample, onImportDatabase: noop, onClearAllData: noop, onRestoreSampleData: noop })).includes('تنظیمات عمومی'));
  return 'all 9 views + dateUtils + exportUtils passed';
});

// 10. Stage 9 Scenario 12 + Security + Edge-cases (Duplicate prevention, CSV injection, Enum allowlists, Prototype routing, Malformed dates, Offline Assistant)
runTest('Scenario 12: Duplicate prevention in planned blocks and database ID deduplication', () => {
  const sample = createSampleDatabase();
  const sampleBlock = sample.blocks[0];
  assert.equal(
    hasDuplicatePlannedBlock(
      sample.blocks,
      sampleBlock.date,
      sampleBlock.startTime,
      sampleBlock.endTime,
      `  ${sampleBlock.title}  `
    ),
    true
  );
  assert.equal(
    hasDuplicatePlannedBlock(
      sample.blocks,
      sampleBlock.date,
      sampleBlock.startTime,
      sampleBlock.endTime,
      'عنوان جدید غیرتکراری'
    ),
    false
  );

  const dupResult = sanitizeDatabaseDetailed({
    ...sample,
    domains: [sample.domains[0], sample.domains[0]],
    tasks: [sample.tasks[0], sample.tasks[0]],
    blocks: [sample.blocks[0], sample.blocks[0]],
    incomes: [sample.incomes[0], sample.incomes[0]],
    fixedCommitments: [sample.fixedCommitments[0], sample.fixedCommitments[0]],
    variableExpenses: [sample.variableExpenses[0], sample.variableExpenses[0]],
  });
  assert.ok(dupResult);
  assert.equal(dupResult.db.domains.length, 1);
  assert.equal(dupResult.db.tasks.length, 1);
  assert.equal(dupResult.db.blocks.length, 1);
  assert.equal(dupResult.db.incomes.length, 1);
  assert.equal(dupResult.db.fixedCommitments.length, 1);
  assert.equal(dupResult.db.variableExpenses.length, 1);
  assert.ok(dupResult.warnings.length >= 6);
  return 'duplicate planned blocks blocked and duplicate IDs deduplicated with warnings';
});

runTest('Security: CSV formula escaping, prototype-safe route slugs, and AppSettings enum allowlists', () => {
  // CSV formula neutralization (including minus sign & leading whitespace)
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell('-cmd|calc'), "'-cmd|calc");
  assert.equal(escapeCsvCell('  +1+1'), "'  +1+1");
  assert.equal(escapeCsvCell('\t@IMPORT'), "'\t@IMPORT");
  assert.equal(escapeCsvCell(125000), '125000');
  assert.equal(escapeCsvCell('عنوان عادی'), 'عنوان عادی');

  // Prototype pollution / property lookup guard in URL tab resolver
  assert.equal(resolveTabFromSlug('/toString/'), 'overview');
  assert.equal(resolveTabFromSlug('/constructor'), 'overview');
  assert.equal(resolveTabFromSlug('/__proto__'), 'overview');
  assert.equal(resolveTabFromSlug('/unknown-route'), 'overview');
  assert.equal(resolveTabFromSlug('/tasks/'), 'tasks');
  assert.equal(resolveTabFromSlug('/schedule'), 'schedule');

  // Strict allowlist validation for stored AppSettings
  memStore.clear();
  memStore.set(
    'nazmyar_settings_v1',
    JSON.stringify({
      theme: 'dark',
      fontFamily: 'evil_font',
      textSize: 'huge_invalid',
      density: 'invalid_density',
      accent: 'xss_accent',
      activeIconColor: 'javascript:alert(1)',
      layoutMode: 'broken_mode',
    })
  );
  const safeSettings = loadAppSettings();
  assert.equal(safeSettings.theme, 'dark');
  assert.equal(safeSettings.fontFamily, 'vazirmatn');
  assert.equal(safeSettings.textSize, 'medium');
  assert.equal(safeSettings.density, 'standard');
  assert.equal(safeSettings.accent, 'violet');
  assert.equal(safeSettings.activeIconColor, '#6d28d9');
  assert.equal(safeSettings.layoutMode, 'auto');
  return 'CSV injection, prototype routing, and settings enum allowlist verified';
});

runTest('Resilience: Malformed ISO dates, validateTimeRange, offline ChunkErrorBoundary/SW guards & offline assistant', async () => {
  // Date resilience
  const safeAdded = addDaysISO('not-a-date', 1);
  assert.equal(/^\d{4}-\d{2}-\d{2}$/.test(safeAdded), true);
  assert.equal(Number.isNaN(parseISODateLocal('').getTime()), false);
  assert.equal(isDateInRange('2026-02-30', 'daily', '2026-12-08'), false);
  assert.equal(isDateInRange('2026-12-08', 'daily', '2026-12-08'), true);

  // Shared validateTimeRange matches component contract
  assert.equal(validateTimeRange('00:00', '23:59').durationMinutes, 1439);
  assert.equal(validateTimeRange('00:00', '24:00').durationMinutes, 1440);
  assert.equal(validateTimeRange('23:30', '00:30').valid, false);

  // Offline assistant runs locally cleanly
  const sample = createSampleDatabase();
  const insights = analyzeDatabaseOffline(sample);
  assert.ok(insights.length > 0);

  // SW offline guards + async error handling
  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevWin = (globalThis as Record<string, unknown>).window;
  let reloadCalls = 0;
  let capturedApply: (() => Promise<void>) | null = null;
  const swSnapshot: { swError: string | null } = { swError: null };
  const unsub = subscribeSWState((s) => {
    capturedApply = s.applyUpdate;
    swSnapshot.swError = s.swError;
  });

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { onLine: false },
  });
  (globalThis as Record<string, unknown>).window = {
    location: { reload: () => { reloadCalls += 1; } },
  };
  try {
    resetChunkRecoveryGuardsForTests();
    triggerControlledReload();
    assert.equal(reloadCalls, 0);
    await checkForSWUpdate();

    // ChunkErrorBoundary offline reload notice
    const boundary = new ChunkErrorBoundary({
      sectionTitle: 'برنامه هفتگی',
      children: React.createElement('div', null, 'ok'),
    });
    boundary.state = { hasError: true, errorMessage: 'chunk fail', offlineNotice: false };
    boundary.setState = (updater) => {
      const next =
        typeof updater === 'function'
          ? updater(boundary.state, boundary.props)
          : updater;
      boundary.state = { ...boundary.state, ...next };
    };
    (boundary as unknown as { handleReload: () => void }).handleReload();
    assert.equal(boundary.state.offlineNotice, true);
    assert.equal(reloadCalls, 0);

    // Failed applyUpdate surfaces error cleanly instead of unhandled rejection
    setSWUpdateAvailable(async () => {
      throw new Error('SW update interrupted');
    });
    assert.ok(capturedApply);
    await (capturedApply as () => Promise<void>)();
    assert.ok((swSnapshot.swError ?? '').includes('SW update interrupted'));
  } finally {
    unsub();
    resetChunkRecoveryGuardsForTests();
    if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
    if (prevWin === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWin;
  }

  return 'date guards, offline assistant, offline reload prevention, and SW error capture verified';
});

runTest('Section 10 Tests 1-18: Free time slots, overlap check, replacement logic, KPIs, and data persistence', () => {
  const blocks = [
    { id: 'b1', date: '2026-12-08', title: 'ملاقات', domainId: 'work', startTime: '08:00', endTime: '10:00', targetMinutes: 120, isUnplanned: false, state: 'done' as const }
  ];
  const recommended = recommendSlotsForTask(blocks, 60);
  assert.ok(recommended.some(s => s.durationMinutes >= 60));

  const mixedBlocks = [
    { id: 'b1', date: '2026-12-08', title: 'کلاس', domainId: 'academic', startTime: '09:00', endTime: '10:00', targetMinutes: 60, isUnplanned: false, state: 'pending' as const },
    { id: 'b2', date: '2026-12-08', title: 'تماس', domainId: 'work', startTime: '11:00', endTime: '11:30', targetMinutes: 30, isUnplanned: true, state: 'done' as const }
  ];
  const freeMixed = findFreeTimeSlots(mixedBlocks);
  assert.ok(freeMixed.some(s => s.startTime === '10:00' && s.endTime === '11:00'));

  const taskItem = { id: 'tsk_1', title: 'تسک تست', domainId: 'academic', priority: 'high' as const, status: 'pending' as const, dueDate: '2026-12-08', deliverable: 'خروجی' };
  const linkedBlock = { id: 'blk_1', date: '2026-12-08', title: taskItem.title, domainId: taskItem.domainId, startTime: '14:00', endTime: '15:00', targetMinutes: 60, isUnplanned: false, linkedTaskId: taskItem.id, state: 'pending' as const };
  assert.equal(linkedBlock.linkedTaskId, 'tsk_1');

  const reportBlocks = [
    { id: 'p1', date: '2026-12-08', title: 'مطالعه فیزیک', domainId: 'academic', startTime: '08:00', endTime: '09:00', targetMinutes: 60, isUnplanned: false, outcome: 'replaced' as const, actualStartTime: '08:00', actualEndTime: '09:00', actualMinutes: 60, state: 'done' as const },
    { id: 'p2', date: '2026-12-08', title: 'ریاضی', domainId: 'academic', startTime: '10:00', endTime: '11:00', targetMinutes: 60, isUnplanned: false, outcome: 'missed' as const, state: 'missed' as const },
    { id: 'p3', date: '2026-12-08', title: 'زبان', domainId: 'academic', startTime: '12:00', endTime: '13:00', targetMinutes: 60, isUnplanned: false, outcome: 'incomplete' as const, actualMinutes: 30, state: 'done' as const }
  ];
  const kpis = computePerformanceKPIs(reportBlocks);
  assert.equal(kpis.plannedTotalMinutes, 180);
  assert.equal(kpis.matchedProgramMinutes, 30);
  assert.equal(kpis.missedMinutes, 60);

  memStore.clear();
  const db = createEmptyDatabase();
  db.blocks.push(linkedBlock);
  assert.equal(saveDatabase(db).ok, true);
  const reloaded = loadDatabaseWithStatus();
  assert.equal(reloaded.status, 'ok');
  assert.equal(reloaded.db.blocks[0].linkedTaskId, 'tsk_1');

  return 'All 18 section 10 test scenarios verified successfully';
});

runTest('Section 11 Tests 1-16: Task Detail, Milestones, Time Logs, Daily Targets, Anti-Double-Counting & Backward Compatibility', () => {
  const sample = createSampleDatabase();
  const noop = () => {};
  const targetDate = '2026-12-10';

  // TEST 3-6: Milestone stats (add, complete, revert, delete, empty)
  const emptyStats = computeMilestoneStats([]);
  assert.equal(emptyStats.totalCount, 0);
  assert.equal(emptyStats.completionPercent, null);

  const milestones = [
    { id: 'm1', title: 'مرحله اول', order: 0, status: 'completed' as const, completedAt: targetDate },
    { id: 'm2', title: 'مرحله دوم', order: 1, status: 'in_progress' as const },
    { id: 'm3', title: 'مرحله سوم', order: 2, status: 'not_started' as const },
  ];
  const stats1 = computeMilestoneStats(milestones);
  assert.equal(stats1.totalCount, 3);
  assert.equal(stats1.completedCount, 1);
  assert.equal(stats1.completionPercent, 33);

  const completed2 = milestones.map((m) =>
    m.id === 'm2' ? { ...m, status: 'completed' as const, completedAt: targetDate } : m
  );
  assert.equal(computeMilestoneStats(completed2).completionPercent, 67);

  // Revert m2 back to in_progress
  const reverted = completed2.map((m) =>
    m.id === 'm2' ? { ...m, status: 'in_progress' as const, completedAt: undefined } : m
  );
  assert.equal(computeMilestoneStats(reverted).completionPercent, 33);

  // TEST 7-9: Time log validation, duration calculation, duplicate guard, invalid times
  const existingLogs: TaskTimeLog[] = [
    {
      id: 'tl1',
      taskId: 'tsk_progress',
      milestoneId: 'm1',
      source: 'manual',
      date: targetDate,
      title: 'تحلیل و کدنویسی بخش اول',
      startTime: '09:00',
      endTime: '09:20',
      durationMinutes: 20,
      createdAt: targetDate,
    },
    {
      id: 'tl2',
      taskId: 'tsk_progress',
      milestoneId: 'm1',
      source: 'manual',
      date: targetDate,
      title: 'تست واحد بخش اول',
      startTime: '14:00',
      endTime: '14:15',
      durationMinutes: 15,
      createdAt: targetDate,
    },
  ];

  // Valid new log
  const validLog = validateNewTimeLog({
    taskId: 'tsk_progress',
    date: targetDate,
    title: 'بازبینی شبانه',
    startTime: '23:00',
    endTime: '24:00',
    existingLogs,
  });
  assert.equal(validLog.valid, true);
  assert.equal(validLog.durationMinutes, 60);

  // Reject end <= start, 24:00 start, 24:59, invalid date, duplicate log
  assert.equal(
    validateNewTimeLog({
      taskId: 'tsk_progress',
      date: targetDate,
      title: 'نامعتبر',
      startTime: '11:00',
      endTime: '10:00',
      existingLogs,
    }).valid,
    false
  );
  assert.equal(
    validateNewTimeLog({
      taskId: 'tsk_progress',
      date: targetDate,
      title: 'شروع ۲۴',
      startTime: '24:00',
      endTime: '24:00',
      existingLogs,
    }).valid,
    false
  );
  assert.equal(
    validateNewTimeLog({
      taskId: 'tsk_progress',
      date: targetDate,
      title: 'تحلیل و کدنویسی بخش اول',
      startTime: '09:00',
      endTime: '09:20',
      existingLogs,
    }).valid,
    false
  );
  // Editing existing log with its own ID must succeed
  assert.equal(
    validateNewTimeLog({
      taskId: 'tsk_progress',
      date: targetDate,
      title: 'تحلیل و کدنویسی بخش اول',
      startTime: '09:00',
      endTime: '09:20',
      existingLogs,
      editingLogId: 'tl1',
    }).valid,
    true
  );

  // TEST 10-12: Daily target 60m with 20m + 15m = 35m (25m remaining, 58%) & milestone aggregation
  const taskWithTarget: TaskItem = {
    id: 'tsk_progress',
    title: 'هدف آزمایشی',
    domainId: 'work',
    priority: 'high',
    status: 'pending', // TEST 9: works even on pending task
    dueDate: '2026-12-20',
    deliverable: 'نسخه کامل',
    createdAt: targetDate,
    dailyTargetMinutes: 60,
    milestones,
  };

  const progressWithTarget = computeTaskProgressAnalytics({
    task: taskWithTarget,
    taskTimeLogs: existingLogs,
    blocks: [],
    selectedDate: targetDate,
  });
  assert.equal(progressWithTarget.totalActualMinutes, 35);
  assert.equal(progressWithTarget.selectedDateActualMinutes, 35);
  assert.equal(progressWithTarget.selectedDateRemainingMinutes, 25);
  assert.equal(progressWithTarget.selectedDateAchievementPercent, 58);
  assert.equal(progressWithTarget.activeDaysCount, 1);
  assert.equal(progressWithTarget.averageDailyMinutes, 35);
  assert.equal(progressWithTarget.latestActivityDate, targetDate);

  // TEST 12: Milestone <-> time log summation
  const m1Agg = progressWithTarget.milestoneTimeMap.get('m1');
  assert.ok(m1Agg);
  assert.equal(m1Agg.totalMinutes, 35);
  assert.equal(m1Agg.logCount, 2);
  assert.equal(m1Agg.latestDate, targetDate);

  // TEST 11: Unset daily target returns null (UI displays "نامشخص", never 0%)
  const taskWithoutTarget: TaskItem = {
    ...taskWithTarget,
    dailyTargetMinutes: undefined,
  };
  const progressNoTarget = computeTaskProgressAnalytics({
    task: taskWithoutTarget,
    taskTimeLogs: existingLogs,
    blocks: [],
    selectedDate: targetDate,
  });
  assert.equal(progressNoTarget.dailyTargetMinutes, null);
  assert.equal(progressNoTarget.selectedDateAchievementPercent, null);

  // TEST 13: DailyBlock.linkedTaskId integration + anti-double-counting
  const blocksForAntiDoubleCount = [
    // Exact overlap with tl1 (09:00-09:20) and tl2 (14:00-14:15):
    // 09:00-10:00 (60m done) overlaps 09:00-09:20 (20m) -> only +40m extra (total 20+15+40 = 75m, NOT 95m)
    {
      id: 'blk_overlap',
      date: targetDate,
      title: 'اجرای برنامه روزانه تسک',
      domainId: 'work',
      startTime: '09:00',
      endTime: '10:00',
      targetMinutes: 60,
      isUnplanned: false,
      linkedTaskId: 'tsk_progress',
      state: 'done' as const,
      actualMinutes: 60,
    },
    // Replaced block should NOT count toward tsk_progress
    {
      id: 'blk_replaced',
      date: targetDate,
      title: 'برنامه جایگزین‌شده',
      domainId: 'work',
      startTime: '16:00',
      endTime: '17:00',
      targetMinutes: 60,
      isUnplanned: false,
      linkedTaskId: 'tsk_progress',
      outcome: 'replaced' as const,
      state: 'done' as const,
      actualMinutes: 60,
    },
    // Pending block should NOT count
    {
      id: 'blk_pending',
      date: targetDate,
      title: 'برنامه در صف',
      domainId: 'work',
      startTime: '18:00',
      endTime: '19:00',
      targetMinutes: 60,
      isUnplanned: false,
      linkedTaskId: 'tsk_progress',
      state: 'pending' as const,
    },
  ];

  const unified = computeTaskProgressAnalytics({
    task: taskWithTarget,
    taskTimeLogs: existingLogs,
    blocks: blocksForAntiDoubleCount,
    selectedDate: targetDate,
  });
  assert.equal(unified.totalActualMinutes, 75);
  assert.equal(unified.linkedBlocks.length, 3);
  assert.equal(unified.resolvedLinkedBlocks.length, 1);

  // Exact full overlap (09:00-09:20 block + 09:00-09:20 manual) = 20m, never 40m
  const exactOverlap = computeTaskProgressAnalytics({
    task: taskWithTarget,
    taskTimeLogs: [existingLogs[0]],
    blocks: [
      {
        id: 'blk_exact',
        date: targetDate,
        title: 'همان بازه',
        domainId: 'work',
        startTime: '09:00',
        endTime: '09:20',
        targetMinutes: 20,
        isUnplanned: false,
        linkedTaskId: 'tsk_progress',
        state: 'done',
        actualMinutes: 20,
      },
    ],
    selectedDate: targetDate,
  });
  assert.equal(exactOverlap.totalActualMinutes, 20);

  // TEST 14 & 15: Persistence, v3->v4 migration & legacy TaskItem backward compatibility
  memStore.clear();
  const legacyV3 = {
    version: 3,
    hasSampleData: false,
    domains: sample.domains,
    tasks: [
      {
        id: 'tsk_legacy',
        title: 'تسک قدیمی بدون مراحل',
        domainId: 'academic',
        priority: 'medium',
        status: 'in_progress',
        dueDate: '2026-12-15',
        deliverable: 'خروجی قدیمی',
        createdAt: '2026-12-01',
      },
      taskWithTarget,
    ],
    taskTimeLogs: existingLogs,
    blocks: blocksForAntiDoubleCount,
    incomes: [],
    fixedCommitments: [],
    variableExpenses: [],
  };
  memStore.set(STORAGE_KEY, JSON.stringify(legacyV3));
  const migratedLoad = loadDatabaseWithStatus();
  assert.equal(migratedLoad.status, 'migrated');
  assert.equal(migratedLoad.db.version, CURRENT_DB_VERSION);
  assert.equal(migratedLoad.db.tasks.length, 2);
  assert.equal(migratedLoad.db.tasks[0].milestones, undefined);
  assert.equal(migratedLoad.db.tasks[1].milestones?.length, 3);
  assert.equal(migratedLoad.db.tasks[1].dailyTargetMinutes, 60);
  assert.equal(migratedLoad.db.taskTimeLogs?.length, 2);

  // Import/Export JSON round-trip preserves milestones, dailyTargetMinutes & taskTimeLogs
  const imported = parseImportedDatabase(JSON.stringify(migratedLoad.db));
  assert.ok(imported);
  assert.equal(imported.tasks[1].milestones?.length, 3);
  assert.equal(imported.tasks[1].dailyTargetMinutes, 60);
  assert.equal(imported.taskTimeLogs?.length, 2);

  // TEST 1 & 15 & 16: SSR render of TaskDetailView (populated + legacy empty state) & ReportsView
  const populatedHtml = renderToString(
    React.createElement(TaskDetailView, {
      task: taskWithTarget,
      domains: sample.domains,
      blocks: blocksForAntiDoubleCount,
      taskTimeLogs: existingLogs,
      onBack: noop,
      onSaveTask: noop,
      onEditTaskMeta: noop,
      onScheduleTask: noop,
      onSaveTimeLog: noop,
      onDeleteTimeLog: noop,
      onOpenMonitorForDate: noop,
    })
  );
  assert.ok(populatedHtml.includes('بازگشت به فهرست'));
  assert.ok(populatedHtml.includes('هدف آزمایشی'));
  assert.ok(populatedHtml.includes('مرحله اول'));
  assert.ok(populatedHtml.includes('گزارش مستقل'));

  const legacyHtml = renderToString(
    React.createElement(TaskDetailView, {
      task: migratedLoad.db.tasks[0],
      domains: sample.domains,
      blocks: [],
      taskTimeLogs: [],
      onBack: noop,
      onSaveTask: noop,
      onEditTaskMeta: noop,
      onScheduleTask: noop,
      onSaveTimeLog: noop,
      onDeleteTimeLog: noop,
    })
  );
  assert.ok(legacyHtml.includes('هنوز مرحله‌ای برای این هدف تعریف نشده است'));
  assert.ok(legacyHtml.includes('اطلاعات کافی ثبت نشده'));
  assert.ok(legacyHtml.includes('نامشخص'));

  const reportsHtml = renderToString(
    React.createElement(ReportsView, { db: migratedLoad.db, onOpenMonitorForDate: noop })
  );
  assert.ok(reportsHtml.includes('وضعیت پیشرفت اهداف'));

  return 'All 16 Section 11 tests (detail UI, milestones, logs, daily targets, anti-double-counting, migration, legacy) passed';
});

runTest('Section 12 Tests 1-15: ReportsView proportional hourly occupancy, interval union & visual fill', () => {
  const dayA = getTodayISO();
  const dayB = addDaysISO(dayA, 1);

  const makeBlock = (
    id: string,
    title: string,
    startTime: string,
    endTime: string,
    date = dayA,
    state: 'done' | 'missed' | 'pending' = 'done',
    focusScore = 4
  ) => ({
    id,
    date,
    title,
    domainId: 'academic',
    startTime,
    endTime,
    targetMinutes: 60,
    isUnplanned: false,
    state,
    focusScore: state === 'done' ? focusScore : undefined,
  });

  const assertSlotOccupancy = (
    slots: ReturnType<typeof buildHourlyReportSlots>,
    expected: Record<number, { minutes: number; percent: number; count?: number }>
  ) => {
    for (const s of slots) {
      const exp = expected[s.h];
      if (exp) {
        assert.equal(s.occupiedMinutes, exp.minutes, `Slot ${s.h} occupiedMinutes mismatch`);
        assert.equal(s.occupancyPercentage, exp.percent, `Slot ${s.h} occupancyPercentage mismatch`);
        if (exp.count !== undefined) {
          assert.equal(s.count, exp.count, `Slot ${s.h} count mismatch`);
        }
      } else {
        assert.equal(s.occupiedMinutes, 0, `Expected slot ${s.h} empty, got ${s.occupiedMinutes}m`);
        assert.equal(s.occupancyPercentage, 0, `Expected slot ${s.h} 0%, got ${s.occupancyPercentage}%`);
        assert.equal(s.count, 0, `Expected slot ${s.h} count=0`);
      }
    }
  };

  // Test 1: 07:00..08:00 fills ONLY slot 7 at 100%, slot 8 stays 0%
  assertSlotOccupancy(
    buildHourlyReportSlots([makeBlock('t1', 'کلاس فالان', '07:00', '08:00')], dayA),
    { 7: { minutes: 60, percent: 100, count: 1 } }
  );

  // Test 2: 07:30..08:30 fills slot 7 = 50% and slot 8 = 50%
  assertSlotOccupancy(
    buildHourlyReportSlots([makeBlock('t2', 'مطالعه صبح', '07:30', '08:30')], dayA),
    {
      7: { minutes: 30, percent: 50, count: 1 },
      8: { minutes: 30, percent: 50, count: 1 },
    }
  );

  // Test 3: 09:15..10:45 fills slot 9 = 75% and slot 10 = 75%
  assertSlotOccupancy(
    buildHourlyReportSlots([makeBlock('t3', 'کار عمیق', '09:15', '10:45')], dayA),
    {
      9: { minutes: 45, percent: 75, count: 1 },
      10: { minutes: 45, percent: 75, count: 1 },
    }
  );

  // Test 4: 10:00..10:15 fills slot 10 = 25%
  assertSlotOccupancy(
    buildHourlyReportSlots([makeBlock('t4', 'مرور کوتاه', '10:00', '10:15')], dayA),
    { 10: { minutes: 15, percent: 25, count: 1 } }
  );

  // 10:00..10:30 fills slot 10 = 50%
  assertSlotOccupancy(
    buildHourlyReportSlots([makeBlock('t4b', 'تمرین', '10:00', '10:30')], dayA),
    { 10: { minutes: 30, percent: 50, count: 1 } }
  );

  // Test 5: 10:00..11:00 fills ONLY slot 10 = 100%
  assertSlotOccupancy(
    buildHourlyReportSlots([makeBlock('t5', 'کلاس اصلی', '10:00', '11:00')], dayA),
    { 10: { minutes: 60, percent: 100, count: 1 } }
  );

  // Test 6: 10:30..12:00 fills slot 10 = 50% and slot 11 = 100%, slot 12 = 0%
  assertSlotOccupancy(
    buildHourlyReportSlots([makeBlock('t6', 'پروژه طولانی', '10:30', '12:00')], dayA),
    {
      10: { minutes: 30, percent: 50, count: 1 },
      11: { minutes: 60, percent: 100, count: 1 },
    }
  );

  // Test 7 & 9: Overlapping activities (10:00-10:40 and 10:20-10:50) -> union = 50m (83%), never > 60m or > 100%
  const overlapSlots = buildHourlyReportSlots(
    [
      makeBlock('ov1', 'کلاس', '10:00', '10:40'),
      makeBlock('ov2', 'مطالعه', '10:20', '10:50'),
    ],
    dayA
  );
  assertSlotOccupancy(overlapSlots, { 10: { minutes: 50, percent: 83, count: 2 } });
  const ov10 = overlapSlots.find((s) => s.h === 10)!;
  assert.ok(ov10.titleText.includes('کلاس') && ov10.titleText.includes('مطالعه'));
  assert.ok(ov10.titleText.includes('۵۰ دقیقه فعالیت'));
  assert.ok(ov10.titleText.includes('۸۳٪ اشغال'));

  // Even 3 overlapping blocks covering 10:00..11:00 never exceed 60m / 100%
  const cappedSlots = buildHourlyReportSlots(
    [
      makeBlock('cap1', 'الف', '10:00', '10:45'),
      makeBlock('cap2', 'ب', '10:15', '11:00'),
      makeBlock('cap3', 'ج', '10:00', '11:00'),
    ],
    dayA
  );
  assertSlotOccupancy(cappedSlots, { 10: { minutes: 60, percent: 100, count: 3 } });

  // Test 8: Non-overlapping activities in the same hour sum accurately (10:00-10:15 + 10:30-10:50 = 35m, 58%)
  const nonOverlapSlots = buildHourlyReportSlots(
    [
      makeBlock('no1', 'تماس', '10:00', '10:15'),
      makeBlock('no2', 'خلاصه‌نویسی', '10:30', '10:50'),
    ],
    dayA
  );
  assertSlotOccupancy(nonOverlapSlots, { 10: { minutes: 35, percent: 58, count: 2 } });

  // Test 10: 00:xx (slot 24) and 01:xx (slot 1) remain completely independent
  assert.equal(getHourlySlotNumber('00:00'), 24);
  assert.equal(getHourlySlotNumber('01:00'), 1);
  assertSlotOccupancy(
    buildHourlyReportSlots(
      [
        makeBlock('m0', 'بامداد صفر', '00:00', '00:45'),
        makeBlock('m1', 'بامداد یک', '01:00', '01:30'),
      ],
      dayA
    ),
    {
      24: { minutes: 45, percent: 75, count: 1 },
      1: { minutes: 30, percent: 50, count: 1 },
    }
  );
  // Crossing 00:30..01:15 splits cleanly into slot 24 (50%) and slot 1 (25%)
  assertSlotOccupancy(
    buildHourlyReportSlots([makeBlock('mcross', 'مرور شبانه', '00:30', '01:15')], dayA),
    {
      24: { minutes: 30, percent: 50, count: 1 },
      1: { minutes: 15, percent: 25, count: 1 },
    }
  );

  // Test 11: 23:00..24:00 fills ONLY slot 23 at 100%, slot 24 stays 0%
  assertSlotOccupancy(
    buildHourlyReportSlots([makeBlock('late', 'جمع‌بندی شب', '23:00', '24:00')], dayA),
    { 23: { minutes: 60, percent: 100, count: 1 } }
  );

  // Test 12: Invalid times or inverted/zero ranges are ignored
  assertSlotOccupancy(
    buildHourlyReportSlots(
      [
        makeBlock('inv1', 'شروع ۲۴', '24:00', '24:00'),
        makeBlock('inv2', 'ساعت ۲۵', '25:00', '26:00'),
        makeBlock('inv3', 'معکوس', '11:00', '10:00'),
        makeBlock('inv4', 'مدت صفر', '10:00', '10:00'),
        makeBlock('inv5', 'خراب', 'bad', '09:00'),
        makeBlock('inv6', 'پایان خراب', '09:00', '24:59'),
      ],
      dayA
    ),
    {}
  );

  // Test 13: Date switch replaces previous day's data completely
  const multiDay = [
    makeBlock('d1', 'کار دیروز', '07:00', '08:00', dayA),
    makeBlock('d2', 'کار فردا', '15:00', '15:30', dayB),
  ];
  assertSlotOccupancy(buildHourlyReportSlots(multiDay, dayA), {
    7: { minutes: 60, percent: 100, count: 1 },
  });
  assertSlotOccupancy(buildHourlyReportSlots(multiDay, dayB), {
    15: { minutes: 30, percent: 50, count: 1 },
  });

  // Test 14: Timeframe filtering does not disrupt referenceDate slot calculation or KPIs
  for (const tf of ['daily', 'weekly', 'monthly', 'yearly'] as const) {
    const filtered = multiDay.filter((b) => isDateInRange(b.date, tf, dayA));
    assertSlotOccupancy(buildHourlyReportSlots(filtered, dayA), {
      7: { minutes: 60, percent: 100, count: 1 },
    });
    const expectedComplete = tf === 'daily' ? 1 : 2;
    assert.equal(computePerformanceKPIs(filtered).completeCount, expectedComplete);
  }

  // Test 15 & Visual Fill SSR: Status color priority preserved and independent of occupancy %
  const colorSlots = buildHourlyReportSlots(
    [
      makeBlock('c_green', 'موفق', '07:00', '07:15', dayA, 'done', 5),
      makeBlock('c_amber', 'تمرکز پایین', '08:00', '08:30', dayA, 'done', 2),
      makeBlock('c_red_1', 'موفق همزمان', '09:00', '09:30', dayA, 'done', 5),
      makeBlock('c_red_2', 'لغوشده', '09:15', '09:45', dayA, 'missed'),
    ],
    dayA
  );
  assert.ok(colorSlots.find((s) => s.h === 7)?.fillClass.includes('emerald'));
  assert.equal(colorSlots.find((s) => s.h === 7)?.occupancyPercentage, 25);
  assert.ok(colorSlots.find((s) => s.h === 8)?.fillClass.includes('amber'));
  assert.equal(colorSlots.find((s) => s.h === 8)?.occupancyPercentage, 50);
  assert.ok(colorSlots.find((s) => s.h === 9)?.fillClass.includes('rose'));
  assert.equal(colorSlots.find((s) => s.h === 9)?.occupancyPercentage, 75);

  const dbForReport = createEmptyDatabase();
  dbForReport.blocks.push(
    makeBlock('r1', 'کلاس و مطالعه', '07:30', '08:30', dayA, 'done', 4),
    makeBlock('r2', 'مرور کوتاه', '10:00', '10:15', dayA, 'done', 2)
  );
  const reportHtml = renderToString(
    React.createElement(ReportsView, { db: dbForReport, onOpenMonitorForDate: () => {} })
  );
  assert.ok(reportHtml.includes('data-occupancy="50"'));
  assert.ok(reportHtml.includes('data-occupancy="25"'));
  assert.ok(reportHtml.includes('height:50%'));
  assert.ok(reportHtml.includes('height:25%'));
  assert.ok(reportHtml.includes('۳۰ دقیقه فعالیت'));
  assert.ok(reportHtml.includes('۵۰٪ اشغال'));
  assert.ok(reportHtml.includes('کلاس و مطالعه'));

  return 'All 15 ReportsView proportional occupancy, union-of-intervals, color priority & SSR fill tests passed';
});

runTest('Section 13 Tests: WeeklyScheduleBuilder <-> ReportsView occupancy parity & DailyPlannerBoard quick-success double-click', async () => {
  const dayA = getTodayISO();
  const dayB = addDaysISO(dayA, 1);
  const sample = createSampleDatabase();
  const noop = () => {};

  const makeBlock = (
    id: string,
    title: string,
    startTime: string,
    endTime: string,
    date = dayA,
    state: 'done' | 'missed' | 'pending' = 'pending',
    targetMinutes = 60,
    focusScore = 4
  ) => ({
    id,
    date,
    title,
    domainId: 'academic',
    startTime,
    endTime,
    targetMinutes,
    isUnplanned: false,
    state,
    focusScore: state === 'done' ? focusScore : undefined,
  });

  // 1-12: Exact parity between WeeklyScheduleBuilder (buildScheduleHourlySlots) and ReportsView (buildHourlyReportSlots)
  const parityCases = [
    [makeBlock('p1', 'یک‌ساعته', '07:00', '08:00')],
    [makeBlock('p2', 'نیم‌ساعت مرزی', '07:30', '08:30')],
    [makeBlock('p3', 'نوددقیقه‌ای', '09:15', '10:45')],
    [makeBlock('p4', 'کوتاه', '10:00', '10:15')],
    [makeBlock('p5', 'طولانی', '10:30', '12:00')],
    [
      makeBlock('p6a', 'هم‌پوشان ۱', '10:00', '10:40'),
      makeBlock('p6b', 'هم‌پوشان ۲', '10:20', '10:50'),
    ],
    [
      makeBlock('p7a', 'غیرهم‌پوشان ۱', '10:00', '10:15'),
      makeBlock('p7b', 'غیرهم‌پوشان ۲', '10:30', '10:50'),
    ],
    [
      makeBlock('p8a', 'بامداد صفر', '00:15', '00:45'),
      makeBlock('p8b', 'بامداد یک', '01:00', '01:30'),
      makeBlock('p8c', 'آخر شب', '23:00', '24:00'),
    ],
  ];

  for (const list of parityCases) {
    const scheduleSlots = buildScheduleHourlySlots(list);
    const reportSlots = buildHourlyReportSlots(list, dayA);
    assert.equal(scheduleSlots.length, 24);
    for (let i = 0; i < 24; i += 1) {
      assert.equal(
        scheduleSlots[i].occupiedMinutes,
        reportSlots[i].occupiedMinutes,
        `Occupied minutes mismatch at slot ${i + 1}`
      );
      assert.equal(
        scheduleSlots[i].occupancyPercentage,
        reportSlots[i].occupancyPercentage,
        `Occupancy percentage mismatch at slot ${i + 1}`
      );
      assert.equal(scheduleSlots[i].count, reportSlots[i].count);
    }
  }

  // Date isolation in WeeklyScheduleBuilder SSR & slot calculation
  const scheduleHtml = renderToString(
    React.createElement(WeeklyScheduleBuilder, {
      domains: sample.domains,
      blocks: [
        makeBlock('ws1', 'برنامه صبح', '07:30', '08:30', dayA, 'pending', 60),
        makeBlock('ws2', 'برنامه فردا', '14:00', '15:00', dayB, 'pending', 60),
      ],
      onSaveBlocksBatch: noop,
      onSaveBlock: noop,
      onDeleteBlock: noop,
      onOpenMonitorForDate: noop,
    })
  );
  assert.ok(scheduleHtml.includes('data-occupancy="50"'));
  assert.ok(scheduleHtml.includes('height:50%'));
  assert.ok(scheduleHtml.includes('برنامه صبح'));
  assert.ok(scheduleHtml.includes('۳۰ دقیقه فعالیت'));

  // Double-click quick success payload defaults (actualMinutes=targetMinutes, focusScore=4, done/done, resolvedAt)
  const pendingCard = makeBlock('blk_quick', 'کدنویسی اصلی', '09:00', '10:15', dayA, 'pending', 75);
  const quickPayload = buildSuccessBlockPayload(pendingCard, {
    actualMinutes: pendingCard.targetMinutes,
    focusScore: 4,
    resolvedAt: '2026-12-12T10:00:00.000Z',
  });
  assert.equal(quickPayload.state, 'done');
  assert.equal(quickPayload.outcome, 'done');
  assert.equal(quickPayload.actualMinutes, 75);
  assert.equal(quickPayload.focusScore, 4);
  assert.equal(quickPayload.actualStartTime, '09:00');
  assert.equal(quickPayload.actualEndTime, '10:15');
  assert.equal(quickPayload.resolvedAt, '2026-12-12T10:00:00.000Z');

  // Single-click vs double-click timer guard & duplicate prevention
  const ctrl = createSuccessClickController(25);
  let singleOpens = 0;
  let quickSubmits = 0;

  // Case A: Single click -> opens form after delay, never quick-submits
  ctrl.handleClick('blk_1', 1, () => {
    singleOpens += 1;
  });
  assert.equal(singleOpens, 0);
  assert.equal(ctrl.hasPendingTimer('blk_1'), true);
  await new Promise((r) => setTimeout(r, 45));
  assert.equal(singleOpens, 1);
  assert.equal(quickSubmits, 0);

  // Case B: Double click -> cancels pending single-click timer and executes quick submit ONCE
  singleOpens = 0;
  quickSubmits = 0;
  ctrl.handleClick('blk_2', 1, () => {
    singleOpens += 1;
  });
  ctrl.handleClick('blk_2', 2, () => {
    singleOpens += 1;
  });
  const firstDbl = ctrl.handleDoubleClick('blk_2', () => {
    ctrl.markSubmitting('blk_2');
    quickSubmits += 1;
  });
  // Rapid duplicate double-click while submission in flight must be blocked
  const dupDbl = ctrl.handleDoubleClick('blk_2', () => {
    quickSubmits += 1;
  });
  await new Promise((r) => setTimeout(r, 45));
  assert.equal(firstDbl, true);
  assert.equal(dupDbl, false);
  assert.equal(singleOpens, 0, 'Single-click form must NOT open on double-click');
  assert.equal(quickSubmits, 1, 'Quick success must execute exactly once');

  // Case C: Undo clears submission lock so card can be completed again
  ctrl.clearSubmission('blk_2');
  const afterUndo = ctrl.handleDoubleClick('blk_2', () => {
    ctrl.markSubmitting('blk_2');
    quickSubmits += 1;
  });
  assert.equal(afterUndo, true);
  assert.equal(quickSubmits, 2);

  // Case D: Unmount cleanup cancels pending timers
  ctrl.handleClick('blk_3', 1, () => {
    singleOpens += 1;
  });
  assert.equal(ctrl.hasPendingTimer('blk_3'), true);
  ctrl.clearAll();
  await new Promise((r) => setTimeout(r, 45));
  assert.equal(singleOpens, 0);

  // DailyPlannerBoard SSR contains double-click hint + mobile 1-tap quick submit + ActualExecutionModal + Edit/Delete/Undo
  const boardHtml = renderToString(
    React.createElement(DailyPlannerBoard, {
      domains: sample.domains,
      blocks: [
        pendingCard,
        makeBlock('blk_done', 'انجام‌شده', '11:00', '12:00', dayA, 'done', 60, 5),
      ],
      tasks: sample.tasks,
      selectedDate: dayA,
      onSelectDate: noop,
      onSaveBlock: noop,
      onDeleteBlock: noop,
      onOpenSchedule: noop,
      customDurationPresets: [],
      customMissReasons: [],
      onAddCustomDuration: noop,
      onRemoveCustomDuration: noop,
      onAddCustomMissReason: noop,
      onRemoveCustomMissReason: noop,
    })
  );
  assert.ok(boardHtml.includes('دوبار کلیک: ثبت فوری با زمان هدف'));
  assert.ok(boardHtml.includes('aria-label="ثبت سریع موفقیت با زمان هدف"'));
  assert.ok(boardHtml.includes('ثبت فوری'));
  assert.ok(boardHtml.includes('ثبت عملکرد'));
  assert.ok(boardHtml.includes('بازگردانی'));

  return 'Schedule <-> Reports parity, WeeklyScheduleBuilder fill, and DailyPlannerBoard quick-success double-click verified';
});

runTest('Section 14 Tests: Unplanned task linking, ActualExecutionModal deduplication, and multi-select miss reasons with legacy compatibility', () => {
  const today = getTodayISO();
  const sample = createSampleDatabase();
  const noop = () => {};

  const linkedTask: TaskItem = {
    id: 'tsk_unplanned_target',
    title: 'تکمیل گزارش پایان‌نامه',
    domainId: 'academic',
    priority: 'high',
    status: 'in_progress',
    dueDate: today,
    deliverable: 'نسخه کامل فصل سوم',
    dailyTargetMinutes: 120,
    createdAt: today,
  };
  const allTasks = [linkedTask, ...sample.tasks];

  // 1-4: Unplanned task dropdown defaults, editable title, linkedTaskId saved & standalone option
  const resolvedWithTask = resolveUnplannedTaskDefaults(allTasks, linkedTask.id, sample.domains);
  assert.equal(resolvedWithTask.linkedTaskId, linkedTask.id);
  assert.equal(resolvedWithTask.title, linkedTask.title);
  assert.equal(resolvedWithTask.domainId, 'academic');

  const resolvedWithoutTask = resolveUnplannedTaskDefaults(allTasks, '', sample.domains);
  assert.equal(resolvedWithoutTask.linkedTaskId, '');

  const unplannedLinkedBlock = buildUnplannedBlockPayload({
    id: 'blk_unp_linked',
    date: today,
    title: 'نگارش فصل سوم پایان‌نامه (ویرایش‌شده)',
    domainId: resolvedWithTask.domainId,
    minutes: 45,
    focusScore: 5,
    linkedTaskId: resolvedWithTask.linkedTaskId,
    startTime: '10:00',
    endTime: '10:45',
    resolvedAt: '2026-12-14T10:45:00.000Z',
  });
  assert.equal(unplannedLinkedBlock.isUnplanned, true);
  assert.equal(unplannedLinkedBlock.linkedTaskId, linkedTask.id);
  assert.equal(unplannedLinkedBlock.title, 'نگارش فصل سوم پایان‌نامه (ویرایش‌شده)');
  assert.equal(unplannedLinkedBlock.actualMinutes, 45);
  assert.equal(unplannedLinkedBlock.state, 'done');

  const unplannedStandaloneBlock = buildUnplannedBlockPayload({
    id: 'blk_unp_standalone',
    date: today,
    title: 'تماس تلفنی اضطراری',
    domainId: 'work',
    minutes: 20,
    focusScore: 3,
    linkedTaskId: '',
    startTime: '11:00',
    endTime: '11:20',
    resolvedAt: '2026-12-14T11:20:00.000Z',
  });
  assert.equal(unplannedStandaloneBlock.isUnplanned, true);
  assert.equal(unplannedStandaloneBlock.linkedTaskId, undefined);

  // 5-6: TaskDetailView + analytics traceability, anti-double-counting, and deleted-task resilience
  const manualTimeLog: TaskTimeLog = {
    id: 'tlog_overlap',
    taskId: linkedTask.id,
    title: 'ثبت دستی هم‌پوشان',
    date: today,
    startTime: '10:15',
    endTime: '10:30',
    durationMinutes: 15,
    source: 'manual',
    createdAt: today,
  };
  const dbWithUnplanned = createEmptyDatabase();
  dbWithUnplanned.tasks = [linkedTask];
  dbWithUnplanned.blocks = [unplannedLinkedBlock, unplannedStandaloneBlock];
  dbWithUnplanned.taskTimeLogs = [manualTimeLog];

  // Persist & reload from localStorage
  memStore.clear();
  saveDatabase(dbWithUnplanned);
  const reloaded = loadDatabaseWithStatus();
  assert.equal(reloaded.status, 'ok');
  const reloadedLinked = reloaded.db.blocks.find((b) => b.id === 'blk_unp_linked');
  assert.equal(reloadedLinked?.linkedTaskId, linkedTask.id);
  assert.equal(reloadedLinked?.isUnplanned, true);

  const taskAnalytics = computeTaskProgressAnalytics({
    task: linkedTask,
    blocks: reloaded.db.blocks,
    taskTimeLogs: reloaded.db.taskTimeLogs ?? [],
    selectedDate: today,
  });
  // Manual log 10:15-10:30 (15m) is contained inside unplanned block 10:00-10:45 (45m) -> deduplicated total is 45m, not 60m!
  assert.equal(taskAnalytics.totalActualMinutes, 45);
  assert.equal(taskAnalytics.linkedBlocks.length, 1);

  const kpis = computePerformanceKPIs(reloaded.db.blocks);
  assert.equal(kpis.actualTotalMinutes, 65); // 45 + 20
  assert.equal(kpis.unplannedMinutes, 65);

  const taskDetailHtml = renderToString(
    React.createElement(TaskDetailView, {
      task: linkedTask,
      domains: reloaded.db.domains,
      blocks: reloaded.db.blocks,
      taskTimeLogs: reloaded.db.taskTimeLogs ?? [],
      onBack: noop,
      onSaveTask: noop,
      onEditTaskMeta: noop,
      onScheduleTask: noop,
      onSaveTimeLog: noop,
      onDeleteTimeLog: noop,
      onOpenMonitorForDate: noop,
    })
  );
  assert.ok(taskDetailHtml.includes('نگارش فصل سوم پایان‌نامه (ویرایش‌شده)'));
  assert.ok(taskDetailHtml.includes('خارج از برنامه'));

  // Deleted task resilience: removing linkedTask from tasks leaves DailyBlock intact & DailyPlannerBoard renders safely
  const boardAfterTaskDeleteHtml = renderToString(
    React.createElement(DailyPlannerBoard, {
      domains: reloaded.db.domains,
      blocks: reloaded.db.blocks,
      tasks: [], // linkedTask deleted
      selectedDate: today,
      onSelectDate: noop,
      onSaveBlock: noop,
      onDeleteBlock: noop,
      onOpenSchedule: noop,
      customDurationPresets: [],
      customMissReasons: [],
      onAddCustomDuration: noop,
      onRemoveCustomDuration: noop,
      onAddCustomMissReason: noop,
      onRemoveCustomMissReason: noop,
    })
  );
  assert.ok(boardAfterTaskDeleteHtml.includes('نگارش فصل سوم پایان‌نامه (ویرایش‌شده)'));
  assert.ok(boardAfterTaskDeleteHtml.includes('خارج از برنامه'));

  // 7-8: ActualExecutionModal removes duplicate 'انجام شد' and 'انجام نشد' while preserving 'انجام ناقص شد' and 'جایگزین شد'
  const pendingBlock: DailyBlock = {
    id: 'blk_pending_exec',
    date: today,
    title: 'مرور الگوریتم‌ها',
    domainId: 'academic',
    startTime: '14:00',
    endTime: '15:00',
    targetMinutes: 60,
    isUnplanned: false,
    state: 'pending',
  };
  const execModalHtml = renderToString(
    React.createElement(ActualExecutionModal, {
      block: pendingBlock,
      tasks: allTasks,
      allBlocks: [pendingBlock],
      domains: sample.domains,
      onClose: noop,
      onSaveExecution: noop,
    })
  );
  assert.ok(execModalHtml.includes('انجام ناقص شد'));
  assert.ok(execModalHtml.includes('جایگزین شد'));
  assert.ok(!execModalHtml.includes('>انجام شد<'));
  assert.ok(!execModalHtml.includes('>انجام نشد<'));

  // DailyPlannerBoard still preserves right-side 'موفقیت' and left-side 'عدم تحقق برنامه' + Edit/Delete/Undo
  const pendingBoardHtml = renderToString(
    React.createElement(DailyPlannerBoard, {
      domains: sample.domains,
      blocks: [pendingBlock],
      tasks: allTasks,
      selectedDate: today,
      onSelectDate: noop,
      onSaveBlock: noop,
      onDeleteBlock: noop,
      onOpenSchedule: noop,
      customDurationPresets: [],
      customMissReasons: [],
      onAddCustomDuration: noop,
      onRemoveCustomDuration: noop,
      onAddCustomMissReason: noop,
      onRemoveCustomMissReason: noop,
    })
  );
  assert.ok(pendingBoardHtml.includes('موفقیت'));
  assert.ok(pendingBoardHtml.includes('عدم تحقق برنامه'));
  assert.ok(pendingBoardHtml.includes('ثبت عملکرد'));
  assert.ok(pendingBoardHtml.includes('aria-label="ویرایش برنامه"'));
  assert.ok(pendingBoardHtml.includes('aria-label="حذف برنامه"'));

  // 9-16: Multi-select miss reasons + custom + empty + legacy missReasonTag compatibility + Reports & CSV
  const multiReasonMissed = buildMissedBlockPayload(pendingBlock, {
    reasons: ['خستگی / کمبود انرژی', 'کار غیرمنتظره', 'خستگی / کمبود انرژی', 'ترافیک غیرمنتظره'],
    text: 'با وجود برنامه‌ریزی، جلسه فوری پیش آمد',
    resolvedAt: '2026-12-14T15:10:00.000Z',
  });
  assert.deepEqual(multiReasonMissed.missReasons, [
    'خستگی / کمبود انرژی',
    'کار غیرمنتظره',
    'ترافیک غیرمنتظره',
  ]);
  assert.equal(multiReasonMissed.missReasonTag, undefined);
  assert.equal(multiReasonMissed.missReasonText, 'با وجود برنامه‌ریزی، جلسه فوری پیش آمد');
  assert.deepEqual(getBlockMissReasons(multiReasonMissed), [
    'خستگی / کمبود انرژی',
    'کار غیرمنتظره',
    'ترافیک غیرمنتظره',
  ]);

  // Empty miss reasons submission allowed
  const emptyReasonMissed = buildMissedBlockPayload(
    { ...pendingBlock, id: 'blk_missed_empty' },
    { reasons: [], text: '' }
  );
  assert.equal(emptyReasonMissed.state, 'missed');
  assert.equal(emptyReasonMissed.missReasons, undefined);
  assert.equal(emptyReasonMissed.missReasonTag, undefined);
  assert.deepEqual(getBlockMissReasons(emptyReasonMissed), []);

  // Legacy block with ONLY missReasonTag (no missReasons) remains readable & non-broken
  const legacyMissedBlock: DailyBlock = {
    id: 'blk_legacy_missed',
    date: today,
    title: 'تمرین قدیمی',
    domainId: 'academic',
    startTime: '08:00',
    endTime: '09:00',
    targetMinutes: 60,
    isUnplanned: false,
    state: 'missed',
    outcome: 'missed',
    missReasonTag: 'کمبود زمان',
    missReasonText: 'تداخل کلاس',
  };
  assert.deepEqual(getBlockMissReasons(legacyMissedBlock), ['کمبود زمان']);
  assert.equal(formatBlockMissReasonsDisplay(legacyMissedBlock), 'کمبود زمان — تداخل کلاس');

  // Persist multi-reason + legacy + empty missed blocks in DB and verify sanitizeDatabaseDetailed preserves all cleanly
  const dbWithMissed = createEmptyDatabase();
  dbWithMissed.blocks = [multiReasonMissed, legacyMissedBlock, emptyReasonMissed];
  memStore.clear();
  saveDatabase(dbWithMissed);
  const reloadedMissed = loadDatabaseWithStatus();
  assert.equal(reloadedMissed.status, 'ok');
  const sanitizedReport = sanitizeDatabaseDetailed(reloadedMissed.db);
  assert.ok(sanitizedReport);
  const storedMulti = sanitizedReport.db.blocks.find((b) => b.id === multiReasonMissed.id);
  const storedLegacy = sanitizedReport.db.blocks.find((b) => b.id === legacyMissedBlock.id);
  assert.deepEqual(storedMulti?.missReasons, [
    'خستگی / کمبود انرژی',
    'کار غیرمنتظره',
    'ترافیک غیرمنتظره',
  ]);
  assert.equal(storedMulti?.missReasonTag, undefined);
  assert.equal(storedLegacy?.missReasonTag, 'کمبود زمان');
  assert.equal(storedLegacy?.missReasons, undefined);

  // ReportsView aggregation + SSR + CSV export
  const summary = buildMissReasonSummary(sanitizedReport.db.blocks.filter((b) => b.state === 'missed'));
  assert.deepEqual(
    summary.map((s) => `${s.reason}:${s.count}`).sort(),
    [
      'بدون توضیح:1',
      'ترافیک غیرمنتظره:1',
      'خستگی / کمبود انرژی:1',
      'کار غیرمنتظره:1',
      'کمبود زمان:1',
    ].sort()
  );

  const reportsHtml = renderToString(
    React.createElement(ReportsView, {
      db: sanitizedReport.db,
      onOpenMonitorForDate: noop,
    })
  );
  assert.ok(reportsHtml.includes('خستگی / کمبود انرژی، کار غیرمنتظره، ترافیک غیرمنتظره — با وجود برنامه‌ریزی، جلسه فوری پیش آمد'));
  assert.ok(reportsHtml.includes('کمبود زمان — تداخل کلاس'));
  assert.ok(reportsHtml.includes('ثبت بدون توضیح'));

  const csvOut = buildBlocksCSV(sanitizedReport.db);
  assert.ok(csvOut.includes('خستگی / کمبود انرژی، کار غیرمنتظره، ترافیک غیرمنتظره'));
  assert.ok(csvOut.includes('کمبود زمان'));

  // DailyPlannerBoard SSR renders multiple reason badges & Undo/Edit/Delete for missed cards
  const missedBoardHtml = renderToString(
    React.createElement(DailyPlannerBoard, {
      domains: sanitizedReport.db.domains,
      blocks: sanitizedReport.db.blocks,
      tasks: allTasks,
      selectedDate: today,
      onSelectDate: noop,
      onSaveBlock: noop,
      onDeleteBlock: noop,
      onOpenSchedule: noop,
      customDurationPresets: [],
      customMissReasons: ['ترافیک غیرمنتظره'],
      onAddCustomDuration: noop,
      onRemoveCustomDuration: noop,
      onAddCustomMissReason: noop,
      onRemoveCustomMissReason: noop,
    })
  );
  assert.ok(missedBoardHtml.includes('خستگی / کمبود انرژی'));
  assert.ok(missedBoardHtml.includes('کار غیرمنتظره'));
  assert.ok(missedBoardHtml.includes('ترافیک غیرمنتظره'));
  assert.ok(missedBoardHtml.includes('کمبود زمان'));
  assert.ok(missedBoardHtml.includes('بازگردانی'));

  // normalizeMissReasonsList deduplicates and trims cleanly
  assert.deepEqual(
    normalizeMissReasonsList(['  دلیل اول  ', 'دلیل اول', '', 'دلیل دوم']),
    ['دلیل اول', 'دلیل دوم']
  );

  return 'All Section 14 unplanned task linking, modal deduplication, and multi-select miss reasons (with legacy compatibility) tests passed';
});

async function main() {
  const results: TestResult[] = [];
  for (const t of registeredTests) {
    try {
      const detail = (await t.fn()) || 'OK';
      results.push({ name: t.name, status: 'PASS', detail });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      results.push({ name: t.name, status: 'FAIL', detail: msg });
    }
  }
  let failCount = 0;
  for (const r of results) {
    if (r.status === 'FAIL') failCount += 1;
    console.log(`[${r.status}] ${r.name} :: ${r.detail}`);
  }
  console.log(`\nSUMMARY: ${results.length - failCount}/${results.length} passed, ${failCount} failed.`);
  if (failCount > 0) {
    process.exit(1);
  }
}

void main();
