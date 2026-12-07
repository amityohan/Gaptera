import { ArrowRight, Check, Pause, Sparkles, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import type { GuideCardModel } from './actionGuideSteps';

interface ContextualGuidePopoverProps {
  step: GuideCardModel;
  onPrimaryAction: (
    kind: NonNullable<GuideCardModel['primaryAction']>['kind'],
  ) => void;
  onPause: () => void;
  onSkip: () => void;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

type Placement = 'right' | 'left' | 'bottom' | 'top' | 'floating';

const GAP = 14;
const VIEWPORT_PAD = 12;
const HIGHLIGHT_PAD = 5;

function findVisibleTarget(
  selectors: string[],
): { el: HTMLElement; selector: string } | null {
  for (const selector of selectors) {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    if (
      rect.width > 0 &&
      rect.height > 0 &&
      style.display !== 'none' &&
      style.visibility !== 'hidden'
    ) {
      return { el, selector };
    }
  }
  return null;
}

export default function ContextualGuidePopover({
  step,
  onPrimaryAction,
  onPause,
  onSkip,
}: ContextualGuidePopoverProps) {
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [matchedSelector, setMatchedSelector] = useState<string | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const popoverRef = useRef<HTMLDivElement>(null);

  const measureTarget = useCallback(
    (allowScroll: boolean) => {
      if (step.targetSelectors.length === 0) {
        setTargetRect(null);
        setMatchedSelector(null);
        return;
      }
      const found = findVisibleTarget(step.targetSelectors);
      if (!found) {
        setTargetRect(null);
        setMatchedSelector(null);
        return;
      }
      const { el, selector } = found;
      setMatchedSelector(selector);

      if (allowScroll) {
        const rect = el.getBoundingClientRect();
        const inView =
          rect.top >= 68 && rect.bottom <= window.innerHeight - 40;
        if (!inView) {
          const reducedMotion = window.matchMedia?.(
            '(prefers-reduced-motion: reduce)',
          ).matches;
          el.scrollIntoView({
            behavior: reducedMotion ? 'auto' : 'smooth',
            block: 'center',
            inline: 'nearest',
          });
        }
      }

      const rect = el.getBoundingClientRect();
      setTargetRect({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      });
    },
    [step.targetSelectors],
  );

  useLayoutEffect(() => {
    let cancelled = false;
    let rafId = 0;

    const run = (scroll: boolean) => {
      if (!cancelled) measureTarget(scroll);
    };

    run(true);
    const t1 = window.setTimeout(() => run(true), 120);
    const t2 = window.setTimeout(() => run(false), 420);

    const observer = new MutationObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => run(false));
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const onViewportChange = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      run(false);
    };
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);

    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [measureTarget, step.id]);

  // Escape pauses the contextual guide without blocking the app
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (step.primaryAction?.kind === 'dismiss_complete') {
          onPrimaryAction('dismiss_complete');
        } else {
          onPause();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onPause, onPrimaryAction, step.primaryAction?.kind]);

  if (typeof document === 'undefined') return null;

  const popoverW = Math.min(304, viewport.width - VIEWPORT_PAD * 2);
  const popoverH = popoverRef.current?.offsetHeight || 195;

  let placement: Placement = 'floating';
  let top = viewport.height - popoverH - 20;
  let left = viewport.width - popoverW - 20;
  let arrowOffset = 24;

  if (targetRect) {
    const spaceRight = viewport.width - (targetRect.left + targetRect.width);
    const spaceLeft = targetRect.left;
    const spaceBottom = viewport.height - (targetRect.top + targetRect.height);
    const spaceTop = targetRect.top;

    // Prefer right for narrow sidebar items, otherwise below/above/left so target is NEVER obstructed
    if (
      targetRect.width < 290 &&
      spaceRight >= popoverW + GAP + VIEWPORT_PAD
    ) {
      placement = 'right';
      left = targetRect.left + targetRect.width + GAP;
      top = targetRect.top + targetRect.height / 2 - popoverH / 2;
    } else if (spaceBottom >= popoverH + GAP + VIEWPORT_PAD) {
      placement = 'bottom';
      top = targetRect.top + targetRect.height + GAP;
      left = targetRect.left + targetRect.width / 2 - popoverW / 2;
    } else if (spaceTop >= popoverH + GAP + VIEWPORT_PAD) {
      placement = 'top';
      top = targetRect.top - popoverH - GAP;
      left = targetRect.left + targetRect.width / 2 - popoverW / 2;
    } else if (spaceLeft >= popoverW + GAP + VIEWPORT_PAD) {
      placement = 'left';
      left = targetRect.left - popoverW - GAP;
      top = targetRect.top + targetRect.height / 2 - popoverH / 2;
    } else if (spaceRight >= popoverW + GAP + VIEWPORT_PAD) {
      placement = 'right';
      left = targetRect.left + targetRect.width + GAP;
      top = targetRect.top + targetRect.height / 2 - popoverH / 2;
    } else {
      placement = 'floating';
      top = viewport.height - popoverH - VIEWPORT_PAD;
      left = viewport.width / 2 - popoverW / 2;
    }

    left = Math.max(
      VIEWPORT_PAD,
      Math.min(left, viewport.width - popoverW - VIEWPORT_PAD),
    );
    top = Math.max(
      VIEWPORT_PAD,
      Math.min(top, viewport.height - popoverH - VIEWPORT_PAD),
    );

    if (placement === 'bottom' || placement === 'top') {
      const targetCenterX = targetRect.left + targetRect.width / 2;
      arrowOffset = Math.max(
        20,
        Math.min(targetCenterX - left, popoverW - 20),
      );
    } else if (placement === 'left' || placement === 'right') {
      const targetCenterY = targetRect.top + targetRect.height / 2;
      arrowOffset = Math.max(
        20,
        Math.min(targetCenterY - top, popoverH - 20),
      );
    }
  }

  const popoverStyle: CSSProperties = {
    top: `${top}px`,
    left: `${left}px`,
    width: `${popoverW}px`,
    boxShadow: 'var(--theme-card-shadow-elevated)',
  };

  const activeVariant =
    matchedSelector && step.variantBySelector
      ? step.variantBySelector[matchedSelector]
      : undefined;
  const displayTitle = activeVariant?.title ?? step.title;
  const displayDescription = activeVariant?.description ?? step.description;
  const displayActionHint = activeVariant?.actionHint ?? step.actionHint;

  return createPortal(
    <>
      {/* Non-blocking target outline & soft lavender glow (never intercepts clicks!) */}
      {targetRect && (
        <div
          aria-hidden="true"
          data-tour-highlight={step.id}
          style={{
            top: `${Math.max(2, targetRect.top - HIGHLIGHT_PAD)}px`,
            left: `${Math.max(2, targetRect.left - HIGHLIGHT_PAD)}px`,
            width: `${targetRect.width + HIGHLIGHT_PAD * 2}px`,
            height: `${targetRect.height + HIGHLIGHT_PAD * 2}px`,
          }}
          className="pointer-events-none fixed z-40 rounded-[12px] border-2 border-violet shadow-[0_0_0_4px_rgba(116,100,232,0.22)] transition-all duration-200 motion-reduce:transition-none"
        />
      )}

      {/* Compact Floating Contextual Popover */}
      <div
        ref={popoverRef}
        role="dialog"
        aria-modal="false"
        aria-live="polite"
        aria-labelledby="contextual-guide-title"
        aria-describedby="contextual-guide-desc"
        data-tour-popover={step.id}
        style={popoverStyle}
        className="fixed z-50 rounded-[var(--radius-md)] border border-violet-border bg-surface p-4 text-text-primary transition-[top,left] duration-200 motion-reduce:transition-none"
      >
        {/* Directional Arrow pointing toward the anchored element */}
        {placement === 'right' && (
          <span
            aria-hidden="true"
            style={{ top: `${arrowOffset - 6}px` }}
            className="pointer-events-none absolute -left-[7px] h-3 w-3 rotate-45 border-b border-l border-violet-border bg-surface"
          />
        )}
        {placement === 'left' && (
          <span
            aria-hidden="true"
            style={{ top: `${arrowOffset - 6}px` }}
            className="pointer-events-none absolute -right-[7px] h-3 w-3 rotate-45 border-t border-r border-violet-border bg-surface"
          />
        )}
        {placement === 'bottom' && (
          <span
            aria-hidden="true"
            style={{ left: `${arrowOffset - 6}px` }}
            className="pointer-events-none absolute -top-[7px] h-3 w-3 rotate-45 border-t border-l border-violet-border bg-surface"
          />
        )}
        {placement === 'top' && (
          <span
            aria-hidden="true"
            style={{ left: `${arrowOffset - 6}px` }}
            className="pointer-events-none absolute -bottom-[7px] h-3 w-3 rotate-45 border-r border-b border-violet-border bg-surface"
          />
        )}

        {/* Header row: step badge + pause/close */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-violet-ink uppercase">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>
              {step.primaryAction?.kind === 'dismiss_complete'
                ? 'Guide complete'
                : `Step ${step.stageNumber} of ${step.totalStages}`}
            </span>
          </div>

          {step.primaryAction?.kind !== 'dismiss_complete' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onPause}
                aria-label="Pause walkthrough"
                title="Pause walkthrough"
                className="rounded p-1 text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary cursor-pointer"
              >
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onSkip}
                aria-label="Skip walkthrough"
                title="Skip walkthrough"
                className="-mr-1 rounded p-1 text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Title & concise action instruction */}
        <h3
          id="contextual-guide-title"
          className="font-display mt-1.5 text-sm font-bold tracking-tight text-text-primary"
        >
          {displayTitle}
        </h3>
        <p
          id="contextual-guide-desc"
          className="mt-1 text-xs leading-relaxed text-text-secondary"
        >
          {displayDescription}
        </p>

        {/* Knowledge-gap legend for evaluation feedback step */}
        {step.highlights && step.highlights.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {step.highlights.map((item) => (
              <Badge key={item.label} tone={item.tone}>
                {item.label}
              </Badge>
            ))}
          </div>
        )}

        {/* Compact 5-step progress indicator */}
        <div
          aria-hidden="true"
          className="mt-3 flex items-center gap-1"
        >
          {Array.from({ length: step.totalStages }, (_, idx) => {
            const active = idx < step.stageNumber;
            return (
              <span
                key={idx}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  active ? 'bg-violet' : 'bg-surface-subtle'
                }`}
              />
            );
          })}
        </div>

        {/* Footer: action hint or explicit Continue/Finish button */}
        <div className="mt-3 flex items-center justify-between gap-2">
          {step.primaryAction ? (
            <>
              {step.primaryAction.kind !== 'dismiss_complete' ? (
                <button
                  type="button"
                  onClick={onSkip}
                  className="text-[11px] font-medium text-text-muted transition-colors hover:text-text-primary cursor-pointer"
                >
                  Skip
                </button>
              ) : (
                <span />
              )}
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => onPrimaryAction(step.primaryAction!.kind)}
              >
                {step.primaryAction.kind === 'dismiss_complete' ||
                step.primaryAction.kind === 'finish_guide' ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{step.primaryAction.label}</span>
              </Button>
            </>
          ) : (
            <>
              <span className="text-[11px] font-medium text-text-muted">
                {displayActionHint ?? 'Complete the highlighted action'}
              </span>
              <button
                type="button"
                onClick={onPause}
                className="shrink-0 text-[11px] font-semibold text-violet-ink hover:underline cursor-pointer"
              >
                Pause
              </button>
            </>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}
