import { describe, expect, it } from 'vitest';
import {
  formatFileSize,
  formatMaterialDate,
  getProcessingErrorMessage,
} from '../utils/materialFormatters';

describe('materialFormatters', () => {
  it('formats byte sizes cleanly across units and edge cases', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(-10)).toBe('0 B');
    expect(formatFileSize(Number.NaN)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(24 * 1024)).toBe('24 KB');
    expect(formatFileSize(5 * 1024 * 1024)).toBe('5 MB');
    expect(formatFileSize(1.5 * 1024 * 1024 * 1024)).toBe('1.5 GB');
  });

  it('formats valid ISO dates and guards invalid or missing timestamps', () => {
    expect(formatMaterialDate(null)).toBe('—');
    expect(formatMaterialDate(undefined)).toBe('—');
    expect(formatMaterialDate('')).toBe('—');
    expect(formatMaterialDate('not-a-date')).toBe('—');
    expect(formatMaterialDate('2026-12-01T10:30:00.000Z', 'en-US')).toBe(
      'Dec 1, 2026',
    );
  });

  it('maps known processing error codes and handles unknown or missing codes safely', () => {
    expect(getProcessingErrorMessage('PASSWORD_PROTECTED')).toContain(
      'password-protected',
    );
    expect(getProcessingErrorMessage('PAGE_LIMIT_EXCEEDED')).toContain(
      'more pages',
    );
    expect(getProcessingErrorMessage('TEXT_LIMIT_EXCEEDED')).toContain(
      'extracted text',
    );
    expect(getProcessingErrorMessage('PROCESSING_TIMEOUT')).toContain(
      'too long',
    );
    expect(getProcessingErrorMessage('FILE_NOT_FOUND')).toContain(
      'could not be found',
    );
    expect(getProcessingErrorMessage('INVALID_PDF')).toContain('corrupt');
    expect(getProcessingErrorMessage('FILE_TOO_LARGE')).toContain('maximum');
    expect(getProcessingErrorMessage('EXTRACTION_FAILED')).toContain(
      'try again',
    );

    expect(
      getProcessingErrorMessage('UNEXPECTED_CODE', 'Custom safe fallback'),
    ).toBe('Custom safe fallback');
    expect(getProcessingErrorMessage(null)).toBe(
      'We could not process this PDF right now. You can try again.',
    );
  });
});
