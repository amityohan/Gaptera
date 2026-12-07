import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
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
const MIN_NAME_LENGTH = 2;
const MAX_NAME_LENGTH = 80;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;

export function RegisterPage() {
  useDocumentTitle('Create account');

  const { register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const showGoogleAuth = isGoogleAuthClientConfigured();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);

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

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const nextErrors: Record<string, string> = {};

    if (!trimmedName) {
      nextErrors.name = 'Name is required';
    } else if (
      trimmedName.length < MIN_NAME_LENGTH ||
      trimmedName.length > MAX_NAME_LENGTH
    ) {
      nextErrors.name = `Name must be between ${MIN_NAME_LENGTH} and ${MAX_NAME_LENGTH} characters`;
    }

    if (!trimmedEmail) {
      nextErrors.email = 'Email is required';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid email address';
    }

    if (!password) {
      nextErrors.password = 'Password is required';
    } else if (password.length < MIN_PASSWORD_LENGTH) {
      nextErrors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
    } else if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
      nextErrors.password = `Password must not exceed ${MAX_PASSWORD_BYTES} bytes`;
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Password confirmation is required';
    } else if (password !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError(null);
      if (nextErrors.name) {
        nameRef.current?.focus();
      } else if (nextErrors.email) {
        emailRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      } else if (nextErrors.confirmPassword) {
        confirmPasswordRef.current?.focus();
      }
      return;
    }

    setIsSubmitting(true);
    setFieldErrors({});
    setFormError(null);

    try {
      await register({
        name: trimmedName,
        email: trimmedEmail,
        password,
        confirmPassword,
      });
      navigate('/', { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fieldErrors) {
          setFieldErrors(error.fieldErrors);
        }
        setFormError(error.message);
      } else {
        setFormError('Unable to create account right now. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleCredential = async (credential: string) => {
    setFieldErrors({});
    setFormError(null);
    await loginWithGoogle({ credential });
    navigate('/', { replace: true });
  };

  return (
    <section aria-labelledby="register-heading">
      <div className="mb-6">
        <h1
          id="register-heading"
          className="font-display text-2xl font-extrabold tracking-tight text-text-primary sm:text-[1.75rem]"
        >
          Create your account
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
          Start learning differently — build a better way to understand and remember.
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
          ref={nameRef}
          label="Full name"
          name="name"
          type="text"
          autoComplete="name"
          enterKeyHint="next"
          placeholder="Ada Lovelace"
          value={name}
          error={fieldErrors.name}
          required
          onChange={(event) => {
            setName(event.target.value);
            clearFieldError('name');
          }}
        />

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
          placeholder="ada@example.com"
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
          autoComplete="new-password"
          enterKeyHint="next"
          hint="At least 8 characters."
          placeholder="Create a password"
          value={password}
          error={fieldErrors.password}
          required
          onChange={(event) => {
            setPassword(event.target.value);
            clearFieldError('password');
          }}
        />

        <FormField
          ref={confirmPasswordRef}
          label="Confirm password"
          name="confirmPassword"
          isPassword
          autoComplete="new-password"
          enterKeyHint="done"
          placeholder="Re-enter your password"
          value={confirmPassword}
          error={fieldErrors.confirmPassword}
          required
          onChange={(event) => {
            setConfirmPassword(event.target.value);
            clearFieldError('confirmPassword');
          }}
        />

        <Button
          type="submit"
          variant="primary"
          disabled={isSubmitting}
          className="mt-2 min-h-12 w-full text-sm font-semibold"
        >
          {isSubmitting ? 'Creating account...' : 'Create account'}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-text-secondary">
        Already have an account?{' '}
        <Link
          to="/login"
          className="font-semibold text-violet-ink underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </section>
  );
}
