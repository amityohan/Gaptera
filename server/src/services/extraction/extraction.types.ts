import type { MaterialProcessingErrorCode } from '../../models/material.model.js';

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  characterCount: number;
}

export interface ExtractionResult {
  pages: ExtractedPage[];
  pageCount: number;
  pagesWithText: number;
  characterCount: number;
  hasExtractableText: boolean;
}

export interface ExtractionLimits {
  maxFileSizeBytes: number;
  maxPages: number;
  maxExtractedTextChars: number;
  timeoutMs: number;
}

export interface RawPageText {
  pageNumber: number;
  rawText: string;
}

export interface PdfTextParser {
  extractPages(
    pdfBytes: Uint8Array,
    limits: Pick<
      ExtractionLimits,
      'maxPages' | 'maxExtractedTextChars' | 'timeoutMs'
    >,
  ): Promise<RawPageText[]>;
}

/**
 * Controlled extraction failure carrying a safe client-facing error code.
 */
export class PdfExtractionError extends Error {
  readonly code: MaterialProcessingErrorCode;
  readonly statusCode: number;

  constructor(
    code: MaterialProcessingErrorCode,
    statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'PdfExtractionError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
