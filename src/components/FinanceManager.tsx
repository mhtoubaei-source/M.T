import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  ExpenseNecessity,
  FIXED_COMMITMENT_CATEGORIES,
  FixedCommitment,
  IncomeEntry,
  VariableExpense,
} from '../types';
import {
  formatJalaliDate,
  getCommitmentAlertState,
  getTodayISO,
  isValidISODate,
} from '../utils/dateUtils';
import { formatCurrency, generateId } from '../utils/formatters';

interface FinanceManagerProps {
  incomes: IncomeEntry[];
  fixedCommitments: FixedCommitment[];
  variableExpenses: VariableExpense[];
  onSaveIncome: (income: IncomeEntry) => void;
  onDeleteIncome: (id: string) => void;
  onSaveFixed: (commitment: FixedCommitment) => void;
  onDeleteFixed: (id: string) => void;
  onToggleFixedPaid: (id: string) => void;
  onSaveVariable: (expense: VariableExpense) => void;
  onDeleteVariable: (id: string) => void;
}

type FinanceSubTab = 'variable' | 'fixed' | 'income';

export const FinanceManager: React.FC<FinanceManagerProps> = ({
  incomes,
  fixedCommitments,
  variableExpenses,
  onSaveIncome,
  onDeleteIncome,
  onSaveFixed,
  onDeleteFixed,
  onToggleFixedPaid,
  onSaveVariable,
  onDeleteVariable,
}) => {
  const [subTab, setSubTab] = useState<FinanceSubTab>('variable');
  const [showForm, setShowForm] = useState(false);

  // Filters for variable expenses
  const [necessityFilter, setNecessityFilter] = useState<'all' | ExpenseNecessity>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Income Form State
  const [editingIncome, setEditingIncome] = useState<IncomeEntry | null>(null);
  const [incSource, setIncSource] = useState('');
  const [incAmount, setIncAmount] = useState('');
  const [incDate, setIncDate] = useState(getTodayISO());
  const [incDesc, setIncDesc] = useState('');

  // Fixed Form State
  const [editingFixed, setEditingFixed] = useState<FixedCommitment | null>(null);
  const [fixTitle, setFixTitle] = useState('');
  const [fixAmount, setFixAmount] = useState('');
  const [fixDueDay, setFixDueDay] = useState(1);
  const [fixCategory, setFixCategory] = useState<string>(FIXED_COMMITMENT_CATEGORIES[0]);
  const [fixStatus, setFixStatus] = useState<'paid' | 'pending'>('pending');
  const [fixNotes, setFixNotes] = useState('');

  // Variable Expense Form State
  const [editingVar, setEditingVar] = useState<VariableExpense | null>(null);
  const [varTitle, setVarTitle] = useState('');
  const [varAmount, setVarAmount] = useState('');
  const [varDate, setVarDate] = useState(getTodayISO());
  const [varCategory, setVarCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [varNecessity, setVarNecessity] = useState<ExpenseNecessity>('essential');
  const [varDesc, setVarDesc] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const today = getTodayISO();

  const { totalIncome, totalFixedPaid, totalFixedPending, totalVariable, cashBalance } = useMemo(() => {
    const inc = incomes.reduce((s, i) => s + i.amount, 0);
    let fixedPaid = 0;
    let fixedPending = 0;
    for (const f of fixedCommitments) {
      if (f.status === 'paid') fixedPaid += f.amount;
      else fixedPending += f.amount;
    }
    const varTotal = variableExpenses.reduce((s, e) => s + e.amount, 0);
    return {
      totalIncome: inc,
      totalFixedPaid: fixedPaid,
      totalFixedPending: fixedPending,
      totalVariable: varTotal,
      cashBalance: inc - fixedPaid - varTotal,
    };
  }, [incomes, fixedCommitments, variableExpenses]);

  const commitmentAlerts = useMemo(
    () =>
      fixedCommitments
        .map((c) => ({ c, alert: getCommitmentAlertState(c, today) }))
        .filter(
          (x) =>
            x.alert.severity === 'overdue' ||
            x.alert.severity === 'due_today' ||
            x.alert.severity === 'due_soon'
        ),
    [fixedCommitments, today]
  );

  const openNewForm = () => {
    setFormError(null);
    setEditingIncome(null);
    setEditingFixed(null);
    setEditingVar(null);

    setIncSource('');
    setIncAmount('');
    setIncDate(today);
    setIncDesc('');

    setFixTitle('');
    setFixAmount('');
    setFixDueDay(5);
    setFixCategory(FIXED_COMMITMENT_CATEGORIES[0]);
    setFixStatus('pending');
    setFixNotes('');

    setVarTitle('');
    setVarAmount('');
    setVarDate(today);
    setVarCategory(EXPENSE_CATEGORIES[0]);
    setVarNecessity('essential');
    setVarDesc('');

    setShowForm(true);
  };

  const handleEditIncome = (item: IncomeEntry) => {
    setFormError(null);
    setSubTab('income');
    setEditingIncome(item);
    setIncSource(item.source);
    setIncAmount(String(item.amount));
    setIncDate(item.date);
    setIncDesc(item.description);
    setShowForm(true);
  };

  const handleEditFixed = (item: FixedCommitment) => {
    setFormError(null);
    setSubTab('fixed');
    setEditingFixed(item);
    setFixTitle(item.title);
    setFixAmount(String(item.amount));
    setFixDueDay(item.dueDay);
    setFixCategory(item.category);
    setFixStatus(item.status);
    setFixNotes(item.notes ?? '');
    setShowForm(true);
  };

  const handleEditVar = (item: VariableExpense) => {
    setFormError(null);
    setSubTab('variable');
    setEditingVar(item);
    setVarTitle(item.title);
    setVarAmount(String(item.amount));
    setVarDate(item.date);
    setVarCategory(item.category);
    setVarNecessity(item.necessity);
    setVarDesc(item.description ?? '');
    setShowForm(true);
  };

  const submitIncome = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSource = incSource.trim();
    const amount = Math.round(Number(incAmount));
    const cleanDate = incDate.trim() || today;
    if (!cleanSource) {
      setFormError('لطفاً منبع درآمد را وارد کنید.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('مبلغ درآمد باید عددی مثبت و بزرگ‌تر از صفر باشد.');
      return;
    }
    if (!isValidISODate(cleanDate)) {
      setFormError('تاریخ انتخاب‌شده برای درآمد معتبر نیست.');
      return;
    }
    if (!editingIncome) {
      const duplicate = incomes.some(
        (i) =>
          i.source.trim().toLowerCase() === cleanSource.toLowerCase() &&
          i.amount === amount &&
          i.date === cleanDate
      );
      if (duplicate) {
        setFormError('این درآمد با همین منبع، مبلغ و تاریخ قبلاً ثبت شده است.');
        return;
      }
    }
    onSaveIncome({
      id: editingIncome ? editingIncome.id : generateId('inc'),
      source: cleanSource,
      amount,
      date: cleanDate,
      description: incDesc.trim(),
    });
    setFormError(null);
    setShowForm(false);
    setEditingIncome(null);
  };

  const submitFixed = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = fixTitle.trim();
    const amount = Math.round(Number(fixAmount));
    const parsedDay = Number(fixDueDay);
    if (!cleanTitle) {
      setFormError('لطفاً عنوان تعهد ثابت یا قسط را وارد کنید.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('مبلغ تعهد باید عددی مثبت و بزرگ‌تر از صفر باشد.');
      return;
    }
    if (!Number.isFinite(parsedDay) || parsedDay < 1 || parsedDay > 31) {
      setFormError('روز سررسید باید بین ۱ تا ۳۱ باشد.');
      return;
    }
    const cleanDueDay = Math.round(parsedDay);
    if (!editingFixed) {
      const duplicate = fixedCommitments.some(
        (f) =>
          f.title.trim().toLowerCase() === cleanTitle.toLowerCase() &&
          f.dueDay === cleanDueDay
      );
      if (duplicate) {
        setFormError('این تعهد ثابت با همین عنوان و روز سررسید قبلاً ثبت شده است.');
        return;
      }
    }
    onSaveFixed({
      id: editingFixed ? editingFixed.id : generateId('fix'),
      title: cleanTitle,
      amount,
      dueDay: cleanDueDay,
      category: fixCategory,
      status: fixStatus,
      lastPaidDate: fixStatus === 'paid' ? today : undefined,
      notes: fixNotes.trim() || undefined,
    });
    setFormError(null);
    setShowForm(false);
    setEditingFixed(null);
  };

  const submitVariable = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = varTitle.trim();
    const amount = Math.round(Number(varAmount));
    const cleanDate = varDate.trim() || today;
    if (!cleanTitle) {
      setFormError('لطفاً عنوان هزینه را وارد کنید.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('مبلغ هزینه باید عددی مثبت و بزرگ‌تر از صفر باشد.');
      return;
    }
    if (!isValidISODate(cleanDate)) {
      setFormError('تاریخ انتخاب‌شده برای هزینه معتبر نیست.');
      return;
    }
    if (!editingVar) {
      const duplicate = variableExpenses.some(
        (exp) =>
          exp.title.trim().toLowerCase() === cleanTitle.toLowerCase() &&
          exp.amount === amount &&
          exp.date === cleanDate &&
          exp.category === varCategory
      );
      if (duplicate) {
        setFormError('این هزینه با همین عنوان، مبلغ و تاریخ قبلاً ثبت شده است.');
        return;
      }
    }
    onSaveVariable({
      id: editingVar ? editingVar.id : generateId('exp'),
      title: cleanTitle,
      amount,
      date: cleanDate,
      category: varCategory,
      necessity: varNecessity,
      description: varDesc.trim() || undefined,
    });
    setFormError(null);
    setShowForm(false);
    setEditingVar(null);
  };

  const filteredVariable = useMemo(
    () =>
      variableExpenses
        .filter((e) => {
          if (necessityFilter !== 'all' && e.necessity !== necessityFilter) return false;
          if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
          if (searchQuery.trim()) {
            const q = searchQuery.trim().toLowerCase();
            return (
              e.title.toLowerCase().includes(q) ||
              e.category.toLowerCase().includes(q) ||
              (e.description ?? '').toLowerCase().includes(q)
            );
          }
          return true;
        })
        .sort((a, b) => b.date.localeCompare(a.date)),
    [variableExpenses, necessityFilter, categoryFilter, searchQuery]
  );

  const sortedIncomes = useMemo(
    () => [...incomes].sort((a, b) => b.date.localeCompare(a.date)),
    [incomes]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--app-active-icon-color)_12%,transparent)]">
              <Wallet
                className="h-5 w-5"
                style={{ color: 'var(--app-active-icon-color)' }}
              />
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              مدیریت مالی هوشمند
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            ثبت ورودی‌ها، پایش اقساط و تعهدات ثابت با یادآور سررسید، و تفکیک هزینه‌های ضروری و اختیاری
          </p>
        </div>

        <button
          type="button"
          onClick={openNewForm}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--app-accent)] px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          {subTab === 'income'
            ? 'ثبت درآمد جدید'
            : subTab === 'fixed'
            ? 'ثبت قسط / تعهد ثابت'
            : 'ثبت هزینه غیرثابت'}
        </button>
      </div>

      {/* 4 Financial Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
          <span className="text-xs text-slate-500 dark:text-slate-400">مانده نقدینگی</span>
          <div
            className={`mt-1.5 text-xl font-bold tabular-nums ${
              cashBalance >= 0
                ? 'text-slate-900 dark:text-white'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatCurrency(cashBalance)}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
          <span className="text-xs text-slate-500 dark:text-slate-400">مجموع ورودی‌ها (درآمد)</span>
          <div className="mt-1.5 text-xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
            {formatCurrency(totalIncome)}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
          <span className="text-xs text-slate-500 dark:text-slate-400">تعهدات ثابت (مانده / کل)</span>
          <div className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums dark:text-white">
            {formatCurrency(totalFixedPending)}
          </div>
          <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            پرداخت‌شده: {formatCurrency(totalFixedPaid)}
          </span>
        </div>
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#334155] dark:bg-[#1E293B]">
          <span className="text-xs text-slate-500 dark:text-slate-400">مجموع هزینه‌های متغیر</span>
          <div className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums dark:text-white">
            {formatCurrency(totalVariable)}
          </div>
        </div>
      </div>

      {/* Urgent Commitment Alert Strip */}
      {commitmentAlerts.length > 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-3 sm:flex-row sm:items-center dark:border-amber-900/60 dark:bg-amber-950/30">
          <div className="flex items-center gap-2.5 text-sm text-amber-900 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>{commitmentAlerts.length.toLocaleString('fa-IR')} تعهد ثابت</strong> معوق یا
              نزدیک به سررسید دارید:{' '}
              {commitmentAlerts.map((x) => x.c.title).join('، ')}
            </span>
          </div>
          {subTab !== 'fixed' && (
            <button
              type="button"
              onClick={() => setSubTab('fixed')}
              className="shrink-0 whitespace-nowrap text-xs font-bold text-amber-800 underline dark:text-amber-300"
            >
              مشاهده و پرداخت
            </button>
          )}
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
        <button
          type="button"
          onClick={() => {
            setSubTab('variable');
            setShowForm(false);
          }}
          className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors ${
            subTab === 'variable'
              ? 'bg-[var(--app-accent)] text-white'
              : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-[#1E293B] dark:text-slate-300 dark:hover:bg-[#1A2436]'
          }`}
        >
          خروجی‌های متغیر ({variableExpenses.length.toLocaleString('fa-IR')})
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab('fixed');
            setShowForm(false);
          }}
          className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors ${
            subTab === 'fixed'
              ? 'bg-[var(--app-accent)] text-white'
              : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-[#1E293B] dark:text-slate-300 dark:hover:bg-[#1A2436]'
          }`}
        >
          اقساط و خروجی‌های ثابت ({fixedCommitments.length.toLocaleString('fa-IR')})
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab('income');
            setShowForm(false);
          }}
          className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors ${
            subTab === 'income'
              ? 'bg-[var(--app-accent)] text-white'
              : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-[#1E293B] dark:text-slate-300 dark:hover:bg-[#1A2436]'
          }`}
        >
          ورودی‌ها و درآمدها ({incomes.length.toLocaleString('fa-IR')})
        </button>
      </div>

      {/* Dynamic Add / Edit Form */}
      {showForm && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#334155] dark:bg-[#1E293B]">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {subTab === 'income'
                ? editingIncome
                  ? 'ویرایش درآمد'
                  : 'ثبت ورودی (درآمد) جدید'
                : subTab === 'fixed'
                ? editingFixed
                  ? 'ویرایش تعهد ثابت'
                  : 'ثبت قسط یا تعهد ثابت ماهانه'
                : editingVar
                ? 'ویرایش هزینه غیرثابت'
                : 'ثبت هزینه غیرثابت جدید'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setShowForm(false);
              }}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
            >
              {formError}
            </div>
          )}

          {subTab === 'income' && (
            <form onSubmit={submitIncome} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  منبع درآمد *
                </label>
                <input
                  type="text"
                  value={incSource}
                  onChange={(e) => setIncSource(e.target.value)}
                  placeholder="مثلاً: حقوق، پروژه، کمک‌هزینه"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  مبلغ (تومان) *
                </label>
                <input
                  type="number"
                  min={1000}
                  value={incAmount}
                  onChange={(e) => setIncAmount(e.target.value)}
                  placeholder="مثلاً: 15000000"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  تاریخ ({formatJalaliDate(incDate)})
                </label>
                <input
                  type="date"
                  value={incDate}
                  onChange={(e) => setIncDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  توضیحات
                </label>
                <input
                  type="text"
                  value={incDesc}
                  onChange={(e) => setIncDesc(e.target.value)}
                  placeholder="توضیحات اختیاری..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 md:col-span-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  {editingIncome ? 'ذخیره تغییرات' : 'ثبت درآمد'}
                </button>
              </div>
            </form>
          )}

          {subTab === 'fixed' && (
            <form onSubmit={submitFixed} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  عنوان تعهد / قسط *
                </label>
                <input
                  type="text"
                  value={fixTitle}
                  onChange={(e) => setFixTitle(e.target.value)}
                  placeholder="مثلاً: قسط وام مسکن، اجاره، اینترنت"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  مبلغ ماهانه (تومان) *
                </label>
                <input
                  type="number"
                  min={1000}
                  value={fixAmount}
                  onChange={(e) => setFixAmount(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  روز سررسید در ماه شمسی (۱ تا ۳۱)
                </label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={fixDueDay}
                  onChange={(e) => setFixDueDay(Number(e.target.value))}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  دسته‌بندی
                </label>
                <select
                  value={fixCategory}
                  onChange={(e) => setFixCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                >
                  {FIXED_COMMITMENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  وضعیت دوره جاری
                </label>
                <select
                  value={fixStatus}
                  onChange={(e) => setFixStatus(e.target.value as 'paid' | 'pending')}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                >
                  <option value="pending">در انتظار پرداخت</option>
                  <option value="paid">پرداخت‌شده</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  یادداشت (اختیاری)
                </label>
                <input
                  type="text"
                  value={fixNotes}
                  onChange={(e) => setFixNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 md:col-span-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#334155] dark:text-slate-300 dark:hover:bg-[#1A2436]"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[var(--app-accent)] px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
                >
                  {editingFixed ? 'ذخیره تغییرات' : 'ثبت تعهد ثابت'}
                </button>
              </div>
            </form>
          )}

          {subTab === 'variable' && (
            <form onSubmit={submitVariable} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  عنوان هزینه *
                </label>
                <input
                  type="text"
                  value={varTitle}
                  onChange={(e) => setVarTitle(e.target.value)}
                  placeholder="مثلاً: خرید سوپرمارکت، اسنپ، کتاب"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  مبلغ (تومان) *
                </label>
                <input
                  type="number"
                  min={1000}
                  value={varAmount}
                  onChange={(e) => setVarAmount(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  تاریخ ({formatJalaliDate(varDate)})
                </label>
                <input
                  type="date"
                  value={varDate}
                  onChange={(e) => setVarDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  دسته‌بندی موضوعی
                </label>
                <select
                  value={varCategory}
                  onChange={(e) => setVarCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  نوع هزینه *
                </label>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setVarNecessity('essential')}
                    className={`rounded-lg border py-2 text-xs font-bold transition-colors ${
                      varNecessity === 'essential'
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white'
                        : 'border-[#E2E8F0] bg-white text-slate-700 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200'
                    }`}
                  >
                    ضروری
                  </button>
                  <button
                    type="button"
                    onClick={() => setVarNecessity('discretionary')}
                    className={`rounded-lg border py-2 text-xs font-bold transition-colors ${
                      varNecessity === 'discretionary'
                        ? 'border-amber-600 bg-amber-600 text-white'
                        : 'border-[#E2E8F0] bg-white text-slate-700 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200'
                    }`}
                  >
                    اختیاری
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  توضیحات (اختیاری)
                </label>
                <input
                  type="text"
                  value={varDesc}
                  onChange={(e) => setVarDesc(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 md:col-span-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#334155] dark:text-slate-300 dark:hover:bg-[#1A2436]"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[var(--app-accent)] px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
                >
                  {editingVar ? 'ذخیره تغییرات' : 'ثبت هزینه'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 1: VARIABLE EXPENSES */}
      {subTab === 'variable' && (
        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-3.5 md:flex-row md:items-center dark:border-[#334155] dark:bg-[#1E293B]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'همه هزینه‌ها' },
                  { id: 'essential', label: 'فقط ضروری' },
                  { id: 'discretionary', label: 'فقط اختیاری' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setNecessityFilter(opt.id)}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    necessityFilter === opt.id
                      ? 'bg-[var(--app-accent)] text-white'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1A2436]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] px-3 py-1.5 text-xs text-slate-700 focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200"
              >
                <option value="all">همه دسته‌بندی‌ها</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="جستجو..."
                  className="w-48 rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] py-1.5 pr-8 pl-3 text-xs text-slate-900 focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]">
            {filteredVariable.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                هزینه‌ای با این مشخصات ثبت نشده است.
              </div>
            ) : (
              <table className="w-full text-right text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F1F5F9]/80 text-xs font-semibold text-slate-600 dark:border-[#334155] dark:bg-[#1A2436] dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">عنوان هزینه</th>
                    <th className="px-4 py-3">دسته‌بندی</th>
                    <th className="px-4 py-3">نوع</th>
                    <th className="px-4 py-3">تاریخ</th>
                    <th className="px-4 py-3 text-left">مبلغ</th>
                    <th className="px-4 py-3 text-left">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#334155]">
                  {filteredVariable.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-50/70 dark:hover:bg-[#1A2436]/60">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {exp.title}
                        </div>
                        {exp.description && (
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {exp.description}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {exp.category}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        <span
                          className={
                            exp.necessity === 'essential'
                              ? 'text-blue-700 dark:text-blue-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {exp.necessity === 'essential' ? 'ضروری' : 'اختیاری'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {formatJalaliDate(exp.date)}
                      </td>
                      <td className="px-4 py-3 text-left font-bold text-slate-900 tabular-nums dark:text-white">
                        {formatCurrency(exp.amount)}
                      </td>
                      <td className="px-4 py-3 text-left">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditVar(exp)}
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white"
                            aria-label="ویرایش"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteVariable(exp.id)}
                            className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                            aria-label="حذف"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: FIXED COMMITMENTS & INSTALLMENT REMINDERS */}
      {subTab === 'fixed' && (
        <div className="overflow-x-auto rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]">
          {fixedCommitments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              قسط یا تعهد ثابتی ثبت نشده است.
            </div>
          ) : (
            <table className="w-full text-right text-sm">
              <thead className="border-b border-[#E2E8F0] bg-[#F1F5F9]/80 text-xs font-semibold text-slate-600 dark:border-[#334155] dark:bg-[#1A2436] dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">عنوان تعهد / قسط</th>
                  <th className="px-4 py-3">دسته‌بندی</th>
                  <th className="px-4 py-3">سررسید ماهانه</th>
                  <th className="px-4 py-3">وضعیت و یادآور</th>
                  <th className="px-4 py-3 text-left">مبلغ</th>
                  <th className="px-4 py-3 text-left">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#334155]">
                {fixedCommitments.map((item) => {
                  const alert = getCommitmentAlertState(item, today);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-[#1A2436]/60">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {item.title}
                        </div>
                        {item.notes && (
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {item.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {item.category}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 tabular-nums dark:text-slate-300">
                        روز {item.dueDay.toLocaleString('fa-IR')} هر ماه
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        <span
                          className={
                            alert.severity === 'paid'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : alert.severity === 'overdue'
                              ? 'text-rose-600 dark:text-rose-400'
                              : alert.severity === 'due_today' || alert.severity === 'due_soon'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-400'
                          }
                        >
                          {alert.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-left font-bold text-slate-900 tabular-nums dark:text-white">
                        {formatCurrency(item.amount)}
                      </td>
                      <td className="px-4 py-3 text-left">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onToggleFixedPaid(item.id)}
                            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                              item.status === 'paid'
                                ? 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300'
                                : 'bg-emerald-600 text-white hover:bg-emerald-700'
                            }`}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {item.status === 'paid' ? 'لغو پرداخت' : 'ثبت پرداخت'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditFixed(item)}
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white"
                            aria-label="ویرایش"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteFixed(item.id)}
                            className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                            aria-label="حذف"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 3: INCOMES */}
      {subTab === 'income' && (
        <div className="overflow-x-auto rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]">
          {incomes.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              هنوز درآمدی ثبت نشده است.
            </div>
          ) : (
            <table className="w-full text-right text-sm">
              <thead className="border-b border-[#E2E8F0] bg-[#F1F5F9]/80 text-xs font-semibold text-slate-600 dark:border-[#334155] dark:bg-[#1A2436] dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">منبع درآمد</th>
                  <th className="px-4 py-3">توضیحات</th>
                  <th className="px-4 py-3">تاریخ</th>
                  <th className="px-4 py-3 text-left">مبلغ</th>
                  <th className="px-4 py-3 text-left">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#334155]">
                {sortedIncomes.map((inc) => (
                    <tr key={inc.id} className="hover:bg-slate-50/70 dark:hover:bg-[#1A2436]/60">
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                        {inc.source}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {inc.description || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {formatJalaliDate(inc.date)}
                      </td>
                      <td className="px-4 py-3 text-left font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                        {formatCurrency(inc.amount)}
                      </td>
                      <td className="px-4 py-3 text-left">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditIncome(inc)}
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white"
                            aria-label="ویرایش"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteIncome(inc.id)}
                            className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                            aria-label="حذف"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
