import type { MaterialProcessingErrorCode } from '../types/material';

const SIZE_UNITS = ['B', 'KB', 'MB', 'GB'] as const;

const PROCESSING_ERROR_MESSAGES: Record<MaterialProcessingErrorCode, string> = {
  INVALID_PDF:
    'This file appears to be corrupt or not a valid PDF. Try re-exporting and uploading it again.',
  PASSWORD_PROTECTED:
    'This PDF is password-protected and cannot currently be processed.',
  PAGE_LIMIT_EXCEEDED:
    'This PDF contains more pages than currently supported.',
  TEXT_LIMIT_EXCEEDED:
    'The extracted text from this PDF exceeds the supported limit.',
  FILE_TOO_LARGE:
    'This PDF exceeds the maximum supported file size for processing.',
  FILE_NOT_FOUND:
    'The original PDF file could not be found in storage.',
  PROCESSING_TIMEOUT:
    'Text extraction took too long. You can try processing again.',
  EXTRACTION_FAILED:
    'Something went wrong while extracting text from this PDF. You can try again.',
};

const DEFAULT_PROCESSING_ERROR_MESSAGE =
  'We could not process this PDF right now. You can try again.';

export function formatFileSize(sizeBytes: number): string {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return '0 B';
  }

  let value = sizeBytes;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < SIZE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  if (unitIndex === 0) {
    return `${Math.round(value)} B`;
  }

  const formatted = value >= 10 ? value.toFixed(0) : value.toFixed(1);
  return `${formatted.replace(/\.0$/, '')} ${SIZE_UNITS[unitIndex]}`;
}

export function formatMaterialDate(
  isoDate: string | null | undefined,
  locale = 'en-US',
): string {
  if (!isoDate || !isoDate.trim()) {
    return '—';
  }

  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

export function getProcessingErrorMessage(
  code: string | null | undefined,
  fallbackMessage?: string,
): string {
  if (
    code &&
    Object.prototype.hasOwnProperty.call(PROCESSING_ERROR_MESSAGES, code)
  ) {
    return PROCESSING_ERROR_MESSAGES[code as MaterialProcessingErrorCode];
  }

  if (fallbackMessage && fallbackMessage.trim().length > 0) {
    return fallbackMessage.trim();
  }

  return DEFAULT_PROCESSING_ERROR_MESSAGE;
}
