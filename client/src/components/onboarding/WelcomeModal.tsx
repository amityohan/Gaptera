import {
  Brain,
  CalendarClock,
  Compass,
  MessageSquareText,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../ui/Button';

interface WelcomeModalProps {
  onStartTour: () => void;
  onSkip: () => void;
}

const TECHNIQUES = [
  {
    title: 'Active Recall',
    description: 'Retrieve ideas from memory instead of passively rereading.',
    icon: Brain,
    accent: 'bg-surface-mint text-mint-ink border-mint-border',
  },
  {
    title: 'Feynman Technique',
    description: 'Explain concepts in your own words to uncover blind spots.',
    icon: MessageSquareText,
    accent: 'bg-surface-amber text-amber-ink border-amber-border',
  },
  {
    title: 'Memory Palace',
    description: 'Anchor concepts to objects inside interactive 3D rooms.',
    icon: Compass,
    accent: 'bg-surface-violet text-violet-ink border-violet-border',
  },
  {
    title: 'Spaced Repetition',
    description: 'Revisit concepts right before you would forget them.',
    icon: CalendarClock,
    accent: 'bg-surface-blue text-blue-ink border-blue-border',
  },
] as const;

export default function WelcomeModal({
  onStartTour,
  onSkip,
}: WelcomeModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    dialogRef.current
      ?.querySelector<HTMLButtonElement>('[data-welcome-primary]')
      ?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [onSkip]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onSkip();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-modal-title"
        aria-describedby="welcome-modal-description"
        style={{ boxShadow: 'var(--theme-card-shadow-elevated)' }}
        className="relative w-full max-w-xl overflow-hidden rounded-[var(--radius-lg)] border border-violet-border bg-surface text-text-primary"
      >
        {/* Soft branded top header band */}
        <div className="border-b border-border-subtle bg-hero px-6 pt-6 pb-5 sm:px-7">
          <div className="flex items-start justify-between gap-4">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-violet-border bg-surface-violet px-3 py-1 text-xs font-semibold text-violet-ink">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Active Learning Studio</span>
            </div>
            <button
              type="button"
              onClick={onSkip}
              aria-label="Close welcome dialog"
              className="-mr-1 -mt-1 rounded-lg p-1.5 text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <h2
            id="welcome-modal-title"
            className="font-display mt-3 text-2xl font-extrabold tracking-tight text-text-primary sm:text-[1.7rem]"
          >
            Welcome to Gaptera!
          </h2>
          <p
            id="welcome-modal-description"
            className="mt-1.5 text-sm leading-relaxed text-text-secondary"
          >
            Move beyond passive studying. Understand what you learn, discover
            your knowledge gaps and remember concepts for longer.
          </p>
        </div>

        {/* Four core learning techniques */}
        <div className="px-6 py-5 sm:px-7">
          <div className="grid gap-3 sm:grid-cols-2">
            {TECHNIQUES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3 rounded-[var(--radius-md)] border border-border-subtle bg-canvas/70 p-3.5"
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border ${item.accent}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-bold text-text-primary">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-text-secondary">
                      {item.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Actions */}
          <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={onSkip}
              className="w-full sm:w-auto"
            >
              Skip for now
            </Button>
            <Button
              data-welcome-primary
              type="button"
              variant="primary"
              onClick={onStartTour}
              className="w-full sm:w-auto"
            >
              Take a quick tour
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
