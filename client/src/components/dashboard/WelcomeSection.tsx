import { Play, Sparkles, Upload } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useAuth } from '../../hooks/useAuth';
import { getFirstName } from '../../utils/userDisplay';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

export function WelcomeSection() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const firstName = getFirstName(user?.name);
  const greeting = firstName ? `Welcome back, ${firstName}` : 'Welcome back';

  return (
    <Card
      style={{ boxShadow: 'var(--theme-card-shadow-elevated)' }}
      className="relative overflow-hidden border-violet-border bg-surface-violet p-6 sm:p-8"
    >
      {/* Subtle spatial dot grid backdrop */}
      <div
        className="bg-dot-pattern pointer-events-none absolute inset-0 opacity-45"
        aria-hidden="true"
      />

      <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
        <div className="max-w-[60ch] lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-border bg-surface/90 px-3 py-1 text-xs font-semibold text-violet-ink shadow-2xs">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Active Recall · Feynman Method · Spatial Memory</span>
          </div>

          <h1
            className="font-display mt-4 font-extrabold tracking-tight text-text-primary"
            style={{ fontSize: 'clamp(1.75rem, 1.35rem + 1.5vw, 2.4rem)' }}
          >
            {greeting}
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-text-secondary sm:text-base">
            You have{' '}
            <span className="font-semibold text-coral-ink">
              9 knowledge gaps
            </span>{' '}
            mapped across 4 subjects. Strengthen weak links with a Feynman
            recall check or explore your spatial Memory Palace.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button variant="primary">
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>Start Learning</span>
            </Button>
            <Button variant="secondary" onClick={() => navigate('/materials')}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Upload Material</span>
            </Button>
          </div>
        </div>

        {/* Knowledge Exploration Illustration */}
        <div className="relative lg:col-span-5">
          <div className="relative overflow-hidden rounded-[var(--radius-md)] border border-violet-border bg-surface/95 p-4 shadow-sm">
            <svg
              aria-hidden="true"
              viewBox="0 0 340 190"
              className="h-44 w-full"
              fill="none"
            >
              {/* Soft background zones */}
              <circle
                cx="86"
                cy="95"
                r="54"
                fill="var(--palette-mint-soft)"
              />
              <circle
                cx="252"
                cy="68"
                r="46"
                fill="var(--palette-coral-soft)"
              />
              <circle
                cx="216"
                cy="142"
                r="38"
                fill="var(--palette-amber-soft)"
              />

              {/* Connected concept pathways */}
              <path
                d="M78 96 C 122 62, 146 60, 174 88"
                stroke="var(--palette-mint)"
                strokeWidth="2.2"
              />
              <path
                d="M174 88 C 206 72, 224 68, 254 68"
                stroke="var(--palette-coral)"
                strokeWidth="2.2"
                strokeDasharray="5 4"
              />
              <path
                d="M174 88 C 194 118, 202 132, 222 142"
                stroke="var(--palette-amber)"
                strokeWidth="2"
              />
              <path
                d="M78 96 C 110 138, 160 156, 222 142"
                stroke="var(--palette-blue)"
                strokeWidth="1.75"
                strokeDasharray="4 4"
              />

              {/* Hub & satellite nodes */}
              <circle
                cx="174"
                cy="88"
                r="16"
                fill="var(--theme-surface)"
                stroke="var(--palette-violet)"
                strokeWidth="3"
              />
              <circle cx="174" cy="88" r="6" fill="var(--palette-violet)" />

              <circle
                cx="78"
                cy="96"
                r="12"
                fill="var(--theme-surface)"
                stroke="var(--palette-mint)"
                strokeWidth="2.5"
              />
              <circle cx="78" cy="96" r="4.5" fill="var(--palette-mint)" />

              <circle
                cx="254"
                cy="68"
                r="13"
                fill="var(--theme-surface)"
                stroke="var(--palette-coral)"
                strokeWidth="2.5"
              />
              <circle cx="254" cy="68" r="4.5" fill="var(--palette-coral)" />

              <circle
                cx="222"
                cy="142"
                r="11"
                fill="var(--theme-surface)"
                stroke="var(--palette-amber)"
                strokeWidth="2.5"
              />
              <circle cx="222" cy="142" r="4" fill="var(--palette-amber)" />

              <circle cx="122" cy="46" r="4" fill="var(--palette-blue)" />
              <circle cx="292" cy="128" r="4" fill="var(--palette-violet)" />
            </svg>

            {/* Floating concept callout chips */}
            <div className="animate-float-slow absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-mint-border bg-surface-mint px-2.5 py-1 text-[11px] font-semibold text-mint-ink shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-mint" aria-hidden="true" />
              <span>Raft Consensus</span>
            </div>

            <div className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full border border-coral-border bg-surface-coral px-2.5 py-1 text-[11px] font-semibold text-coral-ink shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-coral" aria-hidden="true" />
              <span>LTP Gap Flagged</span>
            </div>

            <div className="absolute right-4 bottom-3 inline-flex items-center gap-1.5 rounded-full border border-amber-border bg-surface-amber px-2.5 py-1 text-[11px] font-semibold text-amber-ink shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-amber" aria-hidden="true" />
              <span>SVD Intuition</span>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
