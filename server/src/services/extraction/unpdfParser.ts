import { getDocumentProxy } from 'unpdf';
import {
  PdfExtractionError,
  type ExtractionLimits,
  type PdfTextParser,
  type RawPageText,
} from './extraction.types.js';

interface PdfTextItemLike {
  str: string;
  hasEOL?: boolean;
  height?: number;
  transform?: number[];
}

function isTextItem(item: unknown): item is PdfTextItemLike {
  return (
    typeof item === 'object' &&
    item !== null &&
    'str' in item &&
    typeof (item as { str: unknown }).str === 'string'
  );
}

async function withTimeout<T>(
  promise: Promise<T>,
  remainingMs: number,
): Promise<T> {
  if (remainingMs <= 0) {
    throw new PdfExtractionError(
      'PROCESSING_TIMEOUT',
      504,
      'PDF processing timed out',
    );
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new PdfExtractionError(
              'PROCESSING_TIMEOUT',
              504,
              'PDF processing timed out',
            ),
          );
        }, remainingMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function reconstructPageText(items: unknown[]): string {
  const parts: string[] = [];
  let previousY: number | null = null;
  let previousHeight = 12;
  let previousEndedWithBreak = true;

  for (const rawItem of items) {
    if (!isTextItem(rawItem)) {
      continue;
    }

    const currentY =
      Array.isArray(rawItem.transform) &&
      typeof rawItem.transform[5] === 'number'
        ? rawItem.transform[5]
        : null;
    const currentHeight =
      typeof rawItem.height === 'number' && rawItem.height > 0
        ? rawItem.height
        : previousHeight;

    if (
      previousY !== null &&
      currentY !== null &&
      parts.length > 0 &&
      !previousEndedWithBreak
    ) {
      const yDelta = Math.abs(previousY - currentY);
      const lineThreshold = Math.max(previousHeight * 0.45, 2);
      const paragraphThreshold = Math.max(previousHeight * 1.65, 16);

      if (yDelta >= paragraphThreshold) {
        parts.push('\n\n');
      } else if (yDelta >= lineThreshold) {
        parts.push('\n');
      } else if (
        parts[parts.length - 1] &&
        !/\s$/.test(parts[parts.length - 1]) &&
        !/^\s/.test(rawItem.str)
      ) {
        parts.push(' ');
      }
    }

    if (rawItem.str.length > 0) {
      parts.push(rawItem.str);
      previousEndedWithBreak = /\n$/.test(rawItem.str);
    }

    if (rawItem.hasEOL) {
      parts.push('\n');
      previousEndedWithBreak = true;
    }

    if (currentY !== null) {
      previousY = currentY;
    }
    previousHeight = currentHeight;
  }

  return parts.join('');
}

export function mapPdfLibraryError(error: unknown): PdfExtractionError {
  if (error instanceof PdfExtractionError) {
    return error;
  }

  const errName =
    error instanceof Error ? error.name : '';
  const errMessage =
    error instanceof Error ? error.message.toLowerCase() : '';

  if (
    errName === 'PasswordException' ||
    errMessage.includes('password')
  ) {
    return new PdfExtractionError(
      'PASSWORD_PROTECTED',
      422,
      'Password-protected PDFs are not supported',
    );
  }

  if (
    errName === 'InvalidPDFException' ||
    errName === 'MissingPDFException' ||
    errName === 'FormatError' ||
    errMessage.includes('invalid pdf') ||
    errMessage.includes('corrupt') ||
    errMessage.includes('malformed')
  ) {
    return new PdfExtractionError(
      'INVALID_PDF',
      422,
      'PDF file is corrupt or malformed',
    );
  }

  return new PdfExtractionError(
    'EXTRACTION_FAILED',
    500,
    'Failed to extract text from PDF',
  );
}

/**
 * unpdf-backed implementation of PdfTextParser. Kept behind PdfTextParser so the
 * underlying PDF engine can be swapped without affecting callers.
 */
export class UnpdfParser implements PdfTextParser {
  async extractPages(
    pdfBytes: Uint8Array,
    limits: Pick<
      ExtractionLimits,
      'maxPages' | 'maxExtractedTextChars' | 'timeoutMs'
    >,
  ): Promise<RawPageText[]> {
    const deadline = Date.now() + limits.timeoutMs;
    let pdfProxy: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;

    try {
      // Copy buffer view because PDF.js may transfer underlying ArrayBuffer ownership.
      pdfProxy = await withTimeout(
        getDocumentProxy(new Uint8Array(pdfBytes), {
          useSystemFonts: false,
          stopAtErrors: true,
          verbosity: 0,
        }),
        deadline - Date.now(),
      );

      if (pdfProxy.numPages > limits.maxPages) {
        throw new PdfExtractionError(
          'PAGE_LIMIT_EXCEEDED',
          422,
          `PDF exceeds the maximum supported page count (${limits.maxPages})`,
        );
      }

      const pages: RawPageText[] = [];
      let rawCharBudgetUsed = 0;

      for (let pageNumber = 1; pageNumber <= pdfProxy.numPages; pageNumber++) {
        const page = await withTimeout(
          pdfProxy.getPage(pageNumber),
          deadline - Date.now(),
        );

        try {
          const content = await withTimeout(
            page.getTextContent(),
            deadline - Date.now(),
          );
          const rawText = reconstructPageText(content.items);
          rawCharBudgetUsed += rawText.length;

          // Guard against pathological whitespace-less runaway payloads mid-stream.
          if (rawCharBudgetUsed > limits.maxExtractedTextChars * 2) {
            throw new PdfExtractionError(
              'TEXT_LIMIT_EXCEEDED',
              422,
              'Extracted PDF text exceeds the maximum supported character limit',
            );
          }

          pages.push({ pageNumber, rawText });
        } finally {
          page.cleanup();
        }
      }

      return pages;
    } catch (error) {
      throw mapPdfLibraryError(error);
    } finally {
      if (pdfProxy) {
        await pdfProxy.cleanup().catch(() => {});
        await pdfProxy.loadingTask.destroy().catch(() => {});
      }
    }
  }
}
