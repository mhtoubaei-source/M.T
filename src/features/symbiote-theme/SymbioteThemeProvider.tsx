import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { SymbioteEngine } from './symbioteEngine';
import { SymbioteOrigin, SymbioteThemeMode } from './types';

export const SYMBIOTE_THEME_STORAGE_KEY = 'symbiote_theme_mode';

function applyThemeToDocument(theme: SymbioteThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
    root.style.colorScheme = 'dark';
  } else {
    root.classList.remove('dark');
    root.style.colorScheme = 'light';
  }

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dark' ? '#0F172A' : '#6d28d9');
  }
}

export function readStoredSymbioteTheme(storageKey = SYMBIOTE_THEME_STORAGE_KEY): SymbioteThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw === 'dark' || raw === 'light') return raw;
    if (raw && raw.startsWith('{')) {
      const parsed = JSON.parse(raw) as { theme?: unknown };
      if (parsed.theme === 'dark') return 'dark';
    }
  } catch {
    // Ignore storage read errors safely
  }
  return 'light';
}

export interface SymbioteThemeContextValue {
  /** Currently committed DOM theme */
  theme: SymbioteThemeMode;
  /** Target theme (updates immediately when user clicks, even during animation) */
  targetTheme: SymbioteThemeMode;
  /** Whether the Symbiote canvas transition is currently animating */
  isAnimating: boolean;
  /** Switch theme with Symbiote animation originating from `origin` */
  setTheme: (next: SymbioteThemeMode, origin?: SymbioteOrigin) => void;
  /** Toggle between light and dark based on current targetTheme (supports mid-flight reversal) */
  toggleTheme: (origin?: SymbioteOrigin) => void;
}

const SymbioteThemeContext = createContext<SymbioteThemeContextValue | null>(null);

export interface SymbioteThemeProviderProps {
  children: React.ReactNode;
  /** Optional controlled theme prop when integrated with an existing app settings store */
  theme?: SymbioteThemeMode;
  /** Optional callback fired when the animation commits the new theme to the DOM */
  onThemeCommit?: (next: SymbioteThemeMode) => void;
  /** Standalone localStorage key (used when uncontrolled, or mirrored alongside external store) */
  storageKey?: string;
  /** Animation expand/retract duration in ms */
  durationMs?: number;
}

export const SymbioteThemeProvider: React.FC<SymbioteThemeProviderProps> = ({
  children,
  theme: controlledTheme,
  onThemeCommit,
  storageKey = SYMBIOTE_THEME_STORAGE_KEY,
  durationMs,
}) => {
  const isControlled = controlledTheme !== undefined;
  const [internalTheme, setInternalTheme] = useState<SymbioteThemeMode>(() =>
    controlledTheme ?? readStoredSymbioteTheme(storageKey)
  );
  const currentTheme: SymbioteThemeMode = isControlled ? controlledTheme : internalTheme;

  const [targetTheme, setTargetTheme] = useState<SymbioteThemeMode>(currentTheme);
  const [isAnimating, setIsAnimating] = useState(false);

  const targetThemeRef = useRef<SymbioteThemeMode>(currentTheme);
  const currentThemeRef = useRef<SymbioteThemeMode>(currentTheme);
  const onThemeCommitRef = useRef(onThemeCommit);
  const engineRef = useRef<SymbioteEngine | null>(null);

  currentThemeRef.current = currentTheme;
  onThemeCommitRef.current = onThemeCommit;

  const persistThemeMirror = useCallback(
    (next: SymbioteThemeMode) => {
      if (typeof window === 'undefined') return;
      try {
        window.localStorage.setItem(storageKey, next);
      } catch {
        // Ignore quota / privacy mode failures cleanly
      }
    },
    [storageKey]
  );

  // Initialize SymbioteEngine once
  useEffect(() => {
    const engine = new SymbioteEngine(
      {
        onCommitTheme: (committed) => {
          applyThemeToDocument(committed);
          currentThemeRef.current = committed;
          persistThemeMirror(committed);
          if (!isControlled) {
            setInternalTheme(committed);
          }
          onThemeCommitRef.current?.(committed);
        },
        onTransitionStateChange: (animating, activeTarget) => {
          setIsAnimating(animating);
          targetThemeRef.current = activeTarget;
          setTargetTheme(activeTarget);
        },
      },
      durationMs ? { durationMs } : undefined
    );

    engineRef.current = engine;
    engine.mount(currentThemeRef.current);
    applyThemeToDocument(currentThemeRef.current);
    persistThemeMirror(currentThemeRef.current);

    return () => {
      engine.unmount();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep DOM and idle engine synchronized if theme changes externally
  useEffect(() => {
    applyThemeToDocument(currentTheme);
    persistThemeMirror(currentTheme);
    if (!engineRef.current?.isAnimating()) {
      targetThemeRef.current = currentTheme;
      setTargetTheme(currentTheme);
      engineRef.current?.syncExternalTheme(currentTheme);
    }
  }, [currentTheme, persistThemeMirror]);

  const setTheme = useCallback(
    (next: SymbioteThemeMode, origin?: SymbioteOrigin) => {
      // Allow reversing even if clicked rapidly while mid-flight
      if (next === targetThemeRef.current && !engineRef.current?.isAnimating()) {
        return;
      }
      targetThemeRef.current = next;
      setTargetTheme(next);
      if (engineRef.current) {
        engineRef.current.trigger(next, origin);
      } else {
        applyThemeToDocument(next);
        persistThemeMirror(next);
        if (!isControlled) {
          setInternalTheme(next);
        }
        onThemeCommitRef.current?.(next);
      }
    },
    [isControlled, persistThemeMirror]
  );

  const toggleTheme = useCallback(
    (origin?: SymbioteOrigin) => {
      // Flip targetTheme (NOT committed DOM theme) so mid-flight clicks ALWAYS reverse direction!
      const next: SymbioteThemeMode = targetThemeRef.current === 'dark' ? 'light' : 'dark';
      setTheme(next, origin);
    },
    [setTheme]
  );

  const contextValue = useMemo<SymbioteThemeContextValue>(
    () => ({
      theme: currentTheme,
      targetTheme,
      isAnimating,
      setTheme,
      toggleTheme,
    }),
    [currentTheme, targetTheme, isAnimating, setTheme, toggleTheme]
  );

  return (
    <SymbioteThemeContext.Provider value={contextValue}>
      {children}
    </SymbioteThemeContext.Provider>
  );
};

export function useSymbioteTheme(): SymbioteThemeContextValue {
  const ctx = useContext(SymbioteThemeContext);
  if (!ctx) {
    throw new Error('useSymbioteTheme must be used inside a SymbioteThemeProvider');
  }
  return ctx;
}

/** Safe optional variant so components remain SSR-testable standalone without a Provider wrapper */
export function useOptionalSymbioteTheme(): SymbioteThemeContextValue | null {
  return useContext(SymbioteThemeContext);
}

/** Helper to compute exact viewport center coordinates from any interactive DOM element */
export function getElementOrigin(el: Element | null | undefined): SymbioteOrigin | undefined {
  if (!el || typeof el.getBoundingClientRect !== 'function') return undefined;
  const rect = el.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}
