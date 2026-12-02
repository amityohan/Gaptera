import { env } from '../../config/env.js';
import { AppError } from '../../utils/appError.js';
import type { MaterialStorage } from '../storage/storage.interface.js';
import {
  PdfExtractionError,
  type ExtractedPage,
  type ExtractionLimits,
  type ExtractionResult,
  type PdfTextParser,
} from './extraction.types.js';
import { normalizeExtractedPageText } from './textNormalization.js';
import { UnpdfParser } from './unpdfParser.js';

function getConfiguredExtractionLimits(): ExtractionLimits {
  return {
    maxFileSizeBytes: env.maxMaterialSizeBytes,
    maxPages: env.maxPdfPages,
    maxExtractedTextChars: env.maxExtractedTextChars,
    timeoutMs: env.extractionTimeoutMs,
  };
}

/**
 * Reads a readable stream into a Uint8Array while enforcing an upper byte bound
 * so untrusted PDFs cannot exhaust server memory.
 */
async function readStreamWithLimit(
  stream: NodeJS.ReadableStream,
  maxBytes: number,
): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of stream) {
    const bufferChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += bufferChunk.length;

    if (totalBytes > maxBytes) {
      const destroyable = stream as NodeJS.ReadableStream & {
        destroy?: () => void;
      };
      destroyable.destroy?.();
      throw new PdfExtractionError(
        'FILE_TOO_LARGE',
        422,
        'PDF file exceeds the maximum supported processing size',
      );
    }

    chunks.push(bufferChunk);
  }

  return new Uint8Array(Buffer.concat(chunks, totalBytes));
}

export class PdfExtractionService {
  constructor(
    private readonly parser: PdfTextParser = new UnpdfParser(),
    private readonly limitsProvider: () => ExtractionLimits = getConfiguredExtractionLimits,
  ) {}

  async extractFromStorage(
    storageKey: string,
    storage: MaterialStorage,
  ): Promise<ExtractionResult> {
    const limits = this.limitsProvider();

    let stream: NodeJS.ReadableStream;
    try {
      stream = await storage.openReadStream(storageKey);
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 404) {
        throw new PdfExtractionError(
          'FILE_NOT_FOUND',
          404,
          'Material file not found',
        );
      }
      throw new PdfExtractionError(
        'EXTRACTION_FAILED',
        500,
        'Failed to read stored PDF file',
      );
    }

    const pdfBytes = await readStreamWithLimit(stream, limits.maxFileSizeBytes);

    let rawPages;
    try {
      rawPages = await this.parser.extractPages(pdfBytes, {
        maxPages: limits.maxPages,
        maxExtractedTextChars: limits.maxExtractedTextChars,
        timeoutMs: limits.timeoutMs,
      });
    } catch (error) {
      if (error instanceof PdfExtractionError) {
        throw error;
      }
      throw new PdfExtractionError(
        'EXTRACTION_FAILED',
        500,
        'Failed to extract text from PDF',
      );
    }

    if (rawPages.length > limits.maxPages) {
      throw new PdfExtractionError(
        'PAGE_LIMIT_EXCEEDED',
        422,
        `PDF exceeds the maximum supported page count (${limits.maxPages})`,
      );
    }

    const pages: ExtractedPage[] = [];
    let totalCharacterCount = 0;
    let pagesWithText = 0;

    for (const [index, rawPage] of rawPages.entries()) {
      const pageNumber = rawPage.pageNumber ?? index + 1;
      const text = normalizeExtractedPageText(rawPage.rawText);
      const characterCount = text.length;

      totalCharacterCount += characterCount;
      if (totalCharacterCount > limits.maxExtractedTextChars) {
        throw new PdfExtractionError(
          'TEXT_LIMIT_EXCEEDED',
          422,
          'Extracted PDF text exceeds the maximum supported character limit',
        );
      }

      if (characterCount > 0) {
        pagesWithText += 1;
      }

      pages.push({
        pageNumber,
        text,
        characterCount,
      });
    }

    return {
      pages,
      pageCount: pages.length,
      pagesWithText,
      characterCount: totalCharacterCount,
      hasExtractableText: pagesWithText > 0,
    };
  }
}

export const pdfExtractionService = new PdfExtractionService();
