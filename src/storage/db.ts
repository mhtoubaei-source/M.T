import { createEmptyDatabase, createSampleDatabase, DEFAULT_DOMAINS } from '../data/mockData';
import { AppDatabase } from '../types';

const STORAGE_KEY = 'nazmyar_app_db_v1';
const THEME_KEY = 'nazmyar_theme_v1';

export function loadDatabase(): AppDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const sample = createSampleDatabase();
      saveDatabase(sample);
      return sample;
    }
    const parsed = JSON.parse(raw) as Partial<AppDatabase>;
    return {
      version: parsed.version ?? 1,
      hasSampleData: Boolean(parsed.hasSampleData),
      domains: Array.isArray(parsed.domains) && parsed.domains.length > 0 ? parsed.domains : [...DEFAULT_DOMAINS],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      blocks: Array.isArray(parsed.blocks) ? parsed.blocks : [],
      incomes: Array.isArray(parsed.incomes) ? parsed.incomes : [],
      fixedCommitments: Array.isArray(parsed.fixedCommitments) ? parsed.fixedCommitments : [],
      variableExpenses: Array.isArray(parsed.variableExpenses) ? parsed.variableExpenses : [],
    };
  } catch {
    return createSampleDatabase();
  }
}

export function saveDatabase(db: AppDatabase): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function resetToEmptyDatabase(): AppDatabase {
  const empty = createEmptyDatabase();
  saveDatabase(empty);
  return empty;
}

export function resetToSampleDatabase(): AppDatabase {
  const sample = createSampleDatabase();
  saveDatabase(sample);
  return sample;
}

export function loadThemePreference(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}
