import React from 'react';
import { getElementOrigin, useOptionalSymbioteTheme } from './SymbioteThemeProvider';
import { SymbioteThemeMode } from './types';

export interface SymbioteThemeToggleProps {
  /** Optional fallback theme/handler for isolated rendering outside SymbioteThemeProvider */
  theme?: SymbioteThemeMode;
  onToggle?: () => void;
  className?: string;
  ariaLabel?: string;
}

export const SymbioteThemeToggle: React.FC<SymbioteThemeToggleProps> = React.memo(({
  theme: fallbackTheme = 'light',
  onToggle: fallbackOnToggle,
  className = '',
  ariaLabel = 'تغییر حالت تاریک و روشن',
}) => {
  const symbiote = useOptionalSymbioteTheme();
  const displayTheme: SymbioteThemeMode = symbiote ? symbiote.targetTheme : fallbackTheme;
  const isDark = displayTheme === 'dark';
  const isAnimating = Boolean(symbiote?.isAnimating);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const origin = getElementOrigin(e.currentTarget);
    if (symbiote) {
      symbiote.toggleTheme(origin);
    } else {
      fallbackOnToggle?.();
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      data-theme={displayTheme}
      data-animating={isAnimating ? 'true' : 'false'}
      aria-label={ariaLabel}
      aria-pressed={isDark}
      title={isDark ? 'بازگشت به حالت روشن' : 'تغییر به حالت تاریک'}
      className={`symbiote-toggle-btn ${className}`.trim()}
    >
      <span className="symbiote-toggle-ring" aria-hidden="true" />
      <span className="symbiote-toggle-icon" aria-hidden="true">
        {isDark ? (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2" />
            <path d="M12 20v2" />
            <path d="m4.93 4.93 1.41 1.41" />
            <path d="m17.66 17.66 1.41 1.41" />
            <path d="M2 12h2" />
            <path d="M20 12h2" />
            <path d="m6.34 17.66-1.41 1.41" />
            <path d="m19.07 4.93-1.41 1.41" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
          </svg>
        )}
      </span>
    </button>
  );
});
