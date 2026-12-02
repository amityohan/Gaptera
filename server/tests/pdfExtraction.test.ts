import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import {
  PdfExtractionError,
  type ExtractionLimits,
  type PdfTextParser,
} from '../src/services/extraction/extraction.types.js';
import { PdfExtractionService } from '../src/services/extraction/pdfExtraction.service.js';
import { normalizeExtractedPageText } from '../src/services/extraction/textNormalization.js';
import {
  mapPdfLibraryError,
  UnpdfParser,
} from '../src/services/extraction/unpdfParser.js';
import type { MaterialStorage } from '../src/services/storage/storage.interface.js';
import { buildSimplePdf } from './helpers/pdfFixture.js';

function createMemoryStorage(files: Record<string, Buffer>): MaterialStorage {
  return {
    async saveFromTempFile() {},
    async openReadStream(storageKey: string) {
      const data = files[storageKey];
      if (!data) {
        throw new Error('Unexpected missing file');
      }
      return Readable.from(data);
    },
    async delete() {},
    async exists(storageKey: string) {
      return Boolean(files[storageKey]);
    },
  };
}

const DEFAULT_LIMITS: ExtractionLimits = {
  maxFileSizeBytes: 5 * 1024 * 1024,
  maxPages: 50,
  maxExtractedTextChars: 100_000,
  timeoutMs: 10_000,
};

describe('PDF extraction service', () => {
  it('extracts multiple pages with accurate 1-based page numbers and preserves structure', async () => {
    const pdfBytes = buildSimplePdf([
      'Chapter 1: Active Recall\n\nRetrieval strengthens memory traces.',
      'Chapter 2: Spaced Repetition',
      'Chapter 3: Memory Palace',
    ]);
    const storage = createMemoryStorage({ 'multi.pdf': pdfBytes });
    const service = new PdfExtractionService(
      new UnpdfParser(),
      () => DEFAULT_LIMITS,
    );

    const result = await service.extractFromStorage('multi.pdf', storage);

    expect(result.pageCount).toBe(3);
    expect(result.pagesWithText).toBe(3);
    expect(result.hasExtractableText).toBe(true);
    expect(result.pages.map((p) => p.pageNumber)).toEqual([1, 2, 3]);
    expect(result.pages[0].text).toContain('Chapter 1: Active Recall');
    expect(result.pages[0].text).toContain(
      'Retrieval strengthens memory traces.',
    );
    expect(result.pages[0].characterCount).toBe(result.pages[0].text.length);
    expect(result.pages[1].text).toBe('Chapter 2: Spaced Repetition');
    expect(result.pages[2].text).toBe('Chapter 3: Memory Palace');
    expect(result.characterCount).toBe(
      result.pages.reduce((sum, p) => sum + p.characterCount, 0),
    );
  });

  it('preserves empty pages so page numbers remain aligned with the source PDF', async () => {
    const pdfBytes = buildSimplePdf([
      'First page text',
      '',
      'Third page after blank page',
    ]);
    const storage = createMemoryStorage({ 'blank-middle.pdf': pdfBytes });
    const service = new PdfExtractionService(
      new UnpdfParser(),
      () => DEFAULT_LIMITS,
    );

    const result = await service.extractFromStorage('blank-middle.pdf', storage);

    expect(result.pageCount).toBe(3);
    expect(result.pagesWithText).toBe(2);
    expect(result.hasExtractableText).toBe(true);
    expect(result.pages).toEqual([
      {
        pageNumber: 1,
        text: 'First page text',
        characterCount: 'First page text'.length,
      },
      {
        pageNumber: 2,
        text: '',
        characterCount: 0,
      },
      {
        pageNumber: 3,
        text: 'Third page after blank page',
        characterCount: 'Third page after blank page'.length,
      },
    ]);
  });

  it('completes cleanly for PDFs with no extractable text (hasExtractableText: false)', async () => {
    const pdfBytes = buildSimplePdf(['', '']);
    const storage = createMemoryStorage({ 'scanned.pdf': pdfBytes });
    const service = new PdfExtractionService(
      new UnpdfParser(),
      () => DEFAULT_LIMITS,
    );

    const result = await service.extractFromStorage('scanned.pdf', storage);

    expect(result.pageCount).toBe(2);
    expect(result.pagesWithText).toBe(0);
    expect(result.characterCount).toBe(0);
    expect(result.hasExtractableText).toBe(false);
    expect(result.pages).toEqual([
      { pageNumber: 1, text: '', characterCount: 0 },
      { pageNumber: 2, text: '', characterCount: 0 },
    ]);
  });

  it('normalizes whitespace and line breaks conservatively without flattening paragraphs', () => {
    const normalized = normalizeExtractedPageText(
      '  Heading   One \r\n\r\n\r\n\tFirst   paragraph\u0000 line 1  \r  line 2\u00A0\u00A0 \n\n\n\nSecond   paragraph  ',
    );

    expect(normalized).toBe(
      'Heading One\n\nFirst paragraph line 1\nline 2\n\nSecond paragraph',
    );
  });

  it('rejects corrupt or malformed PDFs with INVALID_PDF', async () => {
    const storage = createMemoryStorage({
      'corrupt.pdf': Buffer.from('%PDF-1.4\ncorrupt-payload-without-xref'),
    });
    const service = new PdfExtractionService(
      new UnpdfParser(),
      () => DEFAULT_LIMITS,
    );

    await expect(
      service.extractFromStorage('corrupt.pdf', storage),
    ).rejects.toMatchObject({
      name: 'PdfExtractionError',
      code: 'INVALID_PDF',
      statusCode: 422,
    });
  });

  it('rejects password-protected PDFs with PASSWORD_PROTECTED', async () => {
    const passwordErr = Object.assign(new Error('No password given'), {
      name: 'PasswordException',
    });
    expect(mapPdfLibraryError(passwordErr)).toMatchObject({
      code: 'PASSWORD_PROTECTED',
      statusCode: 422,
    });

    const parser: PdfTextParser = {
      async extractPages() {
        throw mapPdfLibraryError(passwordErr);
      },
    };
    const storage = createMemoryStorage({
      'encrypted.pdf': buildSimplePdf(['Locked']),
    });
    const service = new PdfExtractionService(parser, () => DEFAULT_LIMITS);

    await expect(
      service.extractFromStorage('encrypted.pdf', storage),
    ).rejects.toMatchObject({
      code: 'PASSWORD_PROTECTED',
      statusCode: 422,
    });
  });

  it('enforces configurable page-count limits', async () => {
    const pdfBytes = buildSimplePdf(['Page 1', 'Page 2', 'Page 3']);
    const storage = createMemoryStorage({ 'too-many-pages.pdf': pdfBytes });
    const service = new PdfExtractionService(new UnpdfParser(), () => ({
      ...DEFAULT_LIMITS,
      maxPages: 2,
    }));

    await expect(
      service.extractFromStorage('too-many-pages.pdf', storage),
    ).rejects.toMatchObject({
      code: 'PAGE_LIMIT_EXCEEDED',
      statusCode: 422,
    });
  });

  it('fails without truncating when extracted text exceeds the character limit', async () => {
    const pdfBytes = buildSimplePdf([
      'First page holds plenty of characters for limit testing.',
      'Second page overflows the character budget.',
    ]);
    const storage = createMemoryStorage({ 'too-much-text.pdf': pdfBytes });
    const service = new PdfExtractionService(new UnpdfParser(), () => ({
      ...DEFAULT_LIMITS,
      maxExtractedTextChars: 30,
    }));

    await expect(
      service.extractFromStorage('too-much-text.pdf', storage),
    ).rejects.toMatchObject({
      code: 'TEXT_LIMIT_EXCEEDED',
      statusCode: 422,
    });
  });

  it('enforces bounded stream reading when file size exceeds maxFileSizeBytes', async () => {
    const pdfBytes = buildSimplePdf(['Small valid content']);
    const storage = createMemoryStorage({ 'oversize.pdf': pdfBytes });
    const service = new PdfExtractionService(new UnpdfParser(), () => ({
      ...DEFAULT_LIMITS,
      maxFileSizeBytes: 32,
    }));

    await expect(
      service.extractFromStorage('oversize.pdf', storage),
    ).rejects.toMatchObject({
      code: 'FILE_TOO_LARGE',
      statusCode: 422,
    });
  });

  it('surfaces unexpected parser errors as EXTRACTION_FAILED and handles timeouts cleanly', async () => {
    const storage = createMemoryStorage({
      'any.pdf': buildSimplePdf(['Valid']),
    });

    const failingParser: PdfTextParser = {
      async extractPages() {
        throw new Error('Unexpected native crash');
      },
    };
    const failingService = new PdfExtractionService(
      failingParser,
      () => DEFAULT_LIMITS,
    );

    await expect(
      failingService.extractFromStorage('any.pdf', storage),
    ).rejects.toMatchObject({
      code: 'EXTRACTION_FAILED',
      statusCode: 500,
    });

    expect(new PdfExtractionError('EXTRACTION_FAILED', 500, 'test').code).toBe(
      'EXTRACTION_FAILED',
    );

    const timeoutService = new PdfExtractionService(new UnpdfParser(), () => ({
      ...DEFAULT_LIMITS,
      timeoutMs: 0,
    }));

    await expect(
      timeoutService.extractFromStorage('any.pdf', storage),
    ).rejects.toMatchObject({
      code: 'PROCESSING_TIMEOUT',
      statusCode: 504,
    });
  });
});
