export const MAX_MATERIAL_FILE_SIZE_BYTES = 20 * 1024 * 1024;

/**
 * Validates a candidate PDF file before upload. Backend validation remains
 * authoritative (including magic-byte inspection and size enforcement).
 */
export function validatePdfFile(file: File): string | null {
  const trimmedName = file.name.trim().toLowerCase();
  if (!trimmedName.endsWith('.pdf')) {
    return 'Only .pdf files are supported. Choose a document ending in .pdf.';
  }

  const normalizedMime = file.type.trim().toLowerCase();
  if (normalizedMime !== 'application/pdf') {
    return 'Unsupported file type. Select a valid PDF document (application/pdf).';
  }

  if (file.size <= 0) {
    return 'The selected PDF file is empty. Choose a non-empty PDF document.';
  }

  if (file.size > MAX_MATERIAL_FILE_SIZE_BYTES) {
    return 'This file exceeds the 20 MB upload limit. Choose a smaller PDF.';
  }

  return null;
}
