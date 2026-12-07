import { Check, FileText, X } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { PublicMaterial } from '../../types/material';
import { Button } from '../ui/Button';

interface AddExistingMaterialsDialogProps {
  open: boolean;
  subjectName: string;
  unassignedMaterials: PublicMaterial[];
  isSubmitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onAdd: (materialIds: string[]) => Promise<void>;
}

export function AddExistingMaterialsDialog({
  open,
  subjectName,
  unassignedMaterials,
  isSubmitting,
  errorMessage,
  onClose,
  onAdd,
}: AddExistingMaterialsDialogProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  if (!open || typeof document === 'undefined') return null;

  const toggle = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleConfirm = async () => {
    if (selectedIds.length === 0) return;
    await onAdd(selectedIds);
    setSelectedIds([]);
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
        aria-labelledby="add-materials-title"
        style={{ boxShadow: 'var(--theme-card-shadow-elevated)' }}
        className="w-full max-w-lg rounded-[var(--radius-lg)] border border-border-subtle bg-surface p-6 text-text-primary"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="add-materials-title"
              className="font-display text-lg font-extrabold text-text-primary"
            >
              Add materials to {subjectName}
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              Select unassigned PDFs from your library. Existing progress and
              Memory Palace assignments stay intact.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close dialog"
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

        <div className="mt-4 max-h-72 space-y-2 overflow-y-auto pr-1">
          {unassignedMaterials.length === 0 ? (
            <div className="rounded-[var(--radius-md)] border border-border-subtle bg-canvas p-6 text-center text-xs text-text-secondary">
              No unassigned materials available. Upload a new PDF directly into
              this subject instead.
            </div>
          ) : (
            unassignedMaterials.map((mat) => {
              const checked = selectedIds.includes(mat.id);
              return (
                <button
                  key={mat.id}
                  type="button"
                  onClick={() => toggle(mat.id)}
                  aria-pressed={checked}
                  className={`flex w-full items-center justify-between gap-3 rounded-[var(--radius-sm)] border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    checked
                      ? 'border-violet bg-surface-violet'
                      : 'border-border-subtle bg-canvas hover:border-border-strong'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText
                      className="h-4 w-4 shrink-0 text-text-muted"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-text-primary">
                        {mat.originalFileName}
                      </p>
                      <p className="text-[11px] text-text-muted">
                        {mat.structuringStatus === 'ready'
                          ? `${mat.conceptCount ?? 0} concepts structured`
                          : 'Not yet structured'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                      checked
                        ? 'border-violet bg-violet text-white'
                        : 'border-border-strong bg-surface'
                    }`}
                  >
                    {checked && <Check className="h-3 w-3" aria-hidden="true" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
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
            type="button"
            variant="primary"
            size="sm"
            onClick={() => void handleConfirm()}
            disabled={isSubmitting || selectedIds.length === 0}
          >
            {isSubmitting
              ? 'Adding…'
              : `Add ${selectedIds.length || ''} ${selectedIds.length === 1 ? 'Material' : 'Materials'}`.trim()}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
