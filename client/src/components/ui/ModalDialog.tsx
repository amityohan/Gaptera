import { useEffect, useRef, type ReactNode } from 'react';

interface ModalDialogProps {
  open: boolean;
  labelledBy: string;
  dismissible?: boolean;
  onClose: () => void;
  maxWidthClass?: string;
  children: ReactNode;
}

function isPointerOutsideDialog(
  clientX: number,
  clientY: number,
  dialog: HTMLDialogElement,
): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  );
}

/**
 * Shared accessible native `<dialog>` wrapper opened via `showModal()` with
 * progressive-enhancement `closedby` and outside-click fallback for Safari.
 */
export function ModalDialog({
  open,
  labelledBy,
  dismissible = true,
  onClose,
  maxWidthClass = 'max-w-lg',
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const supportsClosedBy =
    typeof HTMLDialogElement !== 'undefined' &&
    'closedBy' in HTMLDialogElement.prototype;

  const closedByAttrs = {
    closedby: dismissible ? 'any' : 'none',
  } as Record<string, string>;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={labelledBy}
      {...closedByAttrs}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) {
          onClose();
        }
      }}
      onClose={() => {
        const dialog = dialogRef.current;
        if (dialog) {
          dialog.returnValue = '';
        }
        if (open) {
          onClose();
        }
      }}
      onPointerDown={(event) => {
        const dialog = dialogRef.current;
        if (!dialog || supportsClosedBy || !dismissible) {
          pressedOutsideRef.current = false;
          return;
        }
        pressedOutsideRef.current = isPointerOutsideDialog(
          event.clientX,
          event.clientY,
          dialog,
        );
      }}
      onPointerUp={(event) => {
        const dialog = dialogRef.current;
        if (!dialog || supportsClosedBy || !dismissible) {
          pressedOutsideRef.current = false;
          return;
        }
        const releasedOutside = isPointerOutsideDialog(
          event.clientX,
          event.clientY,
          dialog,
        );
        if (pressedOutsideRef.current && releasedOutside) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      className={`gaptera-modal m-auto w-[calc(100%-2rem)] ${maxWidthClass} rounded-[var(--radius-lg)] border border-border-subtle bg-surface p-0 text-text-primary shadow-2xl`}
    >
      <div className="p-6 sm:p-7">{children}</div>
    </dialog>
  );
}
