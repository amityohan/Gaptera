import { useCallback, useEffect, useState } from 'react';

export type ThemeScheme = 'light' | 'dark';

const STORAGE_KEY = 'color-scheme';

function getSystemScheme(): ThemeScheme {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function readStoredScheme(): ThemeScheme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function syncMetaColorScheme(stored: ThemeScheme | null): void {
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  if (meta) {
    meta.content = stored ?? 'light dark';
  }
}

export function useTheme() {
  const [storedTheme, setStoredTheme] = useState<ThemeScheme | null>(() =>
    readStoredScheme(),
  );
  const [systemTheme, setSystemTheme] = useState<ThemeScheme>(() =>
    getSystemScheme(),
  );

  const resolvedTheme: ThemeScheme = storedTheme ?? systemTheme;

  useEffect(() => {
    syncMetaColorScheme(storedTheme);
  }, [storedTheme]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'dark' : 'light');
    };

    const handleStorageChange = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      const next =
        event.newValue === 'light' || event.newValue === 'dark'
          ? event.newValue
          : null;
      setStoredTheme(next);
    };

    mediaQuery.addEventListener('change', handleMediaChange);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      mediaQuery.removeEventListener('change', handleMediaChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const toggleTheme = useCallback(() => {
    const currentSystem = getSystemScheme();
    const currentResolved = readStoredScheme() ?? currentSystem;
    const target: ThemeScheme = currentResolved === 'dark' ? 'light' : 'dark';

    if (target === currentSystem) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage restrictions; still apply scheme to meta.
      }
      setStoredTheme(null);
      syncMetaColorScheme(null);
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, target);
      } catch {
        // Ignore storage restrictions; still apply scheme to meta.
      }
      setStoredTheme(target);
      syncMetaColorScheme(target);
    }
  }, []);

  return {
    resolvedTheme,
    isOverride: storedTheme !== null,
    toggleTheme,
  };
}
