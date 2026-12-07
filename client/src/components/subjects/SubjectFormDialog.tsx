import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  SUBJECT_COLOR_OPTIONS,
  SUBJECT_ICON_OPTIONS,
  type PublicSubject,
  type SubjectColorId,
  type SubjectIconId,
} from '../../types/subject';
import { Button } from '../ui/Button';

interface SubjectFormDialogProps {
  open: boolean;
  initialSubject?: PublicSubject | null;
  isSubmitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSubmit: (values: {
    name: string;
    description: string;
    color: SubjectColorId;
    icon: SubjectIconId;
  }) => Promise<void>;
}

export function SubjectFormDialog({
  open,
  initialSubject,
  isSubmitting,
  errorMessage,
  onClose,
  onSubmit,
}: SubjectFormDialogProps) {
  const [name, setName] = useState(initialSubject?.name ?? '');
  const [description, setDescription] = useState(
    initialSubject?.description ?? '',
  );
  const [color, setColor] = useState<SubjectColorId>(
    initialSubject?.color ?? 'violet',
  );
  const [icon, setIcon] = useState<SubjectIconId>(
    initialSubject?.icon ?? 'book',
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(initialSubject?.name ?? '');
    setDescription(initialSubject?.description ?? '');
    setColor(initialSubject?.color ?? 'violet');
    setIcon(initialSubject?.icon ?? 'book');
    setValidationError(null);
  }, [open, initialSubject]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, isSubmitting, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const isEdit = Boolean(initialSubject);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      setValidationError('Subject name must be between 2 and 80 characters.');
      return;
    }
    if (description.trim().length > 300) {
      setValidationError('Description must be 300 characters or fewer.');
      return;
    }
    setValidationError(null);
    await onSubmit({
      name: trimmed,
      description: description.trim(),
      color,
      icon,
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="subject-form-title"
        style={{ boxShadow: 'var(--theme-card-shadow-elevated)' }}
        className="w-full max-w-lg rounded-[var(--radius-lg)] border border-border-subtle bg-surface p-6 text-text-primary"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="subject-form-title"
              className="font-display text-lg font-extrabold tracking-tight text-text-primary"
            >
              {isEdit ? 'Edit Subject' : 'Create Subject'}
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              Group related PDFs under one academic subject and unified 3D
              Memory Palace.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close dialog"
            className="-mr-1 -mt-1 rounded-lg p-1.5 text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          {(validationError || errorMessage) && (
            <div
              role="alert"
              className="rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3.5 py-2.5 text-xs font-medium text-coral-ink"
            >
              {validationError ?? errorMessage}
            </div>
          )}

          <div>
            <label
              htmlFor="subject-name-input"
              className="block text-xs font-semibold text-text-primary"
            >
              Subject name
            </label>
            <input
              id="subject-name-input"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Operating Systems, Cellular Biology"
              className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-border-strong bg-canvas px-3.5 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-violet focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="subject-desc-input"
              className="block text-xs font-semibold text-text-primary"
            >
              Description <span className="font-normal text-text-muted">(optional)</span>
            </label>
            <textarea
              id="subject-desc-input"
              rows={2}
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of the course, exam scope, or themes"
              className="mt-1.5 w-full resize-none rounded-[var(--radius-sm)] border border-border-strong bg-canvas px-3.5 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-violet focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-text-primary">
              Color accent
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {SUBJECT_COLOR_OPTIONS.map((opt) => {
                const selected = color === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setColor(opt.id)}
                    aria-pressed={selected}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? `${opt.border} ${opt.softBg} ${opt.ink}`
                        : 'border-border-subtle bg-canvas text-text-secondary hover:border-border-strong'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 rounded-full ${opt.dot}`}
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-text-primary">
              Subject icon
            </span>
            <div className="mt-2 grid grid-cols-5 gap-2">
              {SUBJECT_ICON_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const selected = icon === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setIcon(opt.id)}
                    aria-label={opt.label}
                    aria-pressed={selected}
                    title={opt.label}
                    className={`flex h-10 items-center justify-center rounded-[var(--radius-sm)] border transition-colors cursor-pointer ${
                      selected
                        ? 'border-violet bg-surface-violet text-violet-ink'
                        : 'border-border-subtle bg-canvas text-text-secondary hover:border-border-strong hover:text-text-primary'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? isEdit
                  ? 'Saving…'
                  : 'Creating…'
                : isEdit
                  ? 'Save Changes'
                  : 'Create Subject'}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
