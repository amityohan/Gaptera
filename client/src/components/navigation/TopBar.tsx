import { Bell, ChevronRight, LogOut, Menu } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useAuth } from '../../hooks/useAuth';
import type { RouteMeta } from '../../types/navigation';
import { ACCENT_STYLES } from '../../utils/accentStyles';
import { getUserInitials } from '../../utils/userDisplay';
import { ThemeToggle } from './ThemeToggle';

interface TopBarProps {
  routeMeta: RouteMeta;
  mobileMenuOpen: boolean;
  drawerId: string;
  onOpenMobileMenu: () => void;
}

export function TopBar({
  routeMeta,
  mobileMenuOpen,
  drawerId,
  onOpenMobileMenu,
}: TopBarProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const accent = ACCENT_STYLES[routeMeta.accent];

  const displayName = user?.name ?? 'Learner';
  const initials = getUserInitials(user?.name);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border-subtle bg-canvas/90 px-4 backdrop-blur-md transition-colors duration-200 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          data-tour-id="mobile-menu-trigger"
          aria-label="Open navigation menu"
          aria-expanded={mobileMenuOpen}
          aria-controls={drawerId}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border-subtle bg-surface text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary lg:hidden cursor-pointer"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-text-muted">
            <span className="font-medium">Gaptera</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5 truncate font-semibold text-text-primary">
              <span
                className={`h-2 w-2 rounded-full ${accent.solidBg}`}
                aria-hidden="true"
              />
              {routeMeta.breadcrumb}
            </span>
          </div>
          <p className="font-display truncate text-sm font-semibold text-text-primary sm:hidden">
            {routeMeta.title}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        <ThemeToggle />

        <button
          type="button"
          aria-label="Notifications"
          className="relative flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-border-subtle bg-surface text-text-secondary transition-colors hover:border-border-strong hover:bg-surface-elevated hover:text-text-primary cursor-pointer"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          <span
            className="absolute top-2 right-2 h-2 w-2 rounded-full bg-coral ring-2 ring-surface"
            aria-hidden="true"
          />
        </button>

        <div
          className="flex items-center gap-2 rounded-full border border-border-subtle bg-surface py-1 pr-1.5 pl-1.5 sm:pr-3"
          aria-label={`Signed in as ${displayName}`}
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-soft text-xs font-bold text-violet-ink">
            {initials}
          </div>
          <span className="hidden text-xs font-medium text-text-primary sm:inline">
            {displayName}
          </span>
        </div>

        <button
          type="button"
          onClick={() => void handleLogout()}
          aria-label="Log out"
          className="flex h-9 items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-2.5 text-xs font-medium text-text-secondary transition-colors hover:border-coral-border hover:bg-surface-coral hover:text-coral-ink cursor-pointer"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span className="hidden md:inline">Log out</span>
        </button>
      </div>
    </header>
  );
}
