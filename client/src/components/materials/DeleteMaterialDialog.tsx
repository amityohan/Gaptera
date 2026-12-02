import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { useId } from 'react';
import type { PublicMaterial } from '../../types/material';
import { Button } from '../ui/Button';
import { ModalDialog } from '../ui/ModalDialog';

interface DeleteMaterialDialogProps {
  material: PublicMaterial | null;
  isDeleting: boolean;
  errorMessage: string | null;
  onCancel: () => void;
  onConfirm: (material: PublicMaterial) => void;
}

export function DeleteMaterialDialog({
  material,
  isDeleting,
  errorMessage,
  onCancel,
  onConfirm,
}: DeleteMaterialDialogProps) {
  const titleId = useId();
  const isOpen = material !== null;

  return (
    <ModalDialog
      open={isOpen}
      labelledBy={titleId}
      dismissible={!isDeleting}
      onClose={onCancel}
      maxWidthClass="max-w-md"
    >
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-coral-border bg-surface-coral text-coral-ink">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h1
            id={titleId}
            className="font-display text-lg font-bold tracking-tight text-text-primary"
          >
            Delete material?
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
            Are you sure you want to permanently remove{' '}
            <span className="font-semibold text-text-primary break-words">
              {material?.originalFileName ?? 'this material'}
            </span>
            ? This removes the stored PDF and cannot be undone.
          </p>
        </div>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="mt-4 rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3.5 py-2.5 text-sm text-coral-ink"
        >
          {errorMessage}
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-border-subtle pt-4">
        <Button
          type="button"
          variant="secondary"
          autoFocus
          disabled={isDeleting}
          onClick={onCancel}
        >
          Cancel
        </Button>

        <Button
          type="button"
          disabled={isDeleting || !material}
          onClick={() => {
            if (material) {
              onConfirm(material);
            }
          }}
          className="border border-coral-border bg-surface-coral text-coral-ink hover:bg-coral-soft"
        >
          {isDeleting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Deleting…</span>
            </>
          ) : (
            <>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Delete Material</span>
            </>
          )}
        </Button>
      </div>
    </ModalDialog>
  );
}
