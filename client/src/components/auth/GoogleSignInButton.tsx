import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../services/api';
import {
  createGoogleAuthAttempt,
  createGoogleLinkAttempt,
} from '../../services/auth.service';

interface GoogleCredentialResponse {
  credential?: string;
  select_by?: string;
}

interface GoogleIdConfiguration {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  nonce?: string;
  ux_mode?: 'popup' | 'redirect';
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
}

interface GoogleButtonConfiguration {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  logo_alignment?: 'left' | 'center';
  width?: number;
}

interface GoogleIdentityGlobal {
  accounts?: {
    id?: {
      initialize: (config: GoogleIdConfiguration) => void;
      renderButton: (
        parent: HTMLElement,
        options: GoogleButtonConfiguration,
      ) => void;
      cancel?: () => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentityGlobal;
  }
}

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
let gisLoadPromise: Promise<void> | null = null;

// Coalesce rapid concurrent initial attempt calls (e.g. React StrictMode double-mount)
// so two racing POST /auth/google/attempt calls never overwrite each other's HttpOnly cookie.
const inFlightInitialAttempts = new Map<
  'login' | 'link',
  Promise<{ nonce: string; expiresInSeconds: number }>
>();

function requestGoogleAttempt(
  purpose: 'login' | 'link',
  forceFresh: boolean,
): Promise<{ nonce: string; expiresInSeconds: number }> {
  if (!forceFresh) {
    const existing = inFlightInitialAttempts.get(purpose);
    if (existing) {
      return existing;
    }
  }

  const promise = (
    purpose === 'link' ? createGoogleLinkAttempt() : createGoogleAuthAttempt()
  ).finally(() => {
    if (inFlightInitialAttempts.get(purpose) === promise) {
      inFlightInitialAttempts.delete(purpose);
    }
  });

  if (!forceFresh) {
    inFlightInitialAttempts.set(purpose, promise);
  }
  return promise;
}

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }
  if (gisLoadPromise) {
    return gisLoadPromise;
  }

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_SRC}"]`,
    );
    if (existing) {
      if (window.google?.accounts?.id) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new Error('Failed to load Google Sign-In'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.id) {
        resolve();
      } else {
        gisLoadPromise = null;
        reject(new Error('Google Identity Services did not initialize'));
      }
    };
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Unable to load Google Sign-In script'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

function readIsDarkColorScheme(): boolean {
  if (typeof document === 'undefined') return false;
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  const content = meta?.content?.trim();
  if (content === 'dark') return true;
  if (content === 'light') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export function getGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
}

export function isGoogleAuthClientConfigured(): boolean {
  return getGoogleClientId().length > 0;
}

export interface GoogleSignInButtonProps {
  purpose?: 'login' | 'link';
  disabled?: boolean;
  onCredential: (credential: string) => Promise<void>;
  onError?: (message: string, code?: string) => void;
  clientIdOverride?: string;
}

export function GoogleSignInButton({
  purpose = 'login',
  disabled = false,
  onCredential,
  onError,
  clientIdOverride,
}: GoogleSignInButtonProps) {
  const clientId = (clientIdOverride ?? getGoogleClientId()).trim();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef(false);
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);
  onCredentialRef.current = onCredential;
  onErrorRef.current = onError;

  const [isDarkTheme, setIsDarkTheme] = useState(() => readIsDarkColorScheme());
  const [activeNonce, setActiveNonce] = useState<string | null>(null);
  const [isScriptLoaded, setIsScriptLoaded] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(
    null,
  );
  const [attemptVersion, setAttemptVersion] = useState(0);

  // Sync button theme with Gaptera light/dark mode
  useEffect(() => {
    const sync = () => setIsDarkTheme(readIsDarkColorScheme());
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="color-scheme"]',
    );
    const observer = meta ? new MutationObserver(sync) : null;
    if (meta && observer) {
      observer.observe(meta, { attributes: true, attributeFilter: ['content'] });
    }
    return () => observer?.disconnect();
  }, []);

  const handleGoogleCallback = useCallback(
    async (response: GoogleCredentialResponse) => {
      if (inFlightRef.current) return;

      const credential = response.credential?.trim();
      if (!credential) {
        onErrorRef.current?.('Google sign-in was cancelled. Please try again.');
        setAttemptVersion((v) => v + 1);
        return;
      }

      inFlightRef.current = true;
      setIsSubmitting(true);
      try {
        await onCredentialRef.current(credential);
      } catch (error) {
        if (error instanceof ApiError) {
          onErrorRef.current?.(error.message, error.code);
        } else if (error instanceof Error) {
          onErrorRef.current?.(error.message);
        } else {
          onErrorRef.current?.(
            'Unable to complete Google sign-in right now. Please try again.',
          );
        }
        // Always refresh nonce after a failed attempt so retries use a fresh single-use nonce
        setAttemptVersion((v) => v + 1);
      } finally {
        inFlightRef.current = false;
        setIsSubmitting(false);
      }
    },
    [],
  );

  // Effect 1: Fetch a single server-issued nonce + load GIS script (independent of theme changes)
  useEffect(() => {
    if (!clientId) return;

    let cancelled = false;
    let expiryTimer: ReturnType<typeof setTimeout> | null = null;
    setIsReady(false);
    setActiveNonce(null);
    setUnavailableReason(null);

    const setup = async () => {
      try {
        const [attempt] = await Promise.all([
          requestGoogleAttempt(purpose, attemptVersion > 0),
          loadGoogleIdentityScript(),
        ]);

        if (cancelled) {
          return;
        }

        setActiveNonce(attempt.nonce);
        setIsScriptLoaded(true);

        // Proactively rotate nonce shortly before server-side TTL expires
        const refreshMs = Math.max(
          30_000,
          (attempt.expiresInSeconds - 20) * 1000,
        );
        expiryTimer = setTimeout(() => {
          if (!cancelled && !inFlightRef.current) {
            setAttemptVersion((v) => v + 1);
          }
        }, refreshMs);
      } catch (error) {
        if (cancelled) return;
        if (
          error instanceof ApiError &&
          (error.status === 503 || error.code === 'GOOGLE_NOT_CONFIGURED')
        ) {
          setUnavailableReason('Google Sign-In is not enabled on this server.');
        } else {
          setUnavailableReason(
            'Google Sign-In is currently unavailable. You can continue with email and password.',
          );
        }
      }
    };

    void setup();

    return () => {
      cancelled = true;
      if (expiryTimer) clearTimeout(expiryTimer);
    };
  }, [clientId, purpose, attemptVersion]);

  // Effect 2: Render/re-theme the official Google button without creating a new server attempt
  useEffect(() => {
    if (
      !clientId ||
      !activeNonce ||
      !isScriptLoaded ||
      !containerRef.current ||
      !window.google?.accounts?.id
    ) {
      return;
    }

    const measuredWidth = Math.max(
      240,
      Math.min(400, Math.floor(containerRef.current.clientWidth || 360)),
    );

    window.google.accounts.id.initialize({
      client_id: clientId,
      nonce: activeNonce,
      ux_mode: 'popup',
      auto_select: false,
      cancel_on_tap_outside: true,
      callback: (resp) => {
        void handleGoogleCallback(resp);
      },
    });

    containerRef.current.innerHTML = '';
    window.google.accounts.id.renderButton(containerRef.current, {
      type: 'standard',
      theme: isDarkTheme ? 'filled_black' : 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      logo_alignment: 'left',
      width: measuredWidth,
    });

    setIsReady(true);
  }, [clientId, activeNonce, isScriptLoaded, isDarkTheme, handleGoogleCallback]);

  if (!clientId) {
    return null;
  }

  if (unavailableReason) {
    return (
      <div
        role="status"
        className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface-subtle/60 px-3.5 py-2.5 text-center text-xs text-text-secondary"
      >
        {unavailableReason}
      </div>
    );
  }

  return (
    <div className="relative w-full">
      <div
        ref={containerRef}
        style={{ colorScheme: 'light' }}
        className={`flex min-h-[44px] w-full items-center justify-center bg-transparent transition-opacity ${
          disabled || isSubmitting ? 'pointer-events-none opacity-55' : ''
        }`}
        aria-label="Continue with Google"
      />

      {(!isReady || isSubmitting) && (
        <div
          aria-live="polite"
          className="absolute inset-0 flex items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-border-subtle bg-surface/90 text-xs font-medium text-text-secondary backdrop-blur-[1px]"
        >
          <Loader2 className="h-4 w-4 animate-spin text-violet-ink" />
          <span>
            {isSubmitting
              ? purpose === 'link'
                ? 'Linking Google account…'
                : 'Signing in with Google…'
              : 'Loading Google Sign-In…'}
          </span>
        </div>
      )}
    </div>
  );
}
