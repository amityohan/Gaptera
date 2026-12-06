import type {
  MaterialVisualExtractionErrorCode,
  MaterialVisualExtractionStatus,
} from '../../models/material.model.js';
import type {
  INormalizedVisualBbox,
  PublicMaterialVisualAsset,
  VisualAssetType,
  VisualExtractionMethod,
} from '../../models/materialVisualAsset.model.js';
import type { PublicMaterialVisualOccurrence } from '../../models/materialVisualOccurrence.model.js';
import type { VisualAssetMimeType } from '../storage/visualAssetStorage.interface.js';

export interface VisualExtractionLimits {
  maxFileSizeBytes: number;
  maxPages: number;
  maxDimensionPx: number;
  maxAssetBytes: number;
  maxTotalBytesPerMaterial: number;
  renderDpi: number;
  outputFormat: 'png' | 'webp';
}

export interface DetectedVisualCandidate {
  assetType: VisualAssetType;
  extractionMethod: VisualExtractionMethod;
  mimeType: VisualAssetMimeType;
  buffer: Buffer;
  width: number;
  height: number;
  sizeBytes: number;
  contentHash: string;
  bbox: INormalizedVisualBbox | null;
  nearbyCaption: string | null;
}

export interface PageVisualDetectionResult {
  pageNumber: number;
  candidates: DetectedVisualCandidate[];
  skippedDueToLimit: number;
  warnings: string[];
}

export interface VisualDetectionBatchResult {
  totalPdfPages: number;
  inspectedPages: number;
  pageResults: PageVisualDetectionResult[];
  failedPages: Array<{ pageNumber: number; reason: string }>;
  limitReached: boolean;
  warnings: string[];
}

export interface PdfVisualDetectorInterface {
  detectFromPdfBytes(
    pdfBytes: Uint8Array,
    limits: VisualExtractionLimits,
    signal?: AbortSignal,
  ): Promise<VisualDetectionBatchResult>;
}

export interface VisualExtractionReport {
  materialId: string;
  status: MaterialVisualExtractionStatus;
  reusedExisting: boolean;
  totalPdfPages: number;
  pagesInspected: number;
  assetsCreated: number;
  assetsReused: number;
  filesDeduplicated: number;
  occurrencesCreated: number;
  occurrencesReused: number;
  occurrencesDeduplicated: number;
  assetsSkippedLimit: number;
  totalBytesStored: number;
  failedPages: Array<{ pageNumber: number; reason: string }>;
  warnings: string[];
  assets: PublicMaterialVisualAsset[];
  occurrences: PublicMaterialVisualOccurrence[];
}

/**
 * Controlled visual extraction error carrying a safe client-facing error code.
 */
export class VisualExtractionError extends Error {
  readonly code: MaterialVisualExtractionErrorCode;
  readonly statusCode: number;

  constructor(
    code: MaterialVisualExtractionErrorCode,
    statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'VisualExtractionError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
