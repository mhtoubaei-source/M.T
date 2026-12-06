import { createEmptyDatabase, createSampleDatabase, DEFAULT_DOMAINS } from '../data/mockData';
import { AppDatabase, AppSettings, DEFAULT_APP_SETTINGS } from '../types';

const STORAGE_KEY = 'nazmyar_app_db_v1';
const SETTINGS_KEY = 'nazmyar_settings_v1';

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
      domains:
        Array.isArray(parsed.domains) && parsed.domains.length > 0
          ? parsed.domains
          : [...DEFAULT_DOMAINS],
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

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      fontFamily: parsed.fontFamily ?? DEFAULT_APP_SETTINGS.fontFamily,
      textSize: parsed.textSize ?? DEFAULT_APP_SETTINGS.textSize,
      density: parsed.density ?? DEFAULT_APP_SETTINGS.density,
      accent: parsed.accent ?? DEFAULT_APP_SETTINGS.accent,
      activeIconColor: parsed.activeIconColor ?? DEFAULT_APP_SETTINGS.activeIconColor,
      layoutMode: parsed.layoutMode ?? DEFAULT_APP_SETTINGS.layoutMode,
      customDurationPresets: Array.isArray(parsed.customDurationPresets)
        ? parsed.customDurationPresets.filter((n) => typeof n === 'number' && n > 0)
        : [],
      customMissReasons: Array.isArray(parsed.customMissReasons)
        ? parsed.customMissReasons.filter((s) => typeof s === 'string' && s.trim().length > 0)
        : [],
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export function saveAppSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}
