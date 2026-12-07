import { ArrowRight, Eye, EyeOff, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { LearningDashboardResponse } from '../../types/learning';
import {
  getMascotDialogue,
  resolveMascotState,
  type MascotDialogue,
} from './mascotBehaviour';
import { MASCOT_NAME, MASCOT_STORAGE_KEYS } from './mascotConfig';
import { StudyMascotVisual } from './StudyMascotVisual';

export interface StudyMascotProps {
  data: LearningDashboardResponse | null;
  isLoading: boolean;
  hasError: boolean;
}

function readHiddenPreference(): boolean {
  try {
    return localStorage.getItem(MASCOT_STORAGE_KEYS.hiddenPreference) === 'true';
  } catch {
    return false;
  }
}

function writeHiddenPreference(hidden: boolean): void {
  try {
    localStorage.setItem(
      MASCOT_STORAGE_KEYS.hiddenPreference,
      hidden ? 'true' : 'false',
    );
  } catch {
    // Ignore storage restrictions
  }
}

function consumeInitialGreetingFlag(): boolean {
  try {
    if (sessionStorage.getItem(MASCOT_STORAGE_KEYS.lastGreetedSession) === '1') {
      return false;
    }
    sessionStorage.setItem(MASCOT_STORAGE_KEYS.lastGreetedSession, '1');
    return true;
  } catch {
    return false;
  }
}

function detectNewlyCompletedSession(
  completedCount: number | undefined,
): boolean {
  if (typeof completedCount !== 'number') return false;
  try {
    const raw = sessionStorage.getItem(
      MASCOT_STORAGE_KEYS.lastObservedCompletedCount,
    );
    sessionStorage.setItem(
      MASCOT_STORAGE_KEYS.lastObservedCompletedCount,
      String(completedCount),
    );
    if (raw === null) {
      // First dashboard visit in this browser session: record baseline without replaying historical celebrations
      return false;
    }
    const previous = Number.parseInt(raw, 10);
    return Number.isFinite(previous) && completedCount > previous;
  } catch {
    return false;
  }
}

const BUBBLE_TONE_CLASSES: Record<MascotDialogue['tone'], string> = {
  violet: 'border-violet-border bg-surface text-text-primary',
  amber: 'border-amber-border bg-surface text-text-primary',
  mint: 'border-mint-border bg-surface text-text-primary',
  blue: 'border-blue-border bg-surface text-text-primary',
};

const LABEL_TONE_CLASSES: Record<MascotDialogue['tone'], string> = {
  violet: 'text-violet-ink',
  amber: 'text-amber-ink',
  mint: 'text-mint-ink',
  blue: 'text-blue-ink',
};

export function StudyMascot({ data, isLoading, hasError }: StudyMascotProps) {
  const [isHidden, setIsHidden] = useState<boolean>(() => readHiddenPreference());
  const [showGreeting, setShowGreeting] = useState<boolean>(() =>
    consumeInitialGreetingFlag(),
  );
  const [celebrating, setCelebrating] = useState<boolean>(false);
  const [bubbleDismissed, setBubbleDismissed] = useState<boolean>(false);
  const [variantIndex, setVariantIndex] = useState<number>(0);

  const lastCheckedCompletedRef = useRef<number | null>(null);

  // Detect newly completed learning sessions once actual dashboard data arrives
  useEffect(() => {
    if (isLoading || hasError || !data) return;
    const count = data.summary.completedSessionsCount;
    if (lastCheckedCompletedRef.current === count) return;
    lastCheckedCompletedRef.current = count;

    if (detectNewlyCompletedSession(count)) {
      setCelebrating(true);
      setBubbleDismissed(false);
    }
  }, [data, isLoading, hasError]);

  const behaviourState = useMemo(
    () =>
      resolveMascotState({
        data,
        isLoading,
        hasError,
        hasNewlyCompletedSession: celebrating,
        showInitialGreeting: showGreeting,
      }),
    [data, isLoading, hasError, celebrating, showGreeting],
  );

  const dialogue = useMemo(
    () => getMascotDialogue(behaviourState, data, variantIndex),
    [behaviourState, data, variantIndex],
  );

  const handleToggleVisibility = () => {
    const next = !isHidden;
    setIsHidden(next);
    writeHiddenPreference(next);
  };

  const handleInteract = () => {
    if (showGreeting) {
      setShowGreeting(false);
      setBubbleDismissed(false);
      setVariantIndex(0);
      return;
    }
    if (celebrating) {
      setCelebrating(false);
      setBubbleDismissed(false);
      setVariantIndex(0);
      return;
    }
    if (bubbleDismissed) {
      setBubbleDismissed(false);
      return;
    }
    setVariantIndex((prev) => prev + 1);
  };

  const handleDismissBubble = () => {
    setBubbleDismissed(true);
    if (showGreeting) setShowGreeting(false);
    if (celebrating) setCelebrating(false);
  };

  if (isHidden) {
    return (
      <div className="flex shrink-0 items-center justify-end">
        <button
          type="button"
          onClick={handleToggleVisibility}
          aria-label={`Show ${MASCOT_NAME}`}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-subtle bg-surface/80 px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:border-border-strong hover:bg-surface hover:text-text-primary cursor-pointer"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Show {MASCOT_NAME}</span>
        </button>
      </div>
    );
  }

  // Avoid showing misleading contextual speech bubbles while dashboard data is still loading
  const showBubble = !bubbleDismissed && !isLoading && !hasError;

  return (
    <aside
      aria-label={`${MASCOT_NAME} study companion`}
      className="flex shrink-0 flex-col items-end gap-2"
    >
      <div className="flex w-full items-end justify-end gap-3 sm:w-auto">
        {showBubble && (
          <div
            role="status"
            aria-live="polite"
            className={`relative max-w-[260px] rounded-[var(--radius-md)] border px-3.5 py-2.5 shadow-xs ${BUBBLE_TONE_CLASSES[dialogue.tone]}`}
          >
            <div className="flex items-start justify-between gap-2">
              <span
                className={`text-[11px] font-semibold tracking-wide uppercase ${LABEL_TONE_CLASSES[dialogue.tone]}`}
              >
                {dialogue.label}
              </span>
              <button
                type="button"
                onClick={handleDismissBubble}
                aria-label={`Dismiss ${MASCOT_NAME}'s message`}
                className="-mr-1 -mt-0.5 rounded p-0.5 text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-1 text-xs leading-relaxed text-text-secondary">
              {dialogue.message}
            </p>

            {dialogue.action && (
              <Link
                to={dialogue.action.to}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-violet-ink hover:underline"
              >
                <span>{dialogue.action.label}</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            )}
          </div>
        )}

        <StudyMascotVisual
          state={behaviourState}
          name={MASCOT_NAME}
          onInteract={handleInteract}
        />
      </div>

      <button
        type="button"
        onClick={handleToggleVisibility}
        aria-label={`Hide ${MASCOT_NAME}`}
        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-secondary cursor-pointer"
      >
        <EyeOff className="h-3 w-3" aria-hidden="true" />
        <span>Hide {MASCOT_NAME}</span>
      </button>
    </aside>
  );
}
