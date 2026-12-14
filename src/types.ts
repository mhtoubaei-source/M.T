export type NavTab =
  | 'overview'
  | 'tasks'
  | 'schedule'
  | 'monitor'
  | 'assistant'
  | 'finance'
  | 'reports'
  | 'settings';

export type TaskPriority = 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type TaskMilestoneStatus = 'not_started' | 'in_progress' | 'completed';
export type TaskTimeLogSource = 'manual' | 'daily_block';
export type CardThrowState = 'pending' | 'done' | 'missed';
export type ExpenseNecessity = 'essential' | 'discretionary';
export type CommitmentStatus = 'paid' | 'pending';
export type ReportTimeframe = 'daily' | 'weekly' | 'monthly' | 'yearly';

export type FontChoice = 'vazirmatn' | 'ibm_plex' | 'noto_naskh' | 'system';
export type TextSizeChoice = 'small' | 'medium' | 'large';
export type DensityChoice = 'compact' | 'standard' | 'relaxed';
export type AccentChoice = 'violet' | 'blue' | 'emerald' | 'indigo' | 'amber';
export type LayoutModeChoice = 'auto' | 'compact' | 'wide';

export interface AppSettings {
  theme: 'light' | 'dark';
  fontFamily: FontChoice;
  textSize: TextSizeChoice;
  density: DensityChoice;
  accent: AccentChoice;
  activeIconColor: string;
  layoutMode: LayoutModeChoice;
  customDurationPresets: number[];
  customMissReasons: string[];
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'light',
  fontFamily: 'vazirmatn',
  textSize: 'medium',
  density: 'standard',
  accent: 'violet',
  activeIconColor: '#6d28d9',
  layoutMode: 'auto',
  customDurationPresets: [],
  customMissReasons: [],
};

export interface DomainCategory {
  id: string;
  name: string;
  color: 'blue' | 'amber' | 'emerald' | 'violet' | 'rose' | 'slate';
  isDefault?: boolean;
}

export interface TaskMilestone {
  id: string;
  title: string;
  description?: string;
  order: number;
  targetDate?: string; // YYYY-MM-DD
  status: TaskMilestoneStatus;
  completedAt?: string; // YYYY-MM-DD
  notes?: string;
}

export interface TaskTimeLog {
  id: string;
  taskId: string;
  milestoneId?: string;
  linkedBlockId?: string;
  source: TaskTimeLogSource;
  date: string; // YYYY-MM-DD
  title: string;
  startTime: string; // HH:MM (00:00 .. 23:59)
  endTime: string; // HH:MM (00:00 .. 24:00)
  durationMinutes: number;
  notes?: string;
  createdAt?: string; // YYYY-MM-DD
}

export interface TaskItem {
  id: string;
  title: string;
  domainId: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string; // YYYY-MM-DD
  deliverable: string;
  notes?: string;
  createdAt: string;
  dailyTargetMinutes?: number;
  milestones?: TaskMilestone[];
  timeLogs?: TaskTimeLog[];
}

export type ExecutionOutcome = 'done' | 'incomplete' | 'missed' | 'replaced';

export interface DailyBlock {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  domainId: string;
  startTime: string; // HH:MM (24h: 00:00 .. 23:59)
  endTime: string; // HH:MM (24h: 00:00 .. 23:59)
  targetMinutes: number;
  isUnplanned: boolean;
  linkedTaskId?: string;
  deliverableNote?: string;
  state: CardThrowState;
  actualMinutes?: number;
  focusScore?: number; // 1 to 5
  missReasonTag?: string;
  missReasons?: string[];
  missReasonText?: string;
  resolvedAt?: string;
  isDistinctive?: boolean;
  // Enhanced Performance & Actual Execution Tracking
  outcome?: ExecutionOutcome;
  actualTitle?: string;
  actualStartTime?: string; // HH:MM
  actualEndTime?: string; // HH:MM
  replacementBlockId?: string;
  rescheduleCandidate?: boolean;
}

export interface IncomeEntry {
  id: string;
  source: string;
  amount: number; // Toman
  date: string; // YYYY-MM-DD
  description: string;
}

export interface FixedCommitment {
  id: string;
  title: string;
  amount: number; // Toman
  dueDay: number; // 1..31 (Jalali day of month)
  category: string;
  status: CommitmentStatus;
  lastPaidDate?: string; // YYYY-MM-DD
  notes?: string;
}

export interface VariableExpense {
  id: string;
  title: string;
  amount: number; // Toman
  date: string; // YYYY-MM-DD
  category: string;
  necessity: ExpenseNecessity;
  description?: string;
}

export interface AppDatabase {
  version: number;
  hasSampleData: boolean;
  domains: DomainCategory[];
  tasks: TaskItem[];
  taskTimeLogs?: TaskTimeLog[];
  blocks: DailyBlock[];
  incomes: IncomeEntry[];
  fixedCommitments: FixedCommitment[];
  variableExpenses: VariableExpense[];
}

export const EXPENSE_CATEGORIES = [
  'خوراک و نوشیدنی',
  'حمل‌ونقل',
  'درمان و سلامت',
  'آموزش و کتاب',
  'تفریح و فراغت',
  'خانه و خرید روزمره',
  'پوشاک',
  'سایر',
] as const;

export const FIXED_COMMITMENT_CATEGORIES = [
  'اجاره و مسکن',
  'قسط و وام',
  'قبوض و اینترنت',
  'اشتراک و سرویس',
  'شهریه و تعهدات',
  'سایر',
] as const;

export const DURATION_PRESETS = [
  { minutes: 10, label: '۱۰ دقیقه' },
  { minutes: 20, label: '۲۰ دقیقه' },
  { minutes: 30, label: '۳۰ دقیقه' },
  { minutes: 40, label: '۴۰ دقیقه' },
  { minutes: 50, label: '۵۰ دقیقه' },
  { minutes: 60, label: '۱ ساعت' },
] as const;

export const MISS_REASON_TAGS = [
  'تداخل برنامه',
  'خستگی',
  'اولویت فوری',
  'تغییر شرایط',
  'طولانی شدن کار قبلی',
] as const;
