import { useState } from 'react';
import teraMascotSrc from '../../assets/tera-mascot.png';
import type { MascotBehaviourState } from './mascotBehaviour';

export interface StudyMascotVisualProps {
  /**
   * Current behaviour state from mascotBehaviour.ts.
   * Preserved on this boundary so a future rigged GLB Three.js renderer
   * can drive skeletal animation clips without changing StudyMascot or DashboardPage.
   */
  state: MascotBehaviourState;
  name: string;
  onInteract: () => void;
}

/**
 * Isolated visual renderer for Gaptera's study mascot.
 * Currently displays a transparent-background clay-3D static render of Tera.
 * Future 3D upgrade: replace this component's internals with a lazy-loaded
 * React Three Fiber <Canvas> + rigged GLB character.
 */
export function StudyMascotVisual({
  state,
  name,
  onInteract,
}: StudyMascotVisualProps) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={onInteract}
      data-mascot-state={state}
      aria-label={`Interact with ${name}, Gaptera's study mascot`}
      title={`Click ${name} for a study tip`}
      className="group relative flex shrink-0 flex-col items-center justify-end rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet cursor-pointer"
    >
      {imageFailed ? (
        <div
          aria-hidden="true"
          className="flex h-24 w-20 items-center justify-center rounded-full border border-violet-border bg-surface-violet text-lg font-bold text-violet-ink sm:h-32 sm:w-24 lg:h-40 lg:w-28"
        >
          {name[0]}
        </div>
      ) : (
        <img
          src={teraMascotSrc}
          alt={`${name}, Gaptera's study mascot`}
          loading="lazy"
          decoding="async"
          onError={() => setImageFailed(true)}
          className="relative z-10 h-28 w-auto select-none object-contain drop-shadow-[0_6px_12px_rgba(28,27,34,0.12)] transition-transform duration-200 ease-out group-hover:-translate-y-0.5 motion-reduce:transition-none sm:h-32 lg:h-40 xl:h-44"
        />
      )}

      {/* Subtle grounded shadow ellipse */}
      <span
        aria-hidden="true"
        className="pointer-events-none -mt-1.5 h-2.5 w-16 rounded-full bg-text-primary/12 blur-[3px] transition-transform duration-200 group-hover:scale-95 sm:w-20"
      />
    </button>
  );
}
