import { ArrowUpRight, Compass, MapPin } from 'lucide-react';
import { Link } from 'react-router';
import { ACCENT_STYLES } from '../../utils/accentStyles';
import { PALACE_LANDMARKS } from '../../utils/placeholderData';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';

export function MemoryPalacePreview() {
  return (
    <section aria-labelledby="memory-palace-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h2
          id="memory-palace-heading"
          className="font-display text-xl font-bold tracking-tight text-text-primary"
        >
          Memory Palace
        </h2>
        <Badge tone="mint">Spatial Atlas</Badge>
      </div>

      <Card
        style={{ boxShadow: 'var(--theme-card-shadow-elevated)' }}
        className="overflow-hidden border-mint-border"
      >
        <div className="bg-dot-pattern relative border-b border-border-subtle bg-surface-mint p-5">
          {/* Layered isometric spatial diagram */}
          <div className="relative h-56 w-full overflow-hidden rounded-[var(--radius-md)] border border-mint-border bg-surface/95 shadow-xs">
            <svg
              aria-hidden="true"
              viewBox="0 0 380 220"
              className="h-full w-full"
              fill="none"
            >
              {/* Soft ground shadows beneath floating rooms */}
              <ellipse
                cx="190"
                cy="92"
                rx="68"
                ry="16"
                fill="var(--palette-violet-soft)"
              />
              <ellipse
                cx="80"
                cy="152"
                rx="46"
                ry="12"
                fill="var(--palette-coral-soft)"
              />
              <ellipse
                cx="302"
                cy="152"
                rx="48"
                ry="12"
                fill="var(--palette-mint-soft)"
              />

              {/* Atrium central room with isometric thickness */}
              <polygon
                points="190,26 276,66 190,104 104,66"
                fill="var(--palette-violet-soft)"
                stroke="var(--palette-violet)"
                strokeWidth="1.75"
              />
              <polygon
                points="104,66 190,104 190,116 104,78"
                fill="var(--palette-violet)"
                fillOpacity="0.22"
              />
              <polygon
                points="276,66 190,104 190,116 276,78"
                fill="var(--palette-violet)"
                fillOpacity="0.12"
              />

              {/* West Wing (Coral gaps) */}
              <polygon
                points="78,108 134,134 78,160 22,134"
                fill="var(--palette-coral-soft)"
                stroke="var(--palette-coral)"
                strokeWidth="1.75"
              />
              <polygon
                points="22,134 78,160 78,170 22,144"
                fill="var(--palette-coral)"
                fillOpacity="0.25"
              />

              {/* Observatory (Mint mastered) */}
              <polygon
                points="302,108 358,134 302,160 246,134"
                fill="var(--palette-mint-soft)"
                stroke="var(--palette-mint)"
                strokeWidth="1.75"
              />
              <polygon
                points="246,134 302,160 302,170 246,144"
                fill="var(--palette-mint)"
                fillOpacity="0.24"
              />

              {/* Archive bridge (Blue) */}
              <polygon
                points="190,142 238,164 190,188 142,164"
                fill="var(--palette-blue-soft)"
                stroke="var(--palette-blue)"
                strokeWidth="1.75"
              />

              {/* Spatial exploration pathways */}
              <path
                d="M132 82 C 108 94, 96 108, 78 134"
                stroke="var(--palette-coral)"
                strokeWidth="2.2"
                strokeDasharray="5 4"
              />
              <path
                d="M248 82 C 272 94, 286 108, 302 134"
                stroke="var(--palette-mint)"
                strokeWidth="2.2"
              />
              <path
                d="M190 104 L 190 164"
                stroke="var(--palette-blue)"
                strokeWidth="2"
                strokeDasharray="4 4"
              />
              <path
                d="M238 164 C 262 162, 282 152, 302 134"
                stroke="var(--palette-amber)"
                strokeWidth="2"
              />

              {/* Landmark beacon pins */}
              <circle
                cx="190"
                cy="64"
                r="10"
                fill="var(--theme-surface)"
                stroke="var(--palette-violet)"
                strokeWidth="2.5"
              />
              <circle cx="190" cy="64" r="4" fill="var(--palette-violet)" />

              <circle
                cx="78"
                cy="134"
                r="9"
                fill="var(--theme-surface)"
                stroke="var(--palette-coral)"
                strokeWidth="2.5"
              />
              <circle cx="78" cy="134" r="3.5" fill="var(--palette-coral)" />

              <circle
                cx="302"
                cy="134"
                r="9"
                fill="var(--theme-surface)"
                stroke="var(--palette-mint)"
                strokeWidth="2.5"
              />
              <circle cx="302" cy="134" r="3.5" fill="var(--palette-mint)" />

              <circle
                cx="190"
                cy="164"
                r="8"
                fill="var(--theme-surface)"
                stroke="var(--palette-blue)"
                strokeWidth="2.2"
              />
              <circle cx="190" cy="164" r="3" fill="var(--palette-blue)" />

              <circle cx="270" cy="96" r="4" fill="var(--palette-amber)" />
            </svg>

            <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-violet-border bg-surface-violet px-2.5 py-1 text-[11px] font-semibold text-violet-ink shadow-2xs">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Atrium · 3 wings</span>
            </div>

            <div className="animate-float-slow absolute top-3 right-3 inline-flex items-center gap-1 rounded-full border border-coral-border bg-surface-coral px-2.5 py-1 text-[11px] font-semibold text-coral-ink shadow-2xs">
              <MapPin className="h-3 w-3" aria-hidden="true" />
              <span>West Wing · 9 gaps</span>
            </div>

            <div className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full border border-amber-border bg-surface-amber px-2.5 py-0.5 text-[11px] font-semibold text-amber-ink">
              <span>128 spatial anchors</span>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-text-secondary">
            Explore rooms where concepts live as spatial landmarks—spot Coral
            gaps along the route and reinforce Mint strongholds.
          </p>
        </div>

        <div className="space-y-3 bg-surface p-5">
          <ul className="space-y-2.5">
            {PALACE_LANDMARKS.map((landmark) => {
              const accent = ACCENT_STYLES[landmark.accent];
              return (
                <li
                  key={landmark.id}
                  className={`flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 py-2.5 transition-colors ${accent.border} ${accent.surfaceBg}`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${accent.solidBg}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-text-primary">
                        {landmark.name}
                      </p>
                      <p className="text-[11px] text-text-secondary">
                        {landmark.wing}
                      </p>
                    </div>
                  </div>
                  <Badge tone={landmark.accent}>{landmark.status}</Badge>
                </li>
              );
            })}
          </ul>

          <Link
            to="/memory-palace"
            className="mt-1 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-violet px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-violet-hover"
          >
            <span>Explore Memory Palace</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </Card>
    </section>
  );
}
