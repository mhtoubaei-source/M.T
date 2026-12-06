/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { ALL_NAV_ITEMS, AppHeader } from './components/AppHeader';
import { DailyPlannerBoard } from './components/DailyPlannerBoard';
import { FinanceManager } from './components/FinanceManager';
import { GeneralSettingsView } from './components/GeneralSettingsView';
import { OverviewDashboard } from './components/OverviewDashboard';
import { ReportsView } from './components/ReportsView';
import { SmartAssistantView } from './components/SmartAssistantView';
import { TasksManager } from './components/TasksManager';
import { WeeklyScheduleBuilder } from './components/WeeklyScheduleBuilder';
import { useDeviceProfile } from './hooks/useDeviceProfile';
import {
  loadAppSettings,
  loadDatabase,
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
  TextSizeChoice,
  VariableExpense,
} from './types';
import {
  getNextDefaultTimeSlot,
  getTodayISO,
  timeToMinutes,
} from './utils/dateUtils';
import { generateId } from './utils/formatters';

const FONT_MAP: Record<FontChoice, string> = {
  vazirmatn: '"Vazirmatn", system-ui, sans-serif',
  ibm_plex: '"IBM Plex Sans Arabic", "Vazirmatn", sans-serif',
  noto_naskh: '"Noto Naskh Arabic", "Vazirmatn", serif',
  system: 'system-ui, -apple-system, Tahoma, sans-serif',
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
  blue: { main: '#2563eb', hover: '#1d4ed8' },
  emerald: { main: '#059669', hover: '#047857' },
  indigo: { main: '#4f46e5', hover: '#4338ca' },
  amber: { main: '#d97706', hover: '#b45309' },
};

export default function App() {
  const [db, setDb] = useState<AppDatabase>(() => loadDatabase());
  const [settings, setSettings] = useState<AppSettings>(() => loadAppSettings());
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [monitorDate, setMonitorDate] = useState<string>(() => getTodayISO());

  const deviceProfile = useDeviceProfile(settings.layoutMode);

  // Sync DB to localStorage
  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  // Apply & persist AppSettings (theme, font, size, density, accent)
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    root.style.setProperty('--app-font-family', FONT_MAP[settings.fontFamily]);
    root.style.setProperty('--app-base-size', SIZE_MAP[settings.textSize]);
    root.style.setProperty('--app-row-py', DENSITY_MAP[settings.density]);
    root.style.setProperty('--app-accent', ACCENT_MAP[settings.accent].main);
    root.style.setProperty('--app-accent-hover', ACCENT_MAP[settings.accent].hover);
    root.style.setProperty(
      '--app-active-icon-color',
      settings.activeIconColor || '#2563eb'
    );

    saveAppSettings(settings);
  }, [settings]);

  const updateDb = (updater: (prev: AppDatabase) => AppDatabase) => {
    setDb((prev) => updater(prev));
  };

  // Domain CRUD
  const handleAddDomain = (domain: DomainCategory) => {
    updateDb((prev) => ({ ...prev, domains: [...prev.domains, domain] }));
  };

  const handleUpdateDomain = (domain: DomainCategory) => {
    updateDb((prev) => ({
      ...prev,
      domains: prev.domains.map((d) => (d.id === domain.id ? domain : d)),
    }));
  };

  const handleDeleteDomain = (id: string) => {
    updateDb((prev) => ({
      ...prev,
      domains: prev.domains.filter((d) => d.id !== id),
    }));
  };

  // Tasks CRUD
  const handleSaveTask = (task: TaskItem) => {
    updateDb((prev) => {
      const exists = prev.tasks.some((t) => t.id === task.id);
      return {
        ...prev,
        tasks: exists
          ? prev.tasks.map((t) => (t.id === task.id ? task : t))
          : [task, ...prev.tasks],
      };
    });
  };

  const handleDeleteTask = (id: string) => {
    updateDb((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
  };

  const handleSendTaskToTodayPlanner = (task: TaskItem) => {
    const today = getTodayISO();
    updateDb((prev) => {
      const todayPlanned = prev.blocks
        .filter((b) => b.date === today && !b.isUnplanned)
        .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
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
  };

  // Schedule & Monitor Blocks CRUD
  const handleSaveBlocksBatch = (newBlocks: DailyBlock[]) => {
    updateDb((prev) => ({
      ...prev,
      blocks: [...newBlocks, ...prev.blocks],
    }));
  };

  const handleSaveBlock = (block: DailyBlock) => {
    updateDb((prev) => {
      const exists = prev.blocks.some((b) => b.id === block.id);
      return {
        ...prev,
        blocks: exists
          ? prev.blocks.map((b) => (b.id === block.id ? block : b))
          : [block, ...prev.blocks],
      };
    });
  };

  const handleDeleteBlock = (id: string) => {
    updateDb((prev) => ({
      ...prev,
      blocks: prev.blocks.filter((b) => b.id !== id),
    }));
  };

  const handleOpenMonitorForDate = (isoDate: string) => {
    setMonitorDate(isoDate);
    setActiveTab('monitor');
  };

  // Finance CRUD
  const handleSaveIncome = (income: IncomeEntry) => {
    updateDb((prev) => {
      const exists = prev.incomes.some((i) => i.id === income.id);
      return {
        ...prev,
        incomes: exists
          ? prev.incomes.map((i) => (i.id === income.id ? income : i))
          : [income, ...prev.incomes],
      };
    });
  };

  const handleDeleteIncome = (id: string) => {
    updateDb((prev) => ({
      ...prev,
      incomes: prev.incomes.filter((i) => i.id !== id),
    }));
  };

  const handleSaveFixed = (commitment: FixedCommitment) => {
    updateDb((prev) => {
      const exists = prev.fixedCommitments.some((f) => f.id === commitment.id);
      return {
        ...prev,
        fixedCommitments: exists
          ? prev.fixedCommitments.map((f) => (f.id === commitment.id ? commitment : f))
          : [commitment, ...prev.fixedCommitments],
      };
    });
  };

  const handleDeleteFixed = (id: string) => {
    updateDb((prev) => ({
      ...prev,
      fixedCommitments: prev.fixedCommitments.filter((f) => f.id !== id),
    }));
  };

  const handleToggleFixedPaid = (id: string) => {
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
  };

  const handleMarkCommitmentPaid = (id: string) => {
    const today = getTodayISO();
    updateDb((prev) => ({
      ...prev,
      fixedCommitments: prev.fixedCommitments.map((f) =>
        f.id === id ? { ...f, status: 'paid', lastPaidDate: today } : f
      ),
    }));
  };

  const handleSaveVariable = (expense: VariableExpense) => {
    updateDb((prev) => {
      const exists = prev.variableExpenses.some((e) => e.id === expense.id);
      return {
        ...prev,
        variableExpenses: exists
          ? prev.variableExpenses.map((e) => (e.id === expense.id ? expense : e))
          : [expense, ...prev.variableExpenses],
      };
    });
  };

  const handleDeleteVariable = (id: string) => {
    updateDb((prev) => ({
      ...prev,
      variableExpenses: prev.variableExpenses.filter((e) => e.id !== id),
    }));
  };

  // Sample & Backup Handlers
  const handleClearSampleData = () => {
    setDb(resetToEmptyDatabase());
  };

  const handleRestoreSampleData = () => {
    setDb(resetToSampleDatabase());
  };

  const handleImportDatabase = (nextDb: AppDatabase) => {
    setDb({
      ...nextDb,
      domains: nextDb.domains.length > 0 ? nextDb.domains : db.domains,
    });
  };

  // Custom Duration Presets & Miss Reasons in Settings
  const handleAddCustomDuration = (minutes: number) => {
    setSettings((prev) => ({
      ...prev,
      customDurationPresets: prev.customDurationPresets.includes(minutes)
        ? prev.customDurationPresets
        : [...prev.customDurationPresets, minutes],
    }));
  };

  const handleRemoveCustomDuration = (minutes: number) => {
    setSettings((prev) => ({
      ...prev,
      customDurationPresets: prev.customDurationPresets.filter((m) => m !== minutes),
    }));
  };

  const handleAddCustomMissReason = (reason: string) => {
    setSettings((prev) => ({
      ...prev,
      customMissReasons: prev.customMissReasons.includes(reason)
        ? prev.customMissReasons
        : [...prev.customMissReasons, reason],
    }));
  };

  const handleRemoveCustomMissReason = (reason: string) => {
    setSettings((prev) => ({
      ...prev,
      customMissReasons: prev.customMissReasons.filter((r) => r !== reason),
    }));
  };

  const showDesktopSidebar = deviceProfile.effectiveLayout === 'wide';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <AppHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        theme={settings.theme}
        onToggleTheme={() =>
          setSettings((prev) => ({
            ...prev,
            theme: prev.theme === 'light' ? 'dark' : 'light',
          }))
        }
        hasSampleData={db.hasSampleData}
        onClearSampleData={handleClearSampleData}
        deviceProfile={deviceProfile}
      />

      <div
        className={`mx-auto px-4 py-6 sm:px-6 lg:px-8 lg:py-8 ${
          showDesktopSidebar ? 'max-w-7xl lg:flex lg:items-start lg:gap-7' : 'max-w-4xl'
        }`}
      >
        {/* Clean RTL Desktop Workspace Sidebar (only in wide / desktop mode) */}
        {showDesktopSidebar && (
          <aside className="hidden w-60 shrink-0 lg:block" aria-label="بخش‌های سیستم">
            <nav className="sticky top-20 rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900">
              <div className="space-y-1">
                {ALL_NAV_ITEMS.map((item) => {
                  const isActive = activeTab === item.id;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-right text-xs transition-all ${
                        isActive
                          ? 'border-[var(--app-active-icon-color)] bg-[color-mix(in_srgb,var(--app-active-icon-color)_10%,transparent)] font-bold text-slate-900 dark:text-white'
                          : 'border-transparent font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          isActive
                            ? 'text-white'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                        style={
                          isActive
                            ? { backgroundColor: 'var(--app-active-icon-color)' }
                            : undefined
                        }
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          </aside>
        )}

        <main className="min-w-0 flex-1">
          {activeTab === 'overview' && (
            <OverviewDashboard
              db={db}
              onNavigate={setActiveTab}
              onMarkCommitmentPaid={handleMarkCommitmentPaid}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksManager
              domains={db.domains}
              tasks={db.tasks}
              onAddDomain={handleAddDomain}
              onUpdateDomain={handleUpdateDomain}
              onDeleteDomain={handleDeleteDomain}
              onSaveTask={handleSaveTask}
              onDeleteTask={handleDeleteTask}
              onSendTaskToTodayPlanner={handleSendTaskToTodayPlanner}
            />
          )}

          {activeTab === 'schedule' && (
            <WeeklyScheduleBuilder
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
            <DailyPlannerBoard
              domains={db.domains}
              blocks={db.blocks}
              selectedDate={monitorDate}
              onSelectDate={setMonitorDate}
              onSaveBlock={handleSaveBlock}
              onDeleteBlock={handleDeleteBlock}
              onOpenSchedule={() => setActiveTab('schedule')}
              customDurationPresets={settings.customDurationPresets}
              customMissReasons={settings.customMissReasons}
              onAddCustomDuration={handleAddCustomDuration}
              onRemoveCustomDuration={handleRemoveCustomDuration}
              onAddCustomMissReason={handleAddCustomMissReason}
              onRemoveCustomMissReason={handleRemoveCustomMissReason}
            />
          )}

          {activeTab === 'assistant' && (
            <SmartAssistantView db={db} onNavigate={setActiveTab} />
          )}

          {activeTab === 'finance' && (
            <FinanceManager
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
            <ReportsView
              db={db}
              onOpenMonitorForDate={handleOpenMonitorForDate}
            />
          )}

          {activeTab === 'settings' && (
            <GeneralSettingsView
              settings={settings}
              onUpdateSettings={setSettings}
              deviceProfile={deviceProfile}
              db={db}
              onImportDatabase={handleImportDatabase}
              onClearAllData={handleClearSampleData}
              onRestoreSampleData={handleRestoreSampleData}
            />
          )}
        </main>
      </div>
    </div>
  );
}
