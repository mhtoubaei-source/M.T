/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { DailyPlannerBoard } from './components/DailyPlannerBoard';
import { DataManagementModal } from './components/DataManagementModal';
import { FinanceManager } from './components/FinanceManager';
import { OverviewDashboard } from './components/OverviewDashboard';
import { ReportsView } from './components/ReportsView';
import { TasksManager } from './components/TasksManager';
import {
  loadDatabase,
  loadThemePreference,
  resetToEmptyDatabase,
  resetToSampleDatabase,
  saveDatabase,
  saveThemePreference,
} from './storage/db';
import {
  AppDatabase,
  DailyBlock,
  DomainCategory,
  FixedCommitment,
  IncomeEntry,
  NavTab,
  TaskItem,
  VariableExpense,
} from './types';
import { getTodayISO } from './utils/dateUtils';
import { generateId } from './utils/formatters';

export default function App() {
  const [db, setDb] = useState<AppDatabase>(() => loadDatabase());
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadThemePreference());
  const [dataModalOpen, setDataModalOpen] = useState(false);

  // Sync DB to localStorage
  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  // Sync theme to documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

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
    const block: DailyBlock = {
      id: generateId('blk'),
      date: today,
      title: task.title,
      domainId: task.domainId,
      startTime: '16:00',
      endTime: '17:00',
      targetMinutes: 60,
      isUnplanned: false,
      linkedTaskId: task.id,
      deliverableNote: task.deliverable,
      state: 'pending',
    };
    updateDb((prev) => ({
      ...prev,
      blocks: [block, ...prev.blocks],
    }));
  };

  // Daily Planner Blocks CRUD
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <AppHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenDataModal={() => setDataModalOpen(true)}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        hasSampleData={db.hasSampleData}
        onClearSampleData={handleClearSampleData}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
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

        {activeTab === 'planner' && (
          <DailyPlannerBoard
            domains={db.domains}
            blocks={db.blocks}
            onSaveBlock={handleSaveBlock}
            onDeleteBlock={handleDeleteBlock}
          />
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

        {activeTab === 'reports' && <ReportsView db={db} />}
      </main>

      <DataManagementModal
        isOpen={dataModalOpen}
        onClose={() => setDataModalOpen(false)}
        db={db}
        onImportDatabase={handleImportDatabase}
        onClearAllData={handleClearSampleData}
        onRestoreSampleData={handleRestoreSampleData}
      />
    </div>
  );
}
