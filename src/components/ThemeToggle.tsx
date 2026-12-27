import React, { useEffect, useState } from 'react';

const THEME_KEY = 'nearnest_theme';

function readInitialDark(): boolean {
  if (typeof window === 'undefined') return false;
  return document.documentElement.classList.contains('dark');
}

export function applyTheme(isDark: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', isDark);
  try {
    window.localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
  } catch {
    // ignore storage errors
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', isDark ? '#0b1120' : '#00355F');
  }
  window.dispatchEvent(new CustomEvent('nearnest:theme-changed', { detail: { isDark } }));
}

interface ThemeToggleProps {
  variant?: 'icon' | 'menu';
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ variant = 'icon' }) => {
  const [isDark, setIsDark] = useState<boolean>(readInitialDark);

  useEffect(() => {
    const sync = () => setIsDark(readInitialDark());
    window.addEventListener('nearnest:theme-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('nearnest:theme-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const toggle = () => {
    const next = !isDark;
    setIsDark(next);
    applyTheme(next);
  };

  if (variant === 'menu') {
    return (
      <button
        type="button"
        onClick={toggle}
        className="w-full flex items-center gap-3 px-3 py-2.5 rounded font-label text-label-md text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface cursor-pointer text-left"
      >
        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
          {isDark ? 'light_mode' : 'dark_mode'}
        </span>
        <span>{isDark ? 'Switch to light mode' : 'Switch to dark mode'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-primary hover:bg-light-surface-container-low transition-colors cursor-pointer shrink-0"
    >
      <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
        {isDark ? 'light_mode' : 'dark_mode'}
      </span>
    </button>
  );
};
