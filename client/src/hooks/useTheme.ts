import { useCallback, useEffect, useState } from 'react';

export type ThemeScheme = 'light' | 'dark';

const STORAGE_KEY = 'color-scheme';

function readStoredScheme(): ThemeScheme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function syncMetaColorScheme(scheme: ThemeScheme): void {
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  if (meta) {
    meta.content = scheme;
  }
}

export function useTheme(defaultScheme: ThemeScheme = 'light') {
  const [storedTheme, setStoredTheme] = useState<ThemeScheme | null>(() =>
    readStoredScheme(),
  );

  const resolvedTheme: ThemeScheme = storedTheme ?? defaultScheme;

  useEffect(() => {
    syncMetaColorScheme(resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      const next =
        event.newValue === 'light' || event.newValue === 'dark'
          ? event.newValue
          : null;
      setStoredTheme(next);
    };

    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const toggleTheme = useCallback(() => {
    const currentResolved = readStoredScheme() ?? defaultScheme;
    const target: ThemeScheme = currentResolved === 'dark' ? 'light' : 'dark';

    try {
      localStorage.setItem(STORAGE_KEY, target);
    } catch {
      // Ignore storage restrictions; still apply scheme to meta.
    }
    setStoredTheme(target);
    syncMetaColorScheme(target);
  }, [defaultScheme]);

  return {
    resolvedTheme,
    isOverride: storedTheme !== null,
    toggleTheme,
  };
}
