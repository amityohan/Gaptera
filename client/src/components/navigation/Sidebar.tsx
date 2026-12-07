import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Link, NavLink } from 'react-router';
import { GapteraLogo } from '../../assets/GapteraLogo';
import { ACCENT_STYLES } from '../../utils/accentStyles';
import { NAV_ITEMS } from './navigationConfig';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const LEARNING_STATES = [
  { label: 'Understood', dotClass: 'bg-mint' },
  { label: 'Partial', dotClass: 'bg-amber' },
  { label: 'Gaps', dotClass: 'bg-coral' },
] as const;

export function Sidebar({ collapsed, onToggleCollapse }: SidebarProps) {
  return (
    <aside
      className={`hidden lg:flex lg:flex-col lg:shrink-0 border-r border-border-subtle bg-sidebar transition-[width,background-color] duration-200 ease-out ${
        collapsed ? 'lg:w-[78px]' : 'lg:w-64'
      }`}
    >
      <div
        className={`flex h-16 items-center border-b border-border-subtle ${
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <Link
          to="/"
          aria-label="Go to Dashboard"
          className="min-w-0 rounded-lg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
        >
          <GapteraLogo compact={collapsed} />
        </Link>
        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            aria-expanded="true"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface hover:text-text-primary cursor-pointer"
          >
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {collapsed && (
        <div className="flex justify-center border-b border-border-subtle py-2.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            aria-expanded="false"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface hover:text-text-primary cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <nav aria-label="Primary" className="flex-1 space-y-1.5 p-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const accent = ACCENT_STYLES[item.accent];
          const tourId =
            item.path === '/'
              ? 'nav-dashboard'
              : `nav-${item.path.replace(/^\//, '')}`;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              data-tour-id={tourId}
              aria-label={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 rounded-[var(--radius-sm)] border px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                  collapsed ? 'justify-center px-2' : ''
                } ${
                  isActive
                    ? `${accent.border} ${accent.softBg} text-text-primary shadow-2xs`
                    : 'border-transparent text-text-secondary hover:bg-surface/80 hover:text-text-primary'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && !collapsed && (
                    <span
                      className={`absolute left-1.5 h-5 w-1 rounded-full ${accent.solidBg}`}
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                      isActive
                        ? accent.inkText
                        : 'text-text-muted group-hover:text-text-primary'
                    } ${isActive && !collapsed ? 'ml-1.5' : ''}`}
                    aria-hidden="true"
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-border-subtle p-3">
        {collapsed ? (
          <div className="flex flex-col items-center gap-1.5 py-1">
            {LEARNING_STATES.map((state) => (
              <span
                key={state.label}
                className={`h-2 w-2 rounded-full ${state.dotClass}`}
                aria-hidden="true"
              />
            ))}
          </div>
        ) : (
          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-surface p-3">
            <p className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">
              Mastery Key
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {LEARNING_STATES.map((state) => (
                <span
                  key={state.label}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-text-secondary"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${state.dotClass}`}
                    aria-hidden="true"
                  />
                  {state.label}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
