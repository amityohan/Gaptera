import { AlertCircle, BookOpen, BrainCircuit, Flame } from 'lucide-react';
import { LEARNING_STATS } from '../../utils/placeholderData';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

export function LearningOverview() {
  const materialsStat = LEARNING_STATS[0];
  const conceptsStat = LEARNING_STATS[1];
  const gapsStat = LEARNING_STATS[2];
  const streakStat = LEARNING_STATS[3];

  return (
    <section aria-labelledby="overview-heading">
      <div className="mb-4 flex items-center justify-between">
        <h2
          id="overview-heading"
          className="font-display text-sm font-bold tracking-wide text-text-secondary uppercase"
        >
          Learning overview
        </h2>
        <span className="text-xs font-medium text-text-muted">
          Snapshot · Today
        </span>
      </div>

      {/* Asymmetric bento grid for visual variety */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-12">
        {/* Concepts reviewed (Mint) — wider card with inline recall curve */}
        <Card
          interactive
          className="relative overflow-hidden border-mint-border bg-surface-mint p-5 xl:col-span-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-mint-ink">
                {conceptsStat.label}
              </p>
              <p className="font-display mt-2 text-3xl font-extrabold tracking-tight tabular-nums text-text-primary">
                {conceptsStat.value}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-mint-border bg-surface text-mint-ink shadow-2xs">
              <BrainCircuit className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          <div className="mt-4 flex items-end justify-between gap-3">
            <Badge tone="mint">{conceptsStat.detail}</Badge>
            <svg
              aria-hidden="true"
              viewBox="0 0 110 34"
              className="h-8 w-24 shrink-0"
              fill="none"
            >
              <path
                d="M4 28 C 20 26, 28 18, 44 20 C 58 22, 68 10, 84 12 C 94 13, 100 6, 106 4"
                stroke="var(--palette-mint)"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <circle cx="106" cy="4" r="3" fill="var(--palette-mint)" />
            </svg>
          </div>
        </Card>

        {/* Knowledge gaps (Coral) — node-gap visual */}
        <Card
          interactive
          className="relative overflow-hidden border-coral-border bg-surface-coral p-5 xl:col-span-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-coral-ink">
                {gapsStat.label}
              </p>
              <p className="font-display mt-2 text-3xl font-extrabold tracking-tight tabular-nums text-text-primary">
                {gapsStat.value}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-coral-border bg-surface text-coral-ink shadow-2xs">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-coral-ink">
              {gapsStat.detail}
            </span>
            <svg
              aria-hidden="true"
              viewBox="0 0 56 20"
              className="h-5 w-14 shrink-0"
              fill="none"
            >
              <circle cx="8" cy="10" r="4" fill="var(--palette-coral)" />
              <path
                d="M14 10 H 40"
                stroke="var(--palette-coral)"
                strokeWidth="2"
                strokeDasharray="3 3"
              />
              <circle
                cx="48"
                cy="10"
                r="4"
                stroke="var(--palette-coral)"
                strokeWidth="2"
              />
            </svg>
          </div>
        </Card>

        {/* Current learning streak (Amber) — 7-day rhythm strip */}
        <Card
          interactive
          className="relative overflow-hidden border-amber-border bg-surface-amber p-5 xl:col-span-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-amber-ink">
                {streakStat.label}
              </p>
              <p className="font-display mt-2 text-3xl font-extrabold tracking-tight tabular-nums text-text-primary">
                {streakStat.value}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-border bg-surface text-amber-ink shadow-2xs">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          <div className="mt-3.5 space-y-1.5">
            <div
              className="grid grid-cols-7 gap-1"
              aria-label="6 of 7 days active this week"
            >
              {(streakStat.streakDays ?? []).map((active, index) => (
                <div key={WEEKDAYS[index] + index} className="text-center">
                  <span
                    className={`block h-2 rounded-full ${
                      active ? 'bg-amber' : 'bg-surface/80 border border-amber-border'
                    }`}
                  />
                  <span className="mt-1 block text-[10px] font-semibold text-text-muted">
                    {WEEKDAYS[index]}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Card>

        {/* Materials uploaded (Blue) — compact layered card */}
        <Card
          interactive
          className="relative flex flex-col justify-between overflow-hidden border-blue-border bg-surface-blue p-5 xl:col-span-2"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-blue-ink">
              {materialsStat.label}
            </p>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-border bg-surface text-blue-ink shadow-2xs">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>

          <div className="mt-3">
            <p className="font-display text-3xl font-extrabold tracking-tight tabular-nums text-text-primary">
              {materialsStat.value}
            </p>
            <p className="mt-1 text-xs font-semibold text-blue-ink">
              {materialsStat.detail}
            </p>
          </div>
        </Card>
      </div>
    </section>
  );
}
