import { FileText, Loader2, Upload, X } from 'lucide-react';
import {
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { ApiError } from '../../services/api';
import { uploadMaterial } from '../../services/material.service';
import type { PublicMaterial } from '../../types/material';
import { formatFileSize } from '../../utils/materialFormatters';
import { validatePdfFile } from '../../utils/materialValidation';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ModalDialog } from '../ui/ModalDialog';

interface UploadMaterialDialogProps {
  open: boolean;
  subjectId?: string | null;
  onClose: () => void;
  onUploaded: (material: PublicMaterial) => Promise<void> | void;
}

export function UploadMaterialDialog({
  open,
  subjectId,
  onClose,
  onUploaded,
}: UploadMaterialDialogProps) {
  const titleId = useId();
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const resetDialogState = () => {
    setSelectedFile(null);
    setValidationError(null);
    setUploadError(null);
    setIsDragging(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRequestClose = () => {
    if (isUploading) {
      return;
    }
    resetDialogState();
    onClose();
  };

  const handleCandidateFile = (file: File | undefined) => {
    setUploadError(null);
    if (!file) {
      return;
    }

    const error = validatePdfFile(file);
    if (error) {
      setSelectedFile(null);
      setValidationError(error);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    setValidationError(null);
    setSelectedFile(file);
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleCandidateFile(event.target.files?.[0]);
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isUploading) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isUploading) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const nextTarget = event.relatedTarget as Node | null;
    if (!nextTarget || !event.currentTarget.contains(nextTarget)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (isUploading) {
      return;
    }

    const droppedFile = event.dataTransfer.files?.[0];
    handleCandidateFile(droppedFile);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedFile || isUploading) {
      return;
    }

    const recheckError = validatePdfFile(selectedFile);
    if (recheckError) {
      setValidationError(recheckError);
      return;
    }

    setIsUploading(true);
    setUploadError(null);

    try {
      const response = await uploadMaterial(selectedFile, subjectId);
      await onUploaded(response.material);
      resetDialogState();
      onClose();
    } catch (error) {
      const message =
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Failed to upload PDF. Please try again.';
      setUploadError(message);
    } finally {
      setIsUploading(false);
    }
  };

  const activeError = validationError ?? uploadError;

  return (
    <ModalDialog
      open={open}
      labelledBy={titleId}
      dismissible={!isUploading}
      onClose={handleRequestClose}
    >
      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1
              id={titleId}
              className="font-display text-xl font-bold tracking-tight text-text-primary"
            >
              Upload Study PDF
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              Add a textbook chapter, paper, or set of lecture slides to your library.
            </p>
          </div>

          <button
            type="button"
            onClick={handleRequestClose}
            disabled={isUploading}
            aria-label="Close upload dialog"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-elevated hover:text-text-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          data-testid="pdf-dropzone"
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`mt-5 flex flex-col items-center justify-center rounded-[var(--radius-md)] border-2 border-dashed px-5 py-8 text-center transition-colors ${
            isDragging
              ? 'border-violet bg-surface-violet'
              : 'border-border-strong bg-surface-elevated/60 hover:border-violet-border'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-blue-border bg-surface-blue text-blue-ink">
            <Upload className="h-5 w-5" aria-hidden="true" />
          </div>

          <p className="mt-3 text-sm font-semibold text-text-primary">
            Drag and drop your PDF here
          </p>
          <p className="mt-1 text-xs text-text-muted">
            PDF documents only (`.pdf`) up to 20 MB
          </p>

          <input
            ref={fileInputRef}
            id={inputId}
            type="file"
            accept=".pdf,application/pdf"
            disabled={isUploading}
            onChange={handleFileInputChange}
            aria-label="Select PDF file"
            className="sr-only"
          />

          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="mt-4"
          >
            Choose PDF file
          </Button>
        </div>

        {selectedFile ? (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <FileText className="h-4 w-4 shrink-0 text-mint-ink" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text-primary">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-text-secondary">
                  {formatFileSize(selectedFile.size)}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Badge tone="mint">PDF</Badge>
              <button
                type="button"
                disabled={isUploading}
                onClick={() => {
                  setSelectedFile(null);
                  setValidationError(null);
                  if (fileInputRef.current) {
                    fileInputRef.current.value = '';
                  }
                }}
                aria-label="Clear selected file"
                className="rounded-md px-2 py-1 text-xs font-medium text-text-secondary transition-colors hover:bg-surface hover:text-text-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                Clear
              </button>
            </div>
          </div>
        ) : null}

        {activeError ? (
          <div
            role="alert"
            className="mt-4 rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3.5 py-2.5 text-sm text-coral-ink"
          >
            {activeError}
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-border-subtle pt-4">
          <Button
            type="button"
            variant="secondary"
            disabled={isUploading}
            onClick={handleRequestClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={!selectedFile || isUploading}
          >
            {isUploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Uploading PDF…</span>
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Upload PDF</span>
              </>
            )}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
