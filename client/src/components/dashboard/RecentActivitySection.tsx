import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import type { ActivityType } from '../../types/dashboard';
import { ACCENT_STYLES } from '../../utils/accentStyles';
import { RECENT_ACTIVITIES } from '../../utils/placeholderData';
import { Card } from '../ui/Card';

const ACTIVITY_ICONS: Record<ActivityType, LucideIcon> = {
  recall: CheckCircle2,
  gap: AlertTriangle,
  palace: Compass,
  review: Sparkles,
};

export function RecentActivitySection() {
  return (
    <section aria-labelledby="recent-activity-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h2
          id="recent-activity-heading"
          className="font-display text-xl font-bold tracking-tight text-text-primary"
        >
          Recent activity
        </h2>
        <span className="text-xs font-medium text-text-muted">Last 7 days</span>
      </div>

      <Card className="p-5">
        <ol className="relative space-y-4 before:absolute before:top-4 before:bottom-4 before:left-4 before:w-0.5 before:border-l before:border-dashed before:border-border-strong">
          {RECENT_ACTIVITIES.map((item) => {
            const Icon = ACTIVITY_ICONS[item.type];
            const accent = ACCENT_STYLES[item.accent];

            return (
              <li key={item.id} className="relative flex items-start gap-3.5">
                <div
                  className={`relative z-10 mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ring-4 ring-surface ${accent.border} ${accent.softBg} ${accent.inkText}`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>

                <div
                  className={`min-w-0 flex-1 rounded-[var(--radius-md)] border px-3.5 py-2.5 transition-colors ${accent.border} ${accent.surfaceBg}`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-text-primary">
                      {item.title}
                    </p>
                    <span className="shrink-0 text-[11px] font-semibold text-text-muted">
                      {item.timestamp}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-text-secondary">
                    {item.detail}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </Card>
    </section>
  );
}
