export interface SWStateSnapshot {
  needRefresh: boolean;
  offlineReady: boolean;
  swError: string | null;
  chunkLoadError: string | null;
  applyUpdate: (() => Promise<void>) | null;
}

type SWListener = (snapshot: SWStateSnapshot) => void;

const CHUNK_RECOVERY_STORAGE_KEY = 'nazmyar_chunk_reload_ts';
const WINDOW_NAME_TOKEN_PREFIX = 'nazmyar_cr=';
const WINDOW_NAME_SEPARATOR = ';';
const CHUNK_RECOVERY_COOLDOWN_MS = 60_000;

let state: SWStateSnapshot = {
  needRefresh: false,
  offlineReady: false,
  swError: null,
  chunkLoadError: null,
  applyUpdate: null,
};

let activeRegistration: ServiceWorkerRegistration | undefined;
let reloadInitiated = false;
let lastChunkRecoveryAttemptAt = 0;
const listeners = new Set<SWListener>();

function emit(): void {
  const snapshot = { ...state };
  listeners.forEach((listener) => listener(snapshot));
}

export function subscribeSWState(listener: SWListener): () => void {
  listeners.add(listener);
  listener({ ...state });
  return () => {
    listeners.delete(listener);
  };
}

export function setSWUpdateAvailable(applyUpdate: () => Promise<void>): void {
  const safeApply = async () => {
    try {
      await applyUpdate();
    } catch (err) {
      setSWRegistrationError(err);
    }
  };
  state = {
    ...state,
    needRefresh: true,
    swError: null,
    applyUpdate: safeApply,
  };
  emit();
}

export function setSWOfflineReady(): void {
  state = {
    ...state,
    offlineReady: true,
  };
  emit();
}

export function setSWRegistrationError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error ?? 'خطای ثبت Service Worker');
  state = {
    ...state,
    swError: message,
  };
  emit();
}

export function setChunkLoadError(message: string | null): void {
  state = {
    ...state,
    chunkLoadError: message,
  };
  emit();
}

export function clearChunkLoadError(): void {
  if (state.chunkLoadError === null) return;
  state = {
    ...state,
    chunkLoadError: null,
  };
  emit();
}

export function setSWRegistration(reg: ServiceWorkerRegistration | undefined): void {
  activeRegistration = reg;
}

export async function checkForSWUpdate(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await activeRegistration?.update();
  } catch {
    // Non-fatal: app keeps working offline/with current version
  }
}

function readWindowNameCooldownTimestamp(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const rawName = typeof window.name === 'string' ? window.name : '';
    if (!rawName) return 0;
    const parts = rawName.split(WINDOW_NAME_SEPARATOR);
    for (const part of parts) {
      if (part.startsWith(WINDOW_NAME_TOKEN_PREFIX)) {
        const ts = Number(part.slice(WINDOW_NAME_TOKEN_PREFIX.length));
        if (Number.isFinite(ts) && ts > 0) return ts;
      }
    }
  } catch {
    // Ignore restricted window.name access
  }
  return 0;
}

function writeWindowNameCooldownTimestamp(now: number): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const rawName = typeof window.name === 'string' ? window.name : '';
    const keptParts = rawName
      ? rawName
          .split(WINDOW_NAME_SEPARATOR)
          .filter((part) => part && !part.startsWith(WINDOW_NAME_TOKEN_PREFIX))
      : [];
    keptParts.push(`${WINDOW_NAME_TOKEN_PREFIX}${now}`);
    window.name = keptParts.join(WINDOW_NAME_SEPARATOR);
    return true;
  } catch {
    return false;
  }
}

export function triggerControlledReload(): void {
  if (typeof window === 'undefined' || reloadInitiated) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  reloadInitiated = true;
  if (typeof window.location?.reload === 'function') {
    window.location.reload();
  }
}

/**
 * Multi-layer anti-reload-loop recovery for stale lazy chunks:
 * 1. Never runs during SSR or when offline (`navigator.onLine === false`).
 * 2. Enforces single-attempt per page lifecycle via `reloadInitiated` & in-memory timestamp.
 * 3. Enforces 60s cross-reload cooldown via `sessionStorage` when available.
 * 4. Falls back to `window.name` timestamp marker (never `localStorage`) if `sessionStorage` throws/is disabled.
 */
export function attemptStaleChunkRecovery(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  const now = Date.now();
  if (reloadInitiated) return false;
  if (lastChunkRecoveryAttemptAt > 0 && now - lastChunkRecoveryAttemptAt < CHUNK_RECOVERY_COOLDOWN_MS) {
    return false;
  }

  let sessionStorageWorking = false;
  try {
    const storage = window.sessionStorage;
    if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function') {
      const rawLast = storage.getItem(CHUNK_RECOVERY_STORAGE_KEY);
      const lastTs = rawLast ? Number(rawLast) : 0;
      if (Number.isFinite(lastTs) && lastTs > 0 && now - lastTs < CHUNK_RECOVERY_COOLDOWN_MS) {
        return false;
      }
      storage.setItem(CHUNK_RECOVERY_STORAGE_KEY, String(now));
      sessionStorageWorking = true;
    }
  } catch {
    sessionStorageWorking = false;
  }

  if (!sessionStorageWorking) {
    const fallbackTs = readWindowNameCooldownTimestamp();
    if (fallbackTs > 0 && now - fallbackTs < CHUNK_RECOVERY_COOLDOWN_MS) {
      return false;
    }
    writeWindowNameCooldownTimestamp(now);
  }

  lastChunkRecoveryAttemptAt = now;
  triggerControlledReload();
  return true;
}

export interface PreloadErrorEventLike {
  preventDefault?: () => void;
  payload?: unknown;
}

/**
 * Controlled handler for `vite:preloadError`.
 * Always prevents uncontrolled propagation via `event.preventDefault()`,
 * attempts single safe recovery when online, and surfaces a clear message
 * when recovery is blocked (offline or cooldown active).
 */
export function handleVitePreloadError(event?: PreloadErrorEventLike | null): boolean {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }

  const recovered = attemptStaleChunkRecovery();
  if (!recovered) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    setChunkLoadError(
      offline
        ? 'در حالت آفلاین بارگذاری یکی از بخش‌های برنامه کامل نشد. داده‌های شما سالم هستند؛ پس از اتصال یا بازگشت به صفحه قبل دوباره تلاش کنید.'
        : 'بارگذاری به‌روزرسانی بخش با خطا مواجه شد و برای جلوگیری از بارگذاری مکرر، بازخوانی خودکار متوقف شد. لطفاً با دکمه «تلاش مجدد» ادامه دهید.'
    );
  } else {
    clearChunkLoadError();
  }
  return recovered;
}

export function resetChunkRecoveryGuardsForTests(): void {
  reloadInitiated = false;
  lastChunkRecoveryAttemptAt = 0;
  state = {
    ...state,
    chunkLoadError: null,
  };
}
