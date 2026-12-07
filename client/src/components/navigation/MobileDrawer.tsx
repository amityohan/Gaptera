import { LogOut, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import { GapteraLogo } from '../../assets/GapteraLogo';
import { useAuth } from '../../hooks/useAuth';
import { ACCENT_STYLES } from '../../utils/accentStyles';
import { getUserInitials } from '../../utils/userDisplay';
import { NAV_ITEMS } from './navigationConfig';

interface MobileDrawerProps {
  id: string;
  open: boolean;
  onClose: () => void;
}

export function MobileDrawer({ id, open, onClose }: MobileDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const displayName = user?.name ?? 'Learner';
  const initials = getUserInitials(user?.name);

  const handleLogout = async () => {
    onClose();
    await logout();
    navigate('/login', { replace: true });
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      id={id}
      aria-label="Navigation menu"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
      className="gaptera-drawer lg:hidden m-0 h-dvh max-h-dvh w-72 max-w-[85vw] border-0 border-r border-border-subtle bg-sidebar p-0 text-text-primary shadow-2xl"
    >
      <div className="flex h-full flex-col">
        <div className="flex h-16 items-center justify-between border-b border-border-subtle px-4">
          <Link
            to="/"
            onClick={onClose}
            aria-label="Go to Dashboard"
            className="min-w-0 rounded-lg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
          >
            <GapteraLogo />
          </Link>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label="Close navigation menu"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface hover:text-text-primary cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Mobile" className="flex-1 space-y-1.5 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const accent = ACCENT_STYLES[item.accent];
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                onClick={onClose}
                className={({ isActive }) =>
                  `relative flex items-center gap-3 rounded-[var(--radius-sm)] border px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${
                    isActive
                      ? `${accent.border} ${accent.softBg} text-text-primary`
                      : 'border-transparent text-text-secondary hover:bg-surface/80 hover:text-text-primary'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 ${
                        isActive ? accent.inkText : 'text-text-muted'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-border-subtle p-4">
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-3 py-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-soft text-xs font-bold text-violet-ink">
                {initials}
              </div>
              <span className="truncate text-xs font-semibold text-text-primary">
                {displayName}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Log out"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-coral hover:text-coral-ink cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div>
            <p className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">
              Mastery Key
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-text-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-mint" aria-hidden="true" />
                Understood
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber" aria-hidden="true" />
                Partial
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-coral" aria-hidden="true" />
                Gaps
              </span>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
