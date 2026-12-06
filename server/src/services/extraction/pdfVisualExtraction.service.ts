import crypto from 'node:crypto';
import { Types, type HydratedDocument } from 'mongoose';
import { env } from '../../config/env.js';
import { Material } from '../../models/material.model.js';
import { MaterialPage } from '../../models/materialPage.model.js';
import {
  MaterialVisualAsset,
  toPublicMaterialVisualAsset,
  type IMaterialVisualAsset,
  type PublicMaterialVisualAsset,
  type VisualAssetType,
  type VisualExtractionMethod,
} from '../../models/materialVisualAsset.model.js';
import {
  MaterialVisualOccurrence,
  VISUAL_EXTRACTION_METHOD_PRIORITY,
  areOccurrenceBboxesEquivalent,
  buildOccurrenceBboxKey,
  pickPreferredExtractionMethod,
  sortExtractionMethods,
  toPublicMaterialVisualOccurrence,
  type IMaterialVisualOccurrence,
  type PublicMaterialVisualOccurrence,
} from '../../models/materialVisualOccurrence.model.js';
import { AppError } from '../../utils/appError.js';
import { logger } from '../../utils/logger.js';
import type { MaterialStorage } from '../storage/storage.interface.js';
import { materialStorage } from '../storage/localFileStorage.service.js';
import type { VisualAssetStorage } from '../storage/visualAssetStorage.interface.js';
import { visualAssetStorage } from '../storage/localVisualAssetStorage.service.js';
import { PdfVisualDetector } from './pdfVisualDetector.js';
import {
  VisualExtractionError,
  type PdfVisualDetectorInterface,
  type VisualExtractionLimits,
  type VisualExtractionReport,
} from './visualExtraction.types.js';

function getConfiguredVisualLimits(): VisualExtractionLimits {
  return {
    maxFileSizeBytes: env.maxMaterialSizeBytes,
    maxPages: env.maxVisualExtractionPages,
    maxDimensionPx: env.maxVisualAssetDimensionPx,
    maxAssetBytes: env.maxVisualAssetBytes,
    maxTotalBytesPerMaterial: env.maxMaterialVisualBytes,
    renderDpi: env.visualRenderDpi,
    outputFormat: env.visualOutputFormat,
  };
}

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
      throw new VisualExtractionError(
        'VISUAL_LIMIT_EXCEEDED',
        422,
        'PDF file exceeds maximum supported size for visual extraction',
      );
    }
    chunks.push(bufferChunk);
  }

  return new Uint8Array(Buffer.concat(chunks, totalBytes));
}

function extensionForMimeType(mimeType: string): 'png' | 'webp' | 'jpg' {
  if (mimeType === 'image/webp') {
    return 'webp';
  }
  if (mimeType === 'image/jpeg') {
    return 'jpg';
  }
  return 'png';
}

function makeAssetPageBucketKey(
  assetId: Types.ObjectId | string,
  pageNumber: number,
): string {
  return `${String(assetId)}::${pageNumber}`;
}

function methodsEqual(
  a: VisualExtractionMethod[],
  b: VisualExtractionMethod[],
): boolean {
  return a.length === b.length && a.every((item, idx) => item === b[idx]);
}

function assemblePublicVisuals(
  assets: HydratedDocument<IMaterialVisualAsset>[],
  occurrences: HydratedDocument<IMaterialVisualOccurrence>[],
): {
  assets: PublicMaterialVisualAsset[];
  occurrences: PublicMaterialVisualOccurrence[];
} {
  const publicOccurrences = occurrences.map(toPublicMaterialVisualOccurrence);
  const occurrencesByAssetId = new Map<string, PublicMaterialVisualOccurrence[]>();

  for (const occ of publicOccurrences) {
    const list = occurrencesByAssetId.get(occ.materialVisualAssetId);
    if (list) {
      list.push(occ);
    } else {
      occurrencesByAssetId.set(occ.materialVisualAssetId, [occ]);
    }
  }

  const publicAssets = assets
    .map((asset) =>
      toPublicMaterialVisualAsset(
        asset,
        occurrencesByAssetId.get(String(asset._id)) ?? [],
      ),
    )
    .sort((a, b) => {
      const pageA = a.occurrences[0]?.pageNumber ?? Number.MAX_SAFE_INTEGER;
      const pageB = b.occurrences[0]?.pageNumber ?? Number.MAX_SAFE_INTEGER;
      if (pageA !== pageB) {
        return pageA - pageB;
      }
      return a.createdAt.localeCompare(b.createdAt);
    });

  return {
    assets: publicAssets,
    occurrences: publicOccurrences,
  };
}

export interface ExtractMaterialVisualsOptions {
  forceReextract?: boolean;
  signal?: AbortSignal;
}

export interface VisualAssetStream {
  stream: NodeJS.ReadableStream;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
}

/**
 * Orchestrates idempotent local PDF visual extraction, content-hash deduplicated
 * physical asset storage (`MaterialVisualAsset`), and extraction-method-independent
 * per-page occurrence tracking (`MaterialVisualOccurrence`).
 */
export class PdfVisualExtractionService {
  constructor(
    private readonly pdfStorage: MaterialStorage = materialStorage,
    private readonly assetStorage: VisualAssetStorage = visualAssetStorage,
    private readonly detector: PdfVisualDetectorInterface = new PdfVisualDetector(),
    private readonly limitsProvider: () => VisualExtractionLimits = getConfiguredVisualLimits,
  ) {}

  async extractMaterialVisuals(
    userId: string,
    materialId: string,
    options: ExtractMaterialVisualsOptions = {},
  ): Promise<VisualExtractionReport> {
    if (!Types.ObjectId.isValid(materialId)) {
      throw new AppError(400, 'Invalid material ID');
    }

    const material = await Material.findOne({ _id: materialId, userId });
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    if (material.status !== 'ready') {
      throw new VisualExtractionError(
        'EXTRACTION_REQUIRED',
        422,
        'PDF text extraction must complete before extracting visual assets',
      );
    }

    const [existingAssets, existingOccurrences] = await Promise.all([
      MaterialVisualAsset.find({
        materialId: material._id,
        userId,
      }).sort({ createdAt: 1 }),
      MaterialVisualOccurrence.find({
        materialId: material._id,
        userId,
      }).sort({ pageNumber: 1, createdAt: 1 }),
    ]);

    if (!options.forceReextract && material.visualExtractionStatus === 'ready') {
      const totalBytes = existingAssets.reduce((sum, a) => sum + a.sizeBytes, 0);
      const assembled = assemblePublicVisuals(
        existingAssets,
        existingOccurrences,
      );
      return {
        materialId: String(material._id),
        status: 'ready',
        reusedExisting: true,
        totalPdfPages: material.pageCount ?? 0,
        pagesInspected: material.pageCount ?? 0,
        assetsCreated: 0,
        assetsReused: existingAssets.length,
        filesDeduplicated: 0,
        occurrencesCreated: 0,
        occurrencesReused: existingOccurrences.length,
        occurrencesDeduplicated: 0,
        assetsSkippedLimit: 0,
        totalBytesStored: totalBytes,
        failedPages: [],
        warnings: [],
        assets: assembled.assets,
        occurrences: assembled.occurrences,
      };
    }

    const limits = this.limitsProvider();

    let stream: NodeJS.ReadableStream;
    try {
      stream = await this.pdfStorage.openReadStream(material.storageKey);
    } catch (error) {
      const code =
        error instanceof AppError && error.statusCode === 404
          ? 'FILE_NOT_FOUND'
          : 'VISUAL_EXTRACTION_FAILED';
      const status = code === 'FILE_NOT_FOUND' ? 404 : 500;
      const message =
        code === 'FILE_NOT_FOUND'
          ? 'Source PDF file not found'
          : 'Failed to read stored PDF for visual extraction';

      await Material.updateOne(
        { _id: material._id, userId },
        {
          $set: {
            visualExtractionStatus: 'failed',
            visualExtractionErrorCode: code,
          },
        },
      );
      throw new VisualExtractionError(code, status, message);
    }

    const newlyStoredKeys: string[] = [];
    const createdAssetIds: Types.ObjectId[] = [];
    const createdOccurrenceIds: Types.ObjectId[] = [];

    try {
      const pdfBytes = await readStreamWithLimit(stream, limits.maxFileSizeBytes);
      const detection = await this.detector.detectFromPdfBytes(
        pdfBytes,
        limits,
        options.signal,
      );

      const pageDocs = await MaterialPage.find({
        materialId: material._id,
        userId,
      }).select('_id pageNumber');
      const pageIdByNumber = new Map<number, Types.ObjectId>(
        pageDocs.map((p) => [p.pageNumber, p._id]),
      );

      if (options.forceReextract) {
        if (existingAssets.length > 0) {
          await this.assetStorage.deleteMany(
            existingAssets.map((asset) => asset.storageKey),
          );
        }
        await MaterialVisualOccurrence.deleteMany({
          materialId: material._id,
          userId,
        });
        await MaterialVisualAsset.deleteMany({
          materialId: material._id,
          userId,
        });
      }

      const activeAssets = options.forceReextract ? [] : existingAssets;
      const activeOccurrences = options.forceReextract
        ? []
        : existingOccurrences;

      const assetByHash = new Map<
        string,
        HydratedDocument<IMaterialVisualAsset>
      >();
      let runningBytes = 0;
      for (const asset of activeAssets) {
        assetByHash.set(asset.contentHash, asset);
        runningBytes += asset.sizeBytes;
      }

      const preExistingHashes = new Set<string>(assetByHash.keys());
      const seenHashesThisRun = new Set<string>();

      const occurrencesByAssetPage = new Map<
        string,
        HydratedDocument<IMaterialVisualOccurrence>[]
      >();
      const preExistingOccurrenceIds = new Set<string>();
      for (const occ of activeOccurrences) {
        preExistingOccurrenceIds.add(String(occ._id));
        const bucketKey = makeAssetPageBucketKey(
          occ.materialVisualAssetId,
          occ.pageNumber,
        );
        const list = occurrencesByAssetPage.get(bucketKey);
        if (list) {
          list.push(occ);
        } else {
          occurrencesByAssetPage.set(bucketKey, [occ]);
        }
      }
      const seenOccurrenceIdsThisRun = new Set<string>();

      let assetsCreated = 0;
      let assetsReused = 0;
      let filesDeduplicated = 0;
      let occurrencesCreated = 0;
      let occurrencesReused = 0;
      let occurrencesDeduplicated = 0;
      let assetsSkippedLimit = detection.pageResults.reduce(
        (sum, pageRes) => sum + pageRes.skippedDueToLimit,
        0,
      );
      let limitReached = detection.limitReached;
      const allWarnings = [
        ...detection.warnings,
        ...detection.pageResults.flatMap((pageRes) => pageRes.warnings),
      ];

      for (const pageRes of detection.pageResults) {
        for (const candidate of pageRes.candidates) {
          let assetDoc = assetByHash.get(candidate.contentHash);

          if (assetDoc) {
            if (seenHashesThisRun.has(candidate.contentHash)) {
              filesDeduplicated += 1;
            } else if (preExistingHashes.has(candidate.contentHash)) {
              assetsReused += 1;
              seenHashesThisRun.add(candidate.contentHash);
            }
          } else {
            if (
              runningBytes + candidate.sizeBytes >
              limits.maxTotalBytesPerMaterial
            ) {
              limitReached = true;
              assetsSkippedLimit += 1;
              allWarnings.push(
                `Page ${pageRes.pageNumber}: stopped storing visuals because material visual storage ceiling (${limits.maxTotalBytesPerMaterial} bytes) was reached`,
              );
              continue;
            }

            const ext = extensionForMimeType(candidate.mimeType);
            const storageKey = `${String(material._id)}_${crypto.randomUUID()}.${ext}`;

            await this.assetStorage.saveBuffer(
              candidate.buffer,
              storageKey,
              candidate.mimeType,
            );
            newlyStoredKeys.push(storageKey);

            assetDoc = await MaterialVisualAsset.create({
              materialId: material._id,
              userId: material.userId,
              contentHash: candidate.contentHash,
              storageKey,
              mimeType: candidate.mimeType,
              width: candidate.width,
              height: candidate.height,
              sizeBytes: candidate.sizeBytes,
              extractionStatus: 'ready',
              extractedAt: new Date(),
            });

            createdAssetIds.push(assetDoc._id);
            assetByHash.set(candidate.contentHash, assetDoc);
            seenHashesThisRun.add(candidate.contentHash);
            runningBytes += candidate.sizeBytes;
            assetsCreated += 1;
          }

          const bboxKey = buildOccurrenceBboxKey(candidate.bbox);
          const bucketKey = makeAssetPageBucketKey(
            assetDoc._id,
            pageRes.pageNumber,
          );
          const bucket = occurrencesByAssetPage.get(bucketKey) ?? [];
          const existingOccurrence = bucket.find(
            (occ) =>
              occ.bboxKey === bboxKey ||
              areOccurrenceBboxesEquivalent(occ.bbox, candidate.bbox),
          );

          if (existingOccurrence) {
            const currentMethods =
              existingOccurrence.extractionMethods &&
              existingOccurrence.extractionMethods.length > 0
                ? existingOccurrence.extractionMethods
                : [existingOccurrence.extractionMethod];
            const mergedMethods = sortExtractionMethods([
              ...currentMethods,
              candidate.extractionMethod,
            ]);
            const preferredMethod = pickPreferredExtractionMethod(mergedMethods);
            const incomingHigherPriority =
              VISUAL_EXTRACTION_METHOD_PRIORITY[candidate.extractionMethod] <
              VISUAL_EXTRACTION_METHOD_PRIORITY[
                existingOccurrence.extractionMethod
              ];

            const nextMethod: VisualExtractionMethod = incomingHigherPriority
              ? preferredMethod
              : existingOccurrence.extractionMethod;
            const nextAssetType: VisualAssetType = incomingHigherPriority
              ? candidate.assetType
              : existingOccurrence.assetType;
            const nextCaption =
              !existingOccurrence.nearbyCaption && candidate.nearbyCaption
                ? candidate.nearbyCaption
                : existingOccurrence.nearbyCaption ?? null;

            const changed =
              nextMethod !== existingOccurrence.extractionMethod ||
              !methodsEqual(currentMethods, mergedMethods) ||
              nextAssetType !== existingOccurrence.assetType ||
              nextCaption !== (existingOccurrence.nearbyCaption ?? null);

            if (changed) {
              await MaterialVisualOccurrence.updateOne(
                { _id: existingOccurrence._id, userId },
                {
                  $set: {
                    extractionMethod: nextMethod,
                    extractionMethods: mergedMethods,
                    assetType: nextAssetType,
                    nearbyCaption: nextCaption,
                  },
                },
              );
              existingOccurrence.extractionMethod = nextMethod;
              existingOccurrence.extractionMethods = mergedMethods;
              existingOccurrence.assetType = nextAssetType;
              existingOccurrence.nearbyCaption = nextCaption;
            }

            const existingId = String(existingOccurrence._id);
            if (seenOccurrenceIdsThisRun.has(existingId)) {
              occurrencesDeduplicated += 1;
            } else if (preExistingOccurrenceIds.has(existingId)) {
              occurrencesReused += 1;
              seenOccurrenceIdsThisRun.add(existingId);
            } else {
              occurrencesDeduplicated += 1;
            }
            continue;
          }

          const createdOccurrence = await MaterialVisualOccurrence.create({
            materialVisualAssetId: assetDoc._id,
            materialId: material._id,
            userId: material.userId,
            pageNumber: pageRes.pageNumber,
            materialPageId: pageIdByNumber.get(pageRes.pageNumber) ?? null,
            assetType: candidate.assetType,
            bbox: candidate.bbox,
            bboxKey,
            extractionMethod: candidate.extractionMethod,
            extractionMethods: [candidate.extractionMethod],
            nearbyCaption: candidate.nearbyCaption,
          });

          createdOccurrenceIds.push(createdOccurrence._id);
          bucket.push(createdOccurrence);
          occurrencesByAssetPage.set(bucketKey, bucket);
          seenOccurrenceIdsThisRun.add(String(createdOccurrence._id));
          occurrencesCreated += 1;
        }
      }

      const [finalAssets, finalOccurrences] = await Promise.all([
        MaterialVisualAsset.find({
          materialId: material._id,
          userId,
        }).sort({ createdAt: 1 }),
        MaterialVisualOccurrence.find({
          materialId: material._id,
          userId,
        }).sort({ pageNumber: 1, createdAt: 1 }),
      ]);

      const finalStatus =
        detection.failedPages.length > 0 || limitReached || assetsSkippedLimit > 0
          ? 'partial'
          : 'ready';
      const errorCode =
        limitReached || assetsSkippedLimit > 0
          ? 'VISUAL_LIMIT_EXCEEDED'
          : detection.failedPages.length > 0
            ? 'VISUAL_EXTRACTION_FAILED'
            : null;

      await Material.updateOne(
        { _id: material._id, userId },
        {
          $set: {
            visualExtractionStatus: finalStatus,
            visualAssetCount: finalAssets.length,
            visualExtractedAt: new Date(),
            visualExtractionErrorCode: errorCode,
          },
        },
      );

      const assembled = assemblePublicVisuals(finalAssets, finalOccurrences);

      return {
        materialId: String(material._id),
        status: finalStatus,
        reusedExisting: false,
        totalPdfPages: detection.totalPdfPages,
        pagesInspected: detection.inspectedPages,
        assetsCreated,
        assetsReused,
        filesDeduplicated,
        occurrencesCreated,
        occurrencesReused,
        occurrencesDeduplicated,
        assetsSkippedLimit,
        totalBytesStored: runningBytes,
        failedPages: detection.failedPages,
        warnings: allWarnings,
        assets: assembled.assets,
        occurrences: assembled.occurrences,
      };
    } catch (error) {
      // Roll back newly written files & DB rows from this failed extraction attempt
      await this.assetStorage.deleteMany(newlyStoredKeys).catch((cleanupErr) => {
        logger.error(
          `Failed to delete partial visual asset files for material ${material._id}`,
          cleanupErr,
        );
      });
      if (createdOccurrenceIds.length > 0) {
        await MaterialVisualOccurrence.deleteMany({
          _id: { $in: createdOccurrenceIds },
          userId,
        }).catch(() => {});
      }
      if (createdAssetIds.length > 0) {
        await MaterialVisualAsset.deleteMany({
          _id: { $in: createdAssetIds },
          userId,
        }).catch(() => {});
      }

      const mapped =
        error instanceof VisualExtractionError
          ? error
          : new VisualExtractionError(
              'VISUAL_EXTRACTION_FAILED',
              500,
              'Failed to extract visuals from PDF',
            );

      await Material.updateOne(
        { _id: material._id, userId },
        {
          $set: {
            visualExtractionStatus: 'failed',
            visualExtractionErrorCode: mapped.code,
          },
        },
      ).catch(() => {});

      throw mapped;
    }
  }

  async listMaterialVisualAssets(
    userId: string,
    materialId: string,
  ): Promise<{
    materialId: string;
    visualExtractionStatus: string;
    visualAssetCount: number;
    occurrenceCount: number;
    assets: PublicMaterialVisualAsset[];
    occurrences: PublicMaterialVisualOccurrence[];
  }> {
    if (!Types.ObjectId.isValid(materialId)) {
      throw new AppError(400, 'Invalid material ID');
    }

    const material = await Material.findOne({ _id: materialId, userId });
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const [assets, occurrences] = await Promise.all([
      MaterialVisualAsset.find({
        materialId: material._id,
        userId,
      }).sort({ createdAt: 1 }),
      MaterialVisualOccurrence.find({
        materialId: material._id,
        userId,
      }).sort({ pageNumber: 1, createdAt: 1 }),
    ]);

    const assembled = assemblePublicVisuals(assets, occurrences);

    return {
      materialId: String(material._id),
      visualExtractionStatus: material.visualExtractionStatus ?? 'idle',
      visualAssetCount: assembled.assets.length,
      occurrenceCount: assembled.occurrences.length,
      assets: assembled.assets,
      occurrences: assembled.occurrences,
    };
  }

  async getMaterialVisualAssetStream(
    userId: string,
    materialId: string,
    visualId: string,
  ): Promise<VisualAssetStream> {
    if (!Types.ObjectId.isValid(materialId)) {
      throw new AppError(400, 'Invalid material ID');
    }
    if (!Types.ObjectId.isValid(visualId)) {
      throw new AppError(400, 'Invalid visual asset ID');
    }

    const material = await Material.findOne({ _id: materialId, userId });
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const asset = await MaterialVisualAsset.findOne({
      _id: visualId,
      materialId: material._id,
      userId,
    });
    if (!asset) {
      throw new AppError(404, 'Visual asset not found');
    }

    const stream = await this.assetStorage.openReadStream(asset.storageKey);
    const ext = extensionForMimeType(asset.mimeType);
    return {
      stream,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      fileName: `visual-${String(asset._id)}.${ext}`,
    };
  }
}

export const pdfVisualExtractionService = new PdfVisualExtractionService();
