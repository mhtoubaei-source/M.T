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
import { parseImportedDatabase } from '../utils/exportUtils';
import {
  computeDurationMinutes,
  formatJalaliMonthYear,
  getJalaliMonthDays,
  getJalaliParts,
  getNextDefaultTimeSlot,
  minutesTo24hTime,
  timeToMinutes,
} from '../utils/dateUtils';
import {
  attemptStaleChunkRecovery,
  setSWUpdateAvailable,
  subscribeSWState,
} from '../utils/swBridge';
import { ChunkErrorBoundary } from '../components/ChunkErrorBoundary';
import { usePWAInstall } from '../hooks/usePWAInstall';
import App from '../App';
import { OverviewDashboard } from '../components/OverviewDashboard';
import { TasksManager } from '../components/TasksManager';
import { WeeklyScheduleBuilder } from '../components/WeeklyScheduleBuilder';
import { DailyPlannerBoard } from '../components/DailyPlannerBoard';
import { SmartAssistantView } from '../components/SmartAssistantView';
import { FinanceManager } from '../components/FinanceManager';
import { ReportsView } from '../components/ReportsView';
import { HeatmapCalendarView } from '../components/HeatmapCalendarView';
import { GeneralSettingsView } from '../components/GeneralSettingsView';

interface TestResult {
  name: string;
  status: 'PASS' | 'FAIL';
  detail: string;
}

const results: TestResult[] = [];

function runTest(name: string, fn: () => string | void): void {
  try {
    const detail = fn() || 'OK';
    results.push({ name, status: 'PASS', detail });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ name, status: 'FAIL', detail: msg });
  }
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

// 8. swBridge update replay & stale-chunk recovery loop guard
runTest('swBridge replays queued SW update to late subscribers and guards against reload loops', () => {
  let called = false;
  setSWUpdateAvailable(async () => {
    called = true;
  });

  let receivedNeedRefresh = false;
  let capturedApply: (() => Promise<void>) | null = null;
  const unsub = subscribeSWState((snap) => {
    receivedNeedRefresh = snap.needRefresh;
    capturedApply = snap.applyUpdate;
  });
  assert.equal(receivedNeedRefresh, true);
  assert.ok(capturedApply);
  unsub();

  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevWin = (globalThis as Record<string, unknown>).window;
  let reloadCount = 0;
  const sess = new Map<string, string>();
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { onLine: false },
  });
  (globalThis as Record<string, unknown>).window = {
    location: { reload: () => { reloadCount += 1; } },
    sessionStorage: {
      getItem: (k: string) => sess.get(k) ?? null,
      setItem: (k: string, v: string) => sess.set(k, v),
    },
  };
  try {
    // Offline must NOT trigger reload recovery
    assert.equal(attemptStaleChunkRecovery(), false);
    assert.equal(reloadCount, 0);

    // Online allows at most 1 recovery within cooldown window
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { onLine: true },
    });
    assert.equal(attemptStaleChunkRecovery(), true);
    assert.equal(reloadCount, 1);
    assert.equal(attemptStaleChunkRecovery(), false);
    assert.equal(reloadCount, 1);
  } finally {
    if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
    if (prevWin === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWin;
  }
  assert.equal(called, false);
  return 'SW update replay verified + offline & cooldown reload loop guards verified';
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
  assert.ok(renderToString(React.createElement(TasksManager, { domains: sample.domains, tasks: sample.tasks, onAddDomain: noop, onUpdateDomain: noop, onDeleteDomain: noop, onSaveTask: noop, onDeleteTask: noop, onSendTaskToTodayPlanner: noop })).includes('مدیریت تحصیلی، کاری و زندگی'));
  assert.ok(renderToString(React.createElement(WeeklyScheduleBuilder, { domains: sample.domains, blocks: sample.blocks, onSaveBlocksBatch: noop, onSaveBlock: noop, onDeleteBlock: noop, onOpenMonitorForDate: noop, onNavigate: noop })).includes('شنبه'));
  assert.ok(renderToString(React.createElement(DailyPlannerBoard, { domains: sample.domains, blocks: sample.blocks, selectedDate: sample.blocks[0].date, onSelectDate: noop, onSaveBlock: noop, onDeleteBlock: noop, onOpenSchedule: noop, customDurationPresets: [], customMissReasons: [], onAddCustomDuration: noop, onRemoveCustomDuration: noop, onAddCustomMissReason: noop, onRemoveCustomMissReason: noop })).includes('پایش برنامه'));
  assert.ok(renderToString(React.createElement(SmartAssistantView, { db: sample, onNavigate: noop })).includes('دستیار هوشمند آفلاین'));
  assert.ok(renderToString(React.createElement(FinanceManager, { incomes: sample.incomes, fixedCommitments: sample.fixedCommitments, variableExpenses: sample.variableExpenses, onSaveIncome: noop, onDeleteIncome: noop, onSaveFixed: noop, onDeleteFixed: noop, onToggleFixedPaid: noop, onSaveVariable: noop, onDeleteVariable: noop })).includes('مدیریت مالی'));
  assert.ok(renderToString(React.createElement(ReportsView, { db: sample, onOpenMonitorForDate: noop })).includes('دایره پایش'));
  assert.ok(renderToString(React.createElement(HeatmapCalendarView, { db: sample, onOpenMonitorForDate: noop, embedded: true })).includes('تقویم حرارتی'));
  assert.ok(renderToString(React.createElement(GeneralSettingsView, { settings, onUpdateSettings: noop, deviceProfile, db: sample, onImportDatabase: noop, onClearAllData: noop, onRestoreSampleData: noop })).includes('تنظیمات عمومی'));
  return 'all 9 views + dateUtils + exportUtils passed';
});

let failCount = 0;
for (const r of results) {
  if (r.status === 'FAIL') failCount += 1;
  console.log(`[${r.status}] ${r.name} :: ${r.detail}`);
}
console.log(`\nSUMMARY: ${results.length - failCount}/${results.length} passed, ${failCount} failed.`);
if (failCount > 0) {
  process.exit(1);
}
