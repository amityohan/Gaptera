import { Eye, EyeOff } from 'lucide-react';
import { useId, useState, type InputHTMLAttributes, type Ref } from 'react';

interface FormFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  isPassword?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function FormField({
  label,
  name,
  error,
  hint,
  isPassword = false,
  type = 'text',
  className = '',
  ref,
  ...props
}: FormFieldProps) {
  const [showPassword, setShowPassword] = useState(false);
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  const resolvedType = isPassword ? (showPassword ? 'text' : 'password') : type;

  const describedBy =
    [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') ||
    undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={inputId}
        className="block text-sm font-medium text-text-primary"
      >
        {label}
      </label>

      {hint && (
        <p id={hintId} className="text-xs text-text-muted">
          {hint}
        </p>
      )}

      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          name={name}
          type={resolvedType}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy}
          className={`min-h-12 w-full rounded-[var(--radius-sm)] border bg-surface px-3.5 py-2.5 text-base text-text-primary placeholder:text-text-muted transition-colors duration-150 ${
            isPassword ? 'pr-12' : ''
          } ${
            error
              ? 'border-coral focus:border-coral'
              : 'border-border-strong focus:border-violet'
          } ${className}`}
          {...props}
        />

        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-pressed={showPassword}
            aria-label={
              showPassword
                ? `Hide ${label.toLowerCase()}`
                : `Show ${label.toLowerCase()}`
            }
            className="absolute top-1/2 right-1.5 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-elevated hover:text-text-primary cursor-pointer"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {error && (
        <p id={errorId} className="text-xs font-medium text-coral-ink">
          {error}
        </p>
      )}
    </div>
  );
}
