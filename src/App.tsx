/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary';
import { OverviewDashboard } from './components/OverviewDashboard';
import { SymbioteThemeProvider, SymbioteThemeMode } from './features/symbiote-theme';
import { useDeviceProfile } from './hooks/useDeviceProfile';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  loadAppSettings,
  loadDatabaseWithStatus,
  resetToEmptyDatabase,
  resetToSampleDatabase,
  saveAppSettings,
  saveDatabase,
} from './storage/db';
import {
  AccentChoice,
  AppDatabase,
  AppSettings,
  DailyBlock,
  DensityChoice,
  DomainCategory,
  FixedCommitment,
  FontChoice,
  IncomeEntry,
  NavTab,
  TaskItem,
  TaskTimeLog,
  TextSizeChoice,
  VariableExpense,
} from './types';
import {
  getNextDefaultTimeSlot,
  getTodayISO,
  isValidISODate,
  timeToMinutes,
} from './utils/dateUtils';
import { generateId } from './utils/formatters';
import {
  checkForSWUpdate,
  clearChunkLoadError,
  subscribeSWState,
} from './utils/swBridge';

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'داشبورد مرکزی',
  tasks: 'اهداف و تسک‌ها',
  schedule: 'برنامه هفتگی',
  monitor: 'پایش برنامه',
  assistant: 'دستیار هوشمند',
  finance: 'مدیریت مالی',
  reports: 'گزارش',
  settings: 'تنظیمات عمومی',
};

function createLazyViews() {
  return {
    TasksManager: lazy(() =>
      import('./components/TasksManager').then((m) => ({ default: m.TasksManager }))
    ),
    WeeklyScheduleBuilder: lazy(() =>
      import('./components/WeeklyScheduleBuilder').then((m) => ({
        default: m.WeeklyScheduleBuilder,
      }))
    ),
    DailyPlannerBoard: lazy(() =>
      import('./components/DailyPlannerBoard').then((m) => ({ default: m.DailyPlannerBoard }))
    ),
    SmartAssistantView: lazy(() =>
      import('./components/SmartAssistantView').then((m) => ({ default: m.SmartAssistantView }))
    ),
    FinanceManager: lazy(() =>
      import('./components/FinanceManager').then((m) => ({ default: m.FinanceManager }))
    ),
    ReportsView: lazy(() =>
      import('./components/ReportsView').then((m) => ({ default: m.ReportsView }))
    ),
    GeneralSettingsView: lazy(() =>
      import('./components/GeneralSettingsView').then((m) => ({
        default: m.GeneralSettingsView,
      }))
    ),
  };
}

const FONT_MAP: Record<FontChoice, string> = {
  vazirmatn: '"Vazirmatn Variable", "Vazirmatn", system-ui, sans-serif',
  ibm_plex: '"IBM Plex Sans Arabic", "Vazirmatn Variable", "Vazirmatn", sans-serif',
  noto_naskh: '"Noto Naskh Arabic", "Vazirmatn Variable", "Vazirmatn", serif',
  system: 'system-ui, -apple-system, Tahoma, sans-serif',
};

const OPTIONAL_FONT_URLS: Partial<Record<FontChoice, string>> = {
  ibm_plex:
    'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap',
  noto_naskh:
    'https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@400;500;600;700&display=swap',
};

const SIZE_MAP: Record<TextSizeChoice, string> = {
  small: '14px',
  medium: '15px',
  large: '17px',
};

const DENSITY_MAP: Record<DensityChoice, string> = {
  compact: '0.45rem',
  standard: '0.75rem',
  relaxed: '1.1rem',
};

const ACCENT_MAP: Record<AccentChoice, { main: string; hover: string }> = {
  violet: { main: '#6d28d9', hover: '#5b21b6' },
  blue: { main: '#2563eb', hover: '#1d4ed8' },
  emerald: { main: '#059669', hover: '#047857' },
  indigo: { main: '#4f46e5', hover: '#4338ca' },
  amber: { main: '#d97706', hover: '#b45309' },
};

function TabLoadingFallback() {
  return (
    <div
      className="flex flex-col gap-4 animate-pulse"
      role="status"
      aria-label="در حال بارگذاری بخش"
    >
      <div className="h-8 w-48 rounded-xl bg-slate-200 dark:bg-slate-800" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="h-28 rounded-2xl bg-white border border-[#E2E8F0] dark:bg-[#1E293B] dark:border-[#334155]" />
        <div className="h-28 rounded-2xl bg-white border border-[#E2E8F0] dark:bg-[#1E293B] dark:border-[#334155]" />
        <div className="h-28 rounded-2xl bg-white border border-[#E2E8F0] dark:bg-[#1E293B] dark:border-[#334155]" />
      </div>
      <div className="h-64 rounded-2xl bg-white border border-[#E2E8F0] dark:bg-[#1E293B] dark:border-[#334155]" />
    </div>
  );
}

export function resolveTabFromSlug(rawPathname: string): NavTab {
  const slug = rawPathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (slug && Object.prototype.hasOwnProperty.call(TAB_TITLES, slug)) {
    return slug as NavTab;
  }
  return 'overview';
}

function getInitialTabFromLocation(): NavTab {
  if (typeof window === 'undefined') return 'overview';
  return resolveTabFromSlug(window.location?.pathname ?? '');
}

export default function App() {
  const [initialLoad] = useState(() => loadDatabaseWithStatus());
  const [db, setDb] = useState<AppDatabase>(() => initialLoad.db);
  const [settings, setSettings] = useState<AppSettings>(() => loadAppSettings());
  const [activeTab, setActiveTab] = useState<NavTab>(() => getInitialTabFromLocation());
  const [monitorDate, setMonitorDate] = useState<string>(() => getTodayISO());
  const [storageWarning, setStorageWarning] = useState<string | null>(() => {
    if (
      initialLoad.status === 'corrupted_recovered' ||
      initialLoad.status === 'partial_recovered' ||
      initialLoad.status === 'newer_version' ||
      initialLoad.saveOk === false
    ) {
      return initialLoad.error ?? null;
    }
    return null;
  });
  const [swUpdateHandler, setSwUpdateHandler] = useState<(() => Promise<void>) | null>(null);
  const [chunkLoadError, setChunkLoadErrorState] = useState<string | null>(null);
  const [lazyRetryNonce, setLazyRetryNonce] = useState(0);
  const lazyViews = useMemo(() => createLazyViews(), [lazyRetryNonce]);
  const handleRetryLazyChunk = useCallback(() => {
    clearChunkLoadError();
    void checkForSWUpdate();
    setLazyRetryNonce((n) => n + 1);
  }, []);

  const isFirstMountDb = useRef(true);
  const isFirstMountSettings = useRef(true);
  const deviceProfile = useDeviceProfile(settings.layoutMode);
  const isOnline = useOnlineStatus();

  // Sync DB to localStorage only after actual mutations (avoid redundant write on mount)
  useEffect(() => {
    if (isFirstMountDb.current) {
      isFirstMountDb.current = false;
      return;
    }
    const result = saveDatabase(db);
    if (!result.ok && result.error) {
      setStorageWarning(result.error);
    } else if (result.ok) {
      setStorageWarning((prev) =>
        prev && prev.includes('فضای ذخیره‌ساز') ? null : prev
      );
    }
  }, [db]);

  // Subscribe to Service Worker update availability & preload error state
  useEffect(() => {
    return subscribeSWState((snapshot) => {
      if (snapshot.needRefresh && snapshot.applyUpdate) {
        setSwUpdateHandler(() => snapshot.applyUpdate!);
      } else {
        setSwUpdateHandler(null);
      }
      setChunkLoadErrorState(snapshot.chunkLoadError);
    });
  }, []);

  // Load secondary optional fonts on-demand only when selected in Settings and online
  useEffect(() => {
    const fontUrl = OPTIONAL_FONT_URLS[settings.fontFamily];
    if (!fontUrl || !isOnline) return;
    const linkId = `nazmyar-opt-font-${settings.fontFamily}`;
    if (document.getElementById(linkId)) return;
    const link = document.createElement('link');
    link.id = linkId;
    link.rel = 'stylesheet';
    link.crossOrigin = 'anonymous';
    link.href = fontUrl;
    link.onerror = () => {
      link.remove();
    };
    document.head.appendChild(link);
  }, [settings.fontFamily, isOnline]);

  // Apply & persist AppSettings (font, size, density, accent; theme class is managed by SymbioteThemeProvider)
  useEffect(() => {
    const root = document.documentElement;

    const accentEntry = ACCENT_MAP[settings.accent] ?? ACCENT_MAP.violet;
    root.style.setProperty('--app-font-family', FONT_MAP[settings.fontFamily]);
    root.style.setProperty('--app-base-size', SIZE_MAP[settings.textSize]);
    root.style.setProperty('--app-row-py', DENSITY_MAP[settings.density]);
    root.style.setProperty('--app-accent', accentEntry.main);
    root.style.setProperty('--app-accent-hover', accentEntry.hover);
    root.style.setProperty(
      '--app-active-icon-color',
      settings.activeIconColor || '#6d28d9'
    );

    if (isFirstMountSettings.current) {
      isFirstMountSettings.current = false;
      return;
    }
    const result = saveAppSettings(settings);
    if (!result.ok && result.error) {
      setStorageWarning(result.error);
    }
  }, [settings]);

  const updateDb = useCallback((updater: (prev: AppDatabase) => AppDatabase) => {
    setDb((prev) => updater(prev));
  }, []);

  // Domain CRUD
  const handleAddDomain = useCallback(
    (domain: DomainCategory) => {
      updateDb((prev) => ({ ...prev, domains: [...prev.domains, domain] }));
    },
    [updateDb]
  );

  const handleUpdateDomain = useCallback(
    (domain: DomainCategory) => {
      updateDb((prev) => ({
        ...prev,
        domains: prev.domains.map((d) => (d.id === domain.id ? domain : d)),
      }));
    },
    [updateDb]
  );

  const handleDeleteDomain = useCallback(
    (id: string) => {
      updateDb((prev) => ({
        ...prev,
        domains: prev.domains.filter((d) => d.id !== id),
      }));
    },
    [updateDb]
  );

  // Tasks CRUD
  const handleSaveTask = useCallback(
    (task: TaskItem) => {
      updateDb((prev) => {
        const exists = prev.tasks.some((t) => t.id === task.id);
        return {
          ...prev,
          tasks: exists
            ? prev.tasks.map((t) => (t.id === task.id ? task : t))
            : [task, ...prev.tasks],
        };
      });
    },
    [updateDb]
  );

  const handleDeleteTask = useCallback(
    (id: string) => {
      updateDb((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== id),
      }));
    },
    [updateDb]
  );

  const handleSaveTaskTimeLog = useCallback(
    (log: TaskTimeLog) => {
      updateDb((prev) => {
        const current = prev.taskTimeLogs ?? [];
        const exists = current.some((l) => l.id === log.id);
        return {
          ...prev,
          taskTimeLogs: exists
            ? current.map((l) => (l.id === log.id ? log : l))
            : [log, ...current],
        };
      });
    },
    [updateDb]
  );

  const handleDeleteTaskTimeLog = useCallback(
    (logId: string) => {
      updateDb((prev) => ({
        ...prev,
        taskTimeLogs: (prev.taskTimeLogs ?? []).filter((l) => l.id !== logId),
        tasks: prev.tasks.map((t) =>
          t.timeLogs?.some((l) => l.id === logId)
            ? { ...t, timeLogs: t.timeLogs.filter((l) => l.id !== logId) }
            : t
        ),
      }));
    },
    [updateDb]
  );

  const handleSendTaskToTodayPlanner = useCallback(
    (task: TaskItem) => {
      const today = getTodayISO();
      updateDb((prev) => {
        const alreadyScheduledToday = prev.blocks.some(
          (b) => b.date === today && !b.isUnplanned && b.linkedTaskId === task.id
        );
        if (alreadyScheduledToday) {
          return prev;
        }
        const todayPlanned = prev.blocks
          .filter((b) => b.date === today && !b.isUnplanned)
          .sort(
            (a, b) =>
              (timeToMinutes(a.startTime) ?? Number.MAX_SAFE_INTEGER) -
              (timeToMinutes(b.startTime) ?? Number.MAX_SAFE_INTEGER)
          );
        const last = todayPlanned[todayPlanned.length - 1];
        const nextSlot = last
          ? getNextDefaultTimeSlot(last.endTime, 60)
          : { startTime: '16:00', endTime: '17:00', duration: 60 };

        const block: DailyBlock = {
          id: generateId('blk'),
          date: today,
          title: task.title,
          domainId: task.domainId,
          startTime: nextSlot.startTime,
          endTime: nextSlot.endTime,
          targetMinutes: nextSlot.duration,
          isUnplanned: false,
          linkedTaskId: task.id,
          deliverableNote: task.deliverable,
          state: 'pending',
        };
        return {
          ...prev,
          blocks: [block, ...prev.blocks],
        };
      });
    },
    [updateDb]
  );

  // Schedule & Monitor Blocks CRUD
  const handleSaveBlocksBatch = useCallback(
    (newBlocks: DailyBlock[]) => {
      updateDb((prev) => ({
        ...prev,
        blocks: [...newBlocks, ...prev.blocks],
      }));
    },
    [updateDb]
  );

  const handleSaveBlock = useCallback(
    (block: DailyBlock) => {
      updateDb((prev) => {
        const exists = prev.blocks.some((b) => b.id === block.id);
        return {
          ...prev,
          blocks: exists
            ? prev.blocks.map((b) => (b.id === block.id ? block : b))
            : [block, ...prev.blocks],
        };
      });
    },
    [updateDb]
  );

  const handleDeleteBlock = useCallback(
    (id: string) => {
      updateDb((prev) => ({
        ...prev,
        blocks: prev.blocks.filter((b) => b.id !== id),
      }));
    },
    [updateDb]
  );

  const handleOpenMonitorForDate = useCallback((isoDate: string) => {
    setMonitorDate(isValidISODate(isoDate) ? isoDate : getTodayISO());
    setActiveTab('monitor');
  }, []);

  // Finance CRUD
  const handleSaveIncome = useCallback(
    (income: IncomeEntry) => {
      updateDb((prev) => {
        const exists = prev.incomes.some((i) => i.id === income.id);
        return {
          ...prev,
          incomes: exists
            ? prev.incomes.map((i) => (i.id === income.id ? income : i))
            : [income, ...prev.incomes],
        };
      });
    },
    [updateDb]
  );

  const handleDeleteIncome = useCallback(
    (id: string) => {
      updateDb((prev) => ({
        ...prev,
        incomes: prev.incomes.filter((i) => i.id !== id),
      }));
    },
    [updateDb]
  );

  const handleSaveFixed = useCallback(
    (commitment: FixedCommitment) => {
      updateDb((prev) => {
        const exists = prev.fixedCommitments.some((f) => f.id === commitment.id);
        return {
          ...prev,
          fixedCommitments: exists
            ? prev.fixedCommitments.map((f) => (f.id === commitment.id ? commitment : f))
            : [commitment, ...prev.fixedCommitments],
        };
      });
    },
    [updateDb]
  );

  const handleDeleteFixed = useCallback(
    (id: string) => {
      updateDb((prev) => ({
        ...prev,
        fixedCommitments: prev.fixedCommitments.filter((f) => f.id !== id),
      }));
    },
    [updateDb]
  );

  const handleToggleFixedPaid = useCallback(
    (id: string) => {
      const today = getTodayISO();
      updateDb((prev) => ({
        ...prev,
        fixedCommitments: prev.fixedCommitments.map((f) =>
          f.id === id
            ? {
                ...f,
                status: f.status === 'paid' ? 'pending' : 'paid',
                lastPaidDate: f.status === 'paid' ? undefined : today,
              }
            : f
        ),
      }));
    },
    [updateDb]
  );

  const handleMarkCommitmentPaid = useCallback(
    (id: string) => {
      const today = getTodayISO();
      updateDb((prev) => ({
        ...prev,
        fixedCommitments: prev.fixedCommitments.map((f) =>
          f.id === id ? { ...f, status: 'paid', lastPaidDate: today } : f
        ),
      }));
    },
    [updateDb]
  );

  const handleSaveVariable = useCallback(
    (expense: VariableExpense) => {
      updateDb((prev) => {
        const exists = prev.variableExpenses.some((e) => e.id === expense.id);
        return {
          ...prev,
          variableExpenses: exists
            ? prev.variableExpenses.map((e) => (e.id === expense.id ? expense : e))
            : [expense, ...prev.variableExpenses],
        };
      });
    },
    [updateDb]
  );

  const handleDeleteVariable = useCallback(
    (id: string) => {
      updateDb((prev) => ({
        ...prev,
        variableExpenses: prev.variableExpenses.filter((e) => e.id !== id),
      }));
    },
    [updateDb]
  );

  // Sample & Backup Handlers
  const handleClearSampleData = useCallback(() => {
    const res = resetToEmptyDatabase();
    setDb(res.db);
    if (!res.saveResult.ok && res.saveResult.error) {
      setStorageWarning(res.saveResult.error);
    }
  }, []);

  const handleRestoreSampleData = useCallback(() => {
    const res = resetToSampleDatabase();
    setDb(res.db);
    if (!res.saveResult.ok && res.saveResult.error) {
      setStorageWarning(res.saveResult.error);
    }
  }, []);

  const handleImportDatabase = useCallback(
    (nextDb: AppDatabase) => {
      updateDb((prev) => ({
        ...nextDb,
        domains: nextDb.domains.length > 0 ? nextDb.domains : prev.domains,
      }));
    },
    [updateDb]
  );

  // Custom Duration Presets & Miss Reasons in Settings
  const handleAddCustomDuration = useCallback((minutes: number) => {
    setSettings((prev) => ({
      ...prev,
      customDurationPresets: prev.customDurationPresets.includes(minutes)
        ? prev.customDurationPresets
        : [...prev.customDurationPresets, minutes],
    }));
  }, []);

  const handleRemoveCustomDuration = useCallback((minutes: number) => {
    setSettings((prev) => ({
      ...prev,
      customDurationPresets: prev.customDurationPresets.filter((m) => m !== minutes),
    }));
  }, []);

  const handleAddCustomMissReason = useCallback((reason: string) => {
    setSettings((prev) => ({
      ...prev,
      customMissReasons: prev.customMissReasons.includes(reason)
        ? prev.customMissReasons
        : [...prev.customMissReasons, reason],
    }));
  }, []);

  const handleRemoveCustomMissReason = useCallback((reason: string) => {
    setSettings((prev) => ({
      ...prev,
      customMissReasons: prev.customMissReasons.filter((r) => r !== reason),
    }));
  }, []);

  const handleSymbioteThemeCommit = useCallback((nextTheme: SymbioteThemeMode) => {
    setSettings((prev) => (prev.theme === nextTheme ? prev : { ...prev, theme: nextTheme }));
  }, []);

  const handleToggleTheme = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'light' ? 'dark' : 'light',
    }));
  }, []);

  const handleOpenSchedule = useCallback(() => setActiveTab('schedule'), []);

  const showDesktopSidebar = deviceProfile.effectiveLayout === 'wide';

  return (
    <SymbioteThemeProvider theme={settings.theme} onThemeCommit={handleSymbioteThemeCommit}>
      <div
        className={`min-h-screen bg-[#F8FAFC] text-[#0F172A] dark:bg-[#0F172A] dark:text-[#F1F5F9] flex flex-col ${
          showDesktopSidebar ? 'lg:flex-row' : ''
        }`}
      >
      <AppHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        theme={settings.theme}
        onToggleTheme={handleToggleTheme}
        hasSampleData={db.hasSampleData}
        onClearSampleData={handleClearSampleData}
        deviceProfile={deviceProfile}
      />

      <main className="min-w-0 flex-1">
        <div
          className={`mx-auto px-4 py-6 sm:px-6 flex flex-col gap-6 ${
            showDesktopSidebar ? 'max-w-[1120px]' : 'max-w-4xl'
          }`}
        >
          {storageWarning && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <span>{storageWarning}</span>
              <button
                type="button"
                onClick={() => setStorageWarning(null)}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                بستن
              </button>
            </div>
          )}

          {chunkLoadError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <span>{chunkLoadError}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRetryLazyChunk}
                  className="rounded-lg bg-[var(--app-accent)] px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  تلاش مجدد
                </button>
                <button
                  type="button"
                  onClick={() => clearChunkLoadError()}
                  className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  بستن
                </button>
              </div>
            </div>
          )}

          {swUpdateHandler && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-xs font-medium text-violet-950 dark:border-violet-900/60 dark:bg-violet-950/40 dark:text-violet-200">
              <span>نسخه جدید نظم‌یار آماده اعمال است.</span>
              <button
                type="button"
                onClick={() => {
                  void swUpdateHandler();
                }}
                className="rounded-lg bg-[var(--app-accent)] px-3 py-1 text-[11px] font-bold text-white"
              >
                به‌روزرسانی برنامه
              </button>
            </div>
          )}

          {!isOnline && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              حالت آفلاین فعال است — تمام داده‌ها روی حافظه محلی دستگاه ذخیره و پردازش می‌شوند.
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewDashboard
              db={db}
              onNavigate={setActiveTab}
              onMarkCommitmentPaid={handleMarkCommitmentPaid}
            />
          )}

          {activeTab !== 'overview' && (
            <ChunkErrorBoundary
              sectionTitle={TAB_TITLES[activeTab]}
              resetKey={`${activeTab}-${lazyRetryNonce}`}
              onRetry={handleRetryLazyChunk}
              onHardReload={swUpdateHandler ? () => { void swUpdateHandler(); } : undefined}
            >
              <Suspense fallback={<TabLoadingFallback />}>
                {activeTab === 'tasks' && (
                  <lazyViews.TasksManager
                    domains={db.domains}
                    tasks={db.tasks}
                    blocks={db.blocks}
                    taskTimeLogs={db.taskTimeLogs ?? []}
                    onAddDomain={handleAddDomain}
                    onUpdateDomain={handleUpdateDomain}
                    onDeleteDomain={handleDeleteDomain}
                    onSaveTask={handleSaveTask}
                    onDeleteTask={handleDeleteTask}
                    onSendTaskToTodayPlanner={handleSendTaskToTodayPlanner}
                    onSaveBlock={handleSaveBlock}
                    onSaveTimeLog={handleSaveTaskTimeLog}
                    onDeleteTimeLog={handleDeleteTaskTimeLog}
                    onOpenMonitorForDate={handleOpenMonitorForDate}
                  />
                )}

                {activeTab === 'schedule' && (
                  <lazyViews.WeeklyScheduleBuilder
                    domains={db.domains}
                    blocks={db.blocks}
                    onSaveBlocksBatch={handleSaveBlocksBatch}
                    onSaveBlock={handleSaveBlock}
                    onDeleteBlock={handleDeleteBlock}
                    onOpenMonitorForDate={handleOpenMonitorForDate}
                    onNavigate={setActiveTab}
                  />
                )}

                {activeTab === 'monitor' && (
                  <lazyViews.DailyPlannerBoard
                    domains={db.domains}
                    blocks={db.blocks}
                    tasks={db.tasks}
                    selectedDate={monitorDate}
                    onSelectDate={setMonitorDate}
                    onSaveBlock={handleSaveBlock}
                    onDeleteBlock={handleDeleteBlock}
                    onOpenSchedule={handleOpenSchedule}
                    customDurationPresets={settings.customDurationPresets}
                    customMissReasons={settings.customMissReasons}
                    onAddCustomDuration={handleAddCustomDuration}
                    onRemoveCustomDuration={handleRemoveCustomDuration}
                    onAddCustomMissReason={handleAddCustomMissReason}
                    onRemoveCustomMissReason={handleRemoveCustomMissReason}
                  />
                )}

                {activeTab === 'assistant' && (
                  <lazyViews.SmartAssistantView db={db} onNavigate={setActiveTab} />
                )}

                {activeTab === 'finance' && (
                  <lazyViews.FinanceManager
                    incomes={db.incomes}
                    fixedCommitments={db.fixedCommitments}
                    variableExpenses={db.variableExpenses}
                    onSaveIncome={handleSaveIncome}
                    onDeleteIncome={handleDeleteIncome}
                    onSaveFixed={handleSaveFixed}
                    onDeleteFixed={handleDeleteFixed}
                    onToggleFixedPaid={handleToggleFixedPaid}
                    onSaveVariable={handleSaveVariable}
                    onDeleteVariable={handleDeleteVariable}
                  />
                )}

                {activeTab === 'reports' && (
                  <lazyViews.ReportsView
                    db={db}
                    onOpenMonitorForDate={handleOpenMonitorForDate}
                  />
                )}

                {activeTab === 'settings' && (
                  <lazyViews.GeneralSettingsView
                    settings={settings}
                    onUpdateSettings={setSettings}
                    deviceProfile={deviceProfile}
                    db={db}
                    isOnline={isOnline}
                    onImportDatabase={handleImportDatabase}
                    onClearAllData={handleClearSampleData}
                    onRestoreSampleData={handleRestoreSampleData}
                  />
                )}
              </Suspense>
            </ChunkErrorBoundary>
          )}
        </div>
      </main>
      </div>
    </SymbioteThemeProvider>
  );
}
