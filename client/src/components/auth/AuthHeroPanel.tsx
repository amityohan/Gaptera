import { RotateCcw } from 'lucide-react';
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { GapteraLogo } from '../../assets/GapteraLogo';
import { isWebGLAvailable } from '../../utils/memoryPalaceLayout';
import { AuthHeroFallback } from './AuthHeroFallback';
import type { AuthSceneHoverHint } from './AuthStudyRoomScene';

const LazyAuthStudyRoomScene = lazy(() => import('./AuthStudyRoomScene'));

class SceneErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode; fallback: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Gracefully fall back to the static illustration when WebGL fails.
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function readIsDarkTheme(): boolean {
  if (typeof window === 'undefined') return false;
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  const content = meta?.content?.trim();
  if (content === 'dark') return true;
  if (content === 'light') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

function useLiveDarkTheme(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() => readIsDarkTheme());

  useEffect(() => {
    const sync = () => setIsDark(readIsDarkTheme());

    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="color-scheme"]',
    );
    const observer = meta
      ? new MutationObserver(sync)
      : null;

    if (meta && observer) {
      observer.observe(meta, {
        attributes: true,
        attributeFilter: ['content'],
      });
    }

    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
    mediaQuery?.addEventListener('change', sync);
    window.addEventListener('storage', sync);

    return () => {
      observer?.disconnect();
      mediaQuery?.removeEventListener('change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return isDark;
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia(query).matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia(query);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    setMatches(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

const HINT_TONE_CLASSES: Record<AuthSceneHoverHint['tone'], string> = {
  violet: 'border-violet-border bg-surface/95 text-violet-ink',
  mint: 'border-mint-border bg-surface/95 text-mint-ink',
  amber: 'border-amber-border bg-surface/95 text-amber-ink',
  blue: 'border-blue-border bg-surface/95 text-blue-ink',
};

const LEARNING_TECHNIQUES = [
  { label: 'Feynman Technique', dotClass: 'bg-amber' },
  { label: 'Active Recall', dotClass: 'bg-mint' },
  { label: 'Memory Palace', dotClass: 'bg-violet' },
  { label: 'Spaced Repetition', dotClass: 'bg-blue' },
] as const;

export function AuthHeroPanel() {
  const isDarkTheme = useLiveDarkTheme();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [webglSupported] = useState<boolean>(() => isWebGLAvailable());
  const [hoverHint, setHoverHint] = useState<AuthSceneHoverHint | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  return (
    <section
      aria-label="Interactive Gaptera study room"
      className="relative hidden lg:flex lg:w-[55%] lg:flex-col lg:justify-between overflow-hidden border-r border-border-subtle bg-surface-violet px-8 py-6 transition-colors duration-200 xl:px-10"
    >
      {/* Top branding + product headline */}
      <div className="relative z-10">
        <GapteraLogo />

        <div className="mt-4 max-w-lg">
          <h2 className="font-display text-2xl font-extrabold tracking-tight text-text-primary xl:text-[2rem] xl:leading-[1.15]">
            Learn deeply. Remember longer.
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
            Turn what you study into knowledge that stays with you.
          </p>
        </div>
      </div>

      {/* Dominant 3D Study-Room Stage */}
      <div className="relative my-1 flex-1 min-h-[380px] w-full">
        {/* Subtle reset view control */}
        {isDesktop && webglSupported && (
          <button
            type="button"
            onClick={() => setResetSignal((n) => n + 1)}
            aria-label="Reset 3D study room view"
            title="Reset view"
            className="absolute top-1 right-1 z-20 inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-subtle bg-surface/85 px-2.5 py-1.5 text-xs font-medium text-text-secondary backdrop-blur-xs transition-colors hover:border-border-strong hover:bg-surface hover:text-text-primary cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset view</span>
          </button>
        )}

        {/* Contextual hover tooltip badge (pure HTML overlay, zero WebGL portals) */}
        <div
          aria-live="polite"
          className="pointer-events-none absolute bottom-3 left-1/2 z-20 -translate-x-1/2 transition-all duration-200"
        >
          {hoverHint && (
            <div
              className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs shadow-sm backdrop-blur-xs ${HINT_TONE_CLASSES[hoverHint.tone]}`}
            >
              <span className="font-semibold">{hoverHint.tag}:</span>
              <span className="text-text-primary">{hoverHint.message}</span>
            </div>
          )}
        </div>

        {/* Lazy-loaded interactive 3D Canvas on desktop with WebGL fallback */}
        <div className="h-full w-full">
          {isDesktop && webglSupported ? (
            <SceneErrorBoundary fallback={<AuthHeroFallback />}>
              <Suspense fallback={<AuthHeroFallback loading />}>
                <LazyAuthStudyRoomScene
                  isDarkTheme={isDarkTheme}
                  reducedMotion={reducedMotion}
                  resetSignal={resetSignal}
                  onHoverHintChange={setHoverHint}
                />
              </Suspense>
            </SceneErrorBoundary>
          ) : (
            <AuthHeroFallback />
          )}
        </div>
      </div>

      {/* Bottom interaction hint + core learning technique labels */}
      <div className="relative z-10 flex flex-col gap-3 border-t border-border-subtle/70 pt-4">
        <p className="text-xs text-text-muted">
          Drag to rotate · Scroll to zoom · Click the lamp or globe · Hover study objects
        </p>
        <ul
          aria-label="Gaptera learning techniques"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-text-secondary"
        >
          {LEARNING_TECHNIQUES.map((item) => (
            <li key={item.label} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${item.dotClass}`}
              />
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
