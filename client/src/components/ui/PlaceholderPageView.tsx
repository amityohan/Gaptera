import type { LucideIcon } from 'lucide-react';
import type { AccentKey } from '../../types/dashboard';
import { ACCENT_STYLES } from '../../utils/accentStyles';
import { Badge } from './Badge';
import { Card } from './Card';

interface PlaceholderPageViewProps {
  title: string;
  description: string;
  icon: LucideIcon;
  accent: AccentKey;
  highlights: string[];
}

export function PlaceholderPageView({
  title,
  description,
  icon: Icon,
  accent,
  highlights,
}: PlaceholderPageViewProps) {
  const accentStyle = ACCENT_STYLES[accent];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            {title}
          </h1>
          <p className="mt-1.5 max-w-[60ch] text-sm text-text-secondary">
            {description}
          </p>
        </div>
        <Badge tone={accent} className="self-start sm:self-auto">
          Upcoming Workspace
        </Badge>
      </div>

      <Card
        style={{ boxShadow: 'var(--theme-card-shadow-elevated)' }}
        className={`relative overflow-hidden p-6 sm:p-8 ${accentStyle.border} ${accentStyle.surfaceBg}`}
      >
        <div
          className="bg-dot-pattern pointer-events-none absolute inset-0 opacity-35"
          aria-hidden="true"
        />

        {/* Decorative connected-node exploration motif */}
        <svg
          aria-hidden="true"
          viewBox="0 0 180 120"
          className="pointer-events-none absolute top-4 right-4 hidden h-28 w-44 opacity-80 md:block"
          fill="none"
        >
          <path
            d="M28 84 C 64 52, 92 44, 134 32 M78 62 L 122 88"
            stroke="var(--theme-border-strong)"
            strokeWidth="1.75"
            strokeDasharray="4 4"
          />
          <circle
            cx="28"
            cy="84"
            r="8"
            fill="var(--theme-surface)"
            stroke="var(--palette-mint)"
            strokeWidth="2"
          />
          <circle
            cx="78"
            cy="62"
            r="10"
            fill="var(--theme-surface)"
            stroke={accentStyle.cssVar}
            strokeWidth="2.5"
          />
          <circle
            cx="134"
            cy="32"
            r="7"
            fill="var(--theme-surface)"
            stroke="var(--palette-amber)"
            strokeWidth="2"
          />
          <circle
            cx="122"
            cy="88"
            r="6"
            fill="var(--theme-surface)"
            stroke="var(--palette-coral)"
            strokeWidth="2"
          />
        </svg>

        <div className="relative flex flex-col items-start gap-5 sm:flex-row sm:items-center">
          <div
            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border bg-surface shadow-xs ${accentStyle.border} ${accentStyle.inkText}`}
          >
            <Icon className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold text-text-primary">
              {title} workspace coming soon
            </h2>
            <p className="mt-1 max-w-[60ch] text-sm leading-relaxed text-text-secondary">
              This route is connected to Gaptera&apos;s colourful theme system
              and navigation shell. Interactive workflows for this area will
              arrive in upcoming phases.
            </p>
          </div>
        </div>

        <ul className="relative mt-6 grid grid-cols-1 gap-3 border-t border-border-subtle pt-6 sm:grid-cols-3">
          {highlights.map((item) => (
            <li
              key={item}
              className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-border-subtle bg-surface px-4 py-3 text-xs font-semibold text-text-primary shadow-2xs"
            >
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${accentStyle.solidBg}`}
                aria-hidden="true"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
