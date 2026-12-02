/**
 * Normalizes extracted PDF page text while preserving single line breaks
 * and paragraph boundaries.
 */
export function normalizeExtractedPageText(raw: string): string {
  if (!raw) {
    return '';
  }

  const normalizedLineEndings = raw
    .replace(/\r\n?/g, '\n')
    // Strip control characters except newlines and horizontal tabs.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

  const normalizedLines = normalizedLineEndings
    .split('\n')
    .map((line) => line.replace(/[\t \u00A0]+/g, ' ').trim());

  return normalizedLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
