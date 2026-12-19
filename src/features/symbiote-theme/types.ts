export type SymbioteThemeMode = 'light' | 'dark';

export interface SymbioteOrigin {
  x: number;
  y: number;
}

export interface SymbioteTransitionRequest {
  target: SymbioteThemeMode;
  origin?: SymbioteOrigin;
}

export interface SymbioteEngineCallbacks {
  onCommitTheme: (theme: SymbioteThemeMode) => void;
  onTransitionStateChange?: (isAnimating: boolean, targetTheme: SymbioteThemeMode) => void;
}

export interface SymbioteEngineOptions {
  /** Base duration for full expand / retract animation in milliseconds */
  durationMs?: number;
  /** Duration of the smooth veil dissolve once Dark Mode is committed underneath */
  revealFadeMs?: number;
  /** Core abyssal symbiote ink color */
  inkColor?: string;
  /** Secondary edge tint matching the target dark canvas */
  edgeTintColor?: string;
  /** Specular wet highlight tint */
  highlightColor?: string;
}
