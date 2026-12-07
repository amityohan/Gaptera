import { Moon, Sun } from 'lucide-react';
import { useTheme, type ThemeScheme } from '../../hooks/useTheme';

interface ThemeToggleProps {
  defaultScheme?: ThemeScheme;
}

export function ThemeToggle({ defaultScheme = 'light' }: ThemeToggleProps) {
  const { resolvedTheme, toggleTheme } = useTheme(defaultScheme);
  const isDark = resolvedTheme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className="group flex min-h-9 items-center gap-2 rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors duration-200 hover:border-border-strong hover:bg-surface-elevated hover:text-text-primary cursor-pointer"
    >
      {isDark ? (
        <>
          <Sun
            className="h-4 w-4 text-amber transition-transform duration-200 group-hover:rotate-12"
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Light</span>
        </>
      ) : (
        <>
          <Moon
            className="h-4 w-4 text-violet transition-transform duration-200 group-hover:-rotate-12"
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Dark</span>
        </>
      )}
    </button>
  );
}
