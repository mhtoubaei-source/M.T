export interface SWStateSnapshot {
  needRefresh: boolean;
  offlineReady: boolean;
  swError: string | null;
  applyUpdate: (() => Promise<void>) | null;
}

type SWListener = (snapshot: SWStateSnapshot) => void;

const CHUNK_RECOVERY_STORAGE_KEY = 'nazmyar_chunk_reload_ts';
const CHUNK_RECOVERY_COOLDOWN_MS = 60_000;

let state: SWStateSnapshot = {
  needRefresh: false,
  offlineReady: false,
  swError: null,
  applyUpdate: null,
};

let activeRegistration: ServiceWorkerRegistration | undefined;
let reloadInitiated = false;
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
  state = {
    ...state,
    needRefresh: true,
    swError: null,
    applyUpdate,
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

export function triggerControlledReload(): void {
  if (typeof window === 'undefined' || reloadInitiated) return;
  reloadInitiated = true;
  if (typeof window.location?.reload === 'function') {
    window.location.reload();
  }
}

export function attemptStaleChunkRecovery(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  try {
    const now = Date.now();
    const rawLast = window.sessionStorage?.getItem(CHUNK_RECOVERY_STORAGE_KEY);
    const lastTs = rawLast ? Number(rawLast) : 0;
    if (Number.isFinite(lastTs) && lastTs > 0 && now - lastTs < CHUNK_RECOVERY_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage?.setItem(CHUNK_RECOVERY_STORAGE_KEY, String(now));
  } catch {
    // Proceed only once per page lifecycle via reloadInitiated guard
  }

  if (reloadInitiated) return false;
  triggerControlledReload();
  return true;
}
