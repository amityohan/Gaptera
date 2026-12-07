import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  GoogleSignInButton,
  isGoogleAuthClientConfigured,
} from '../components/auth/GoogleSignInButton';
import { Button } from '../components/ui/Button';
import { FormField } from '../components/ui/FormField';
import { useAuth } from '../hooks/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface RedirectLocationState {
  from?: {
    pathname?: string;
    search?: string;
    hash?: string;
  };
}

function getSafeRedirectTarget(state: unknown): string {
  const from = (state as RedirectLocationState | null)?.from;
  if (!from?.pathname) {
    return '/';
  }
  if (from.pathname === '/login' || from.pathname === '/register') {
    return '/';
  }
  return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`;
}

export function LoginPage() {
  useDocumentTitle('Sign in');

  const { login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const showGoogleAuth = isGoogleAuthClientConfigured();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmedEmail = email.trim();
    const nextErrors: Record<string, string> = {};

    if (!trimmedEmail) {
      nextErrors.email = 'Email is required';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid email address';
    }

    if (!password) {
      nextErrors.password = 'Password is required';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError(null);
      if (nextErrors.email) {
        emailRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      }
      return;
    }

    setIsSubmitting(true);
    setFieldErrors({});
    setFormError(null);

    try {
      await login({ email: trimmedEmail, password });
      const target = getSafeRedirectTarget(location.state);
      navigate(target, { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fieldErrors) {
          setFieldErrors(error.fieldErrors);
        }
        setFormError(error.message);
      } else {
        setFormError('Unable to sign in right now. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleCredential = async (credential: string) => {
    setFieldErrors({});
    setFormError(null);
    await loginWithGoogle({ credential });
    const target = getSafeRedirectTarget(location.state);
    navigate(target, { replace: true });
  };

  return (
    <section aria-labelledby="login-heading">
      <div className="mb-7">
        <h1
          id="login-heading"
          className="font-display text-2xl font-extrabold tracking-tight text-text-primary sm:text-[1.75rem]"
        >
          Welcome back
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
          Ready to pick up where you left off?
        </p>
      </div>

      {formError && (
        <div
          role="alert"
          className="mb-4 rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3.5 py-2.5 text-sm font-medium text-coral-ink"
        >
          {formError}
        </div>
      )}

      {showGoogleAuth && (
        <div className="mb-5 space-y-4">
          <GoogleSignInButton
            purpose="login"
            disabled={isSubmitting}
            onCredential={handleGoogleCredential}
            onError={(message) => {
              setFieldErrors({});
              setFormError(message);
            }}
          />

          <div className="relative flex items-center" role="separator">
            <div className="flex-1 border-t border-border-subtle" />
            <span className="px-3 text-xs font-medium text-text-muted">
              or continue with email
            </span>
            <div className="flex-1 border-t border-border-subtle" />
          </div>
        </div>
      )}

      <form method="post" noValidate onSubmit={handleSubmit} className="space-y-4">

        <FormField
          ref={emailRef}
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="next"
          placeholder="you@example.com"
          value={email}
          error={fieldErrors.email}
          required
          onChange={(event) => {
            setEmail(event.target.value);
            clearFieldError('email');
          }}
        />

        <FormField
          ref={passwordRef}
          label="Password"
          name="password"
          isPassword
          autoComplete="current-password"
          enterKeyHint="done"
          placeholder="Enter your password"
          value={password}
          error={fieldErrors.password}
          required
          onChange={(event) => {
            setPassword(event.target.value);
            clearFieldError('password');
          }}
        />

        <Button
          type="submit"
          variant="primary"
          disabled={isSubmitting}
          className="mt-2 min-h-12 w-full text-sm font-semibold"
        >
          {isSubmitting ? 'Signing in...' : 'Sign in'}
        </Button>
      </form>

      <p className="mt-7 text-center text-sm text-text-secondary">
        New to Gaptera?{' '}
        <Link
          to="/register"
          className="font-semibold text-violet-ink underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </section>
  );
}
