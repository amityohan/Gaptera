import { AlertTriangle, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import type { PublicSubject } from '../../types/subject';
import { Button } from '../ui/Button';

interface DeleteSubjectDialogProps {
  subject: PublicSubject | null;
  materialCount: number;
  isDeleting: boolean;
  errorMessage: string | null;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function DeleteSubjectDialog({
  subject,
  materialCount,
  isDeleting,
  errorMessage,
  onCancel,
  onConfirm,
}: DeleteSubjectDialogProps) {
  if (!subject || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isDeleting) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-subject-title"
        style={{ boxShadow: 'var(--theme-card-shadow-elevated)' }}
        className="w-full max-w-md rounded-[var(--radius-lg)] border border-coral-border bg-surface p-6 text-text-primary"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-coral-border bg-surface-coral text-coral-ink">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="delete-subject-title"
                className="font-display text-base font-extrabold text-text-primary"
              >
                Delete &ldquo;{subject.name}&rdquo;?
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                Deleting this subject will <strong>not</strong> delete your
                PDFs, structured concepts, learning history, or Memory Palace
                assignments.
                {materialCount > 0
                  ? ` Its ${materialCount} ${materialCount === 1 ? 'material' : 'materials'} will simply return to Unassigned in My Materials.`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            aria-label="Close confirmation dialog"
            className="-mr-1 -mt-1 rounded-lg p-1 text-text-muted hover:bg-surface-subtle hover:text-text-primary cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3 py-2 text-xs text-coral-ink"
          >
            {errorMessage}
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onCancel}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => void onConfirm()}
            disabled={isDeleting}
            className="bg-coral text-white hover:opacity-90"
          >
            {isDeleting ? 'Deleting…' : 'Delete Subject'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
