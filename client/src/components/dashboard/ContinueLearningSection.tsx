import { ArrowRight, Clock, Layers } from 'lucide-react';
import { ACCENT_STYLES } from '../../utils/accentStyles';
import { CONTINUE_MATERIALS } from '../../utils/placeholderData';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ProgressBar } from '../ui/ProgressBar';

export function ContinueLearningSection() {
  const [featured, second, third, compact] = CONTINUE_MATERIALS;
  const paired = [second, third];

  return (
    <section aria-labelledby="continue-learning-heading" className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2
            id="continue-learning-heading"
            className="font-display text-xl font-bold tracking-tight text-text-primary"
          >
            Continue learning
          </h2>
          <p className="mt-0.5 text-xs text-text-secondary">
            Resume active recall &amp; Feynman checks across your subjects
          </p>
        </div>
        <Badge tone="blue">{CONTINUE_MATERIALS.length} active</Badge>
      </div>

      {/* Featured active module */}
      <Card
        interactive
        style={{ boxShadow: 'var(--theme-card-shadow-elevated)' }}
        className="relative overflow-hidden border-violet-border bg-surface-violet p-5 sm:p-6"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={featured.accent}>{featured.subject}</Badge>
              <Badge tone={featured.masteryAccent}>
                {featured.masteryLabel}
              </Badge>
              <span className="inline-flex items-center gap-1 text-xs text-text-muted">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{featured.lastStudied}</span>
              </span>
            </div>

            <div>
              <h3 className="font-display text-lg font-bold text-text-primary">
                {featured.title}
              </h3>
              <p className="mt-0.5 text-xs text-text-secondary">
                {featured.conceptsCount} mapped concepts · Up next: Leader
                election safety proof
              </p>
            </div>

            <ProgressBar
              value={featured.progress}
              accent={featured.accent}
              label={`${featured.title} mastery progress`}
            />
          </div>

          {/* Mini concept-cluster visual + action */}
          <div className="flex shrink-0 flex-row items-center justify-between gap-4 sm:flex-col sm:items-end">
            <svg
              aria-hidden="true"
              viewBox="0 0 88 52"
              className="h-12 w-20"
              fill="none"
            >
              <path
                d="M16 34 L44 16 L72 28 M44 16 L46 42"
                stroke="var(--palette-violet-border)"
                strokeWidth="2"
              />
              <circle cx="16" cy="34" r="5" fill="var(--palette-mint)" />
              <circle cx="44" cy="16" r="6" fill="var(--palette-violet)" />
              <circle cx="72" cy="28" r="5" fill="var(--palette-amber)" />
              <circle cx="46" cy="42" r="4" fill="var(--palette-blue)" />
            </svg>

            <Button
              variant="primary"
              size="sm"
              aria-label={`Continue ${featured.title}`}
            >
              <span>Continue</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>

      {/* Paired focus cards (Coral & Mint) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {paired.map((material) => {
          const accent = ACCENT_STYLES[material.accent];
          return (
            <Card
              key={material.id}
              interactive
              className={`flex flex-col justify-between p-5 ${accent.border} ${accent.surfaceBg}`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={material.accent}>{material.subject}</Badge>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-muted">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span>{material.lastStudied}</span>
                  </span>
                </div>

                <div>
                  <h3 className="font-display text-base font-bold leading-snug text-text-primary">
                    {material.title}
                  </h3>
                  <div className="mt-2 flex items-center gap-2">
                    <Badge tone={material.masteryAccent}>
                      {material.masteryLabel}
                    </Badge>
                    <span className="text-[11px] text-text-muted">
                      {material.conceptsCount} concepts
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-5 space-y-3">
                <ProgressBar
                  value={material.progress}
                  accent={material.accent}
                  label={`${material.title} mastery progress`}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Continue ${material.title}`}
                  className="w-full"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Compact horizontal strip (Blue) */}
      <Card
        interactive
        className="border-blue-border bg-surface-blue p-4 sm:px-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-border bg-surface text-blue-ink">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display truncate text-sm font-bold text-text-primary">
                  {compact.title}
                </h3>
                <Badge tone={compact.accent}>{compact.subject}</Badge>
              </div>
              <div className="mt-1.5 max-w-md">
                <ProgressBar
                  value={compact.progress}
                  accent={compact.accent}
                  label={`${compact.title} mastery progress`}
                />
              </div>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            aria-label={`Continue ${compact.title}`}
            className="w-full shrink-0 sm:w-auto"
          >
            <span>Continue</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </Card>
    </section>
  );
}
