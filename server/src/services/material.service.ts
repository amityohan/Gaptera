import crypto from 'node:crypto';
import fs from 'node:fs';
import { Types } from 'mongoose';
import { AiUsageRecord } from '../models/aiUsageRecord.model.js';
import { Concept } from '../models/concept.model.js';
import { ConceptProgress } from '../models/conceptProgress.model.js';
import { ConceptRelationship } from '../models/conceptRelationship.model.js';
import { GenerationBudgetLedger } from '../models/generationBudgetLedger.model.js';
import { LearningSession } from '../models/learningSession.model.js';
import {
  Material,
  toPublicMaterial,
  type MaterialProcessingErrorCode,
  type MaterialStatus,
  type PublicMaterial,
} from '../models/material.model.js';
import { MaterialPage, toPublicMaterialPage, type PublicMaterialPage } from '../models/materialPage.model.js';
import { MaterialStructuringJob } from '../models/materialStructuringJob.model.js';
import { MaterialVisualAsset } from '../models/materialVisualAsset.model.js';
import { MaterialVisualOccurrence } from '../models/materialVisualOccurrence.model.js';
import { PalaceAssignment } from '../models/palaceAssignment.model.js';
import { PalaceRoomPreference } from '../models/palaceRoomPreference.model.js';
import { StructuringStageCache } from '../models/structuringStageCache.model.js';
import { Subject } from '../models/subject.model.js';
import { Subtopic } from '../models/subtopic.model.js';
import { Topic } from '../models/topic.model.js';
import { VisualInterpretation } from '../models/visualInterpretation.model.js';
import { AppError } from '../utils/appError.js';
import {
  hasPdfExtension,
  hasValidPdfSignature,
  isPdfMimeType,
  safeUnlink,
  sanitizeOriginalFileName,
} from '../utils/fileValidation.js';
import { logger } from '../utils/logger.js';
import { PdfExtractionError } from './extraction/extraction.types.js';
import {
  pdfExtractionService,
  type PdfExtractionService,
} from './extraction/pdfExtraction.service.js';
import { materialStorage } from './storage/localFileStorage.service.js';
import { visualAssetStorage } from './storage/localVisualAssetStorage.service.js';
import type { MaterialStorage } from './storage/storage.interface.js';
import type { VisualAssetStorage } from './storage/visualAssetStorage.interface.js';

export interface MaterialDownload {
  stream: NodeJS.ReadableStream;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
}

const CURRENT_FINGERPRINT_VERSION = 1;

export function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export async function uploadMaterial(
  userId: string,
  file: Express.Multer.File | undefined,
  storage: MaterialStorage = materialStorage,
  rawSubjectId?: string | null,
): Promise<PublicMaterial> {
  if (!file) {
    throw new AppError(400, 'A PDF file is required');
  }

  let validatedSubjectId: Types.ObjectId | null = null;
  if (
    rawSubjectId !== undefined &&
    rawSubjectId !== null &&
    rawSubjectId.trim() !== ''
  ) {
    const trimmed = rawSubjectId.trim();
    if (!Types.ObjectId.isValid(trimmed)) {
      throw new AppError(400, 'Invalid subject ID');
    }
    const ownedSubject = await Subject.exists({
      _id: new Types.ObjectId(trimmed),
      userId,
    });
    if (!ownedSubject) {
      throw new AppError(404, 'Subject not found');
    }
    validatedSubjectId = new Types.ObjectId(trimmed);
  }

  try {
    if (file.size <= 0) {
      throw new AppError(400, 'Uploaded PDF file cannot be empty');
    }

    if (
      !hasPdfExtension(file.originalname) ||
      !isPdfMimeType(file.mimetype)
    ) {
      throw new AppError(400, 'Only PDF files are supported');
    }

    const isPdf = await hasValidPdfSignature(file.path);
    if (!isPdf) {
      throw new AppError(400, 'File does not have a valid PDF signature');
    }

    const contentSha256 = await computeFileSha256(file.path);
    const storageKey = `${crypto.randomUUID()}.pdf`;
    await storage.saveFromTempFile(file.path, storageKey);

    try {
      const created = await Material.create({
        userId,
        subjectId: validatedSubjectId,
        originalFileName: sanitizeOriginalFileName(file.originalname),
        storageKey,
        mimeType: 'application/pdf',
        sizeBytes: file.size,
        contentSha256,
        contentFingerprintVersion: CURRENT_FINGERPRINT_VERSION,
        status: 'uploaded',
      });
      return toPublicMaterial(created);
    } catch (error) {
      await storage.delete(storageKey).catch(() => {});
      throw error;
    }
  } finally {
    await safeUnlink(file.path).catch(() => {});
  }
}

export async function listUserMaterials(
  userId: string,
): Promise<PublicMaterial[]> {
  const materials = await Material.find({ userId }).sort({ createdAt: -1 });
  return materials.map(toPublicMaterial);
}

export async function getUserMaterial(
  userId: string,
  materialId: string,
): Promise<PublicMaterial> {
  if (!Types.ObjectId.isValid(materialId)) {
    throw new AppError(400, 'Invalid material ID');
  }

  const material = await Material.findOne({ _id: materialId, userId });
  if (!material) {
    throw new AppError(404, 'Material not found');
  }

  return toPublicMaterial(material);
}

export async function getUserMaterialDownload(
  userId: string,
  materialId: string,
  storage: MaterialStorage = materialStorage,
): Promise<MaterialDownload> {
  if (!Types.ObjectId.isValid(materialId)) {
    throw new AppError(400, 'Invalid material ID');
  }

  const material = await Material.findOne({ _id: materialId, userId });
  if (!material) {
    throw new AppError(404, 'Material not found');
  }

  const stream = await storage.openReadStream(material.storageKey);

  return {
    stream,
    originalFileName: material.originalFileName,
    mimeType: material.mimeType,
    sizeBytes: material.sizeBytes,
  };
}

export async function deleteUserMaterial(
  userId: string,
  materialId: string,
  storage: MaterialStorage = materialStorage,
  visualStorage: VisualAssetStorage = visualAssetStorage,
): Promise<void> {
  if (!Types.ObjectId.isValid(materialId)) {
    throw new AppError(400, 'Invalid material ID');
  }

  const material = await Material.findOne({ _id: materialId, userId });
  if (!material) {
    throw new AppError(404, 'Material not found');
  }

  const visualAssets = await MaterialVisualAsset.find({
    materialId: material._id,
    userId,
  }).select('storageKey');
  const visualKeys = visualAssets
    .map((asset) => asset.storageKey)
    .filter((key) => typeof key === 'string' && key.length > 0);

  await storage.delete(material.storageKey);
  if (visualKeys.length > 0) {
    await visualStorage.deleteMany(visualKeys);
  }
  await AiUsageRecord.deleteMany({ materialId: material._id, userId });
  await StructuringStageCache.deleteMany({ materialId: material._id, userId }).catch(
    () => {},
  );
  await GenerationBudgetLedger.deleteMany({ materialId: material._id, userId });
  await LearningSession.deleteMany({ materialId: material._id, userId });
  await ConceptProgress.deleteMany({ materialId: material._id, userId });
  await PalaceAssignment.deleteMany({ materialId: material._id, userId });
  await PalaceRoomPreference.deleteMany({ materialId: material._id, userId });
  await MaterialStructuringJob.deleteMany({ materialId: material._id, userId });
  await VisualInterpretation.deleteMany({ materialId: material._id, userId });
  await MaterialVisualOccurrence.deleteMany({ materialId: material._id, userId });
  await MaterialVisualAsset.deleteMany({ materialId: material._id, userId });
  await ConceptRelationship.deleteMany({ materialId: material._id, userId });
  await Concept.deleteMany({ materialId: material._id, userId });
  await Subtopic.deleteMany({ materialId: material._id, userId });
  await Topic.deleteMany({ materialId: material._id, userId });
  await MaterialPage.deleteMany({ materialId: material._id, userId });
  await Material.deleteOne({ _id: material._id, userId });
}

export interface ProcessMaterialOutcome {
  material: PublicMaterial;
  failure?: {
    code: MaterialProcessingErrorCode;
    statusCode: number;
    message: string;
  };
}

export interface MaterialPagesResponse {
  materialId: string;
  status: MaterialStatus;
  pages: PublicMaterialPage[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export async function processUserMaterial(
  userId: string,
  materialId: string,
  storage: MaterialStorage = materialStorage,
  extractor: PdfExtractionService = pdfExtractionService,
): Promise<ProcessMaterialOutcome> {
  if (!Types.ObjectId.isValid(materialId)) {
    throw new AppError(400, 'Invalid material ID');
  }

  const claimed = await Material.findOneAndUpdate(
    {
      _id: materialId,
      userId,
      status: { $in: ['uploaded', 'failed'] },
    },
    {
      $set: {
        status: 'processing',
        processingErrorCode: null,
      },
    },
    { new: true },
  );

  if (!claimed) {
    const existing = await Material.findOne({ _id: materialId, userId });
    if (!existing) {
      throw new AppError(404, 'Material not found');
    }

    if (existing.status === 'ready') {
      return { material: toPublicMaterial(existing) };
    }

    throw new AppError(409, 'Material is already being processed');
  }

  try {
    // Clear any stale page records from an earlier interrupted run before writing.
    await MaterialPage.deleteMany({ materialId: claimed._id, userId });

    // Cache-first: if the same user already extracted an identical PDF (by SHA-256),
    // clone its extracted pages safely while keeping full material independence.
    let extraction: {
      pages: Array<{ pageNumber: number; text: string; characterCount: number }>;
      pageCount: number;
      pagesWithText: number;
      characterCount: number;
      hasExtractableText: boolean;
    } | null = null;

    if (claimed.contentSha256) {
      const donorMaterial = await Material.findOne({
        userId,
        _id: { $ne: claimed._id },
        contentSha256: claimed.contentSha256,
        contentFingerprintVersion:
          claimed.contentFingerprintVersion ?? CURRENT_FINGERPRINT_VERSION,
        status: 'ready',
        pageCount: { $gt: 0 },
      }).sort({ extractedAt: -1 });

      if (donorMaterial) {
        const donorPages = await MaterialPage.find({
          materialId: donorMaterial._id,
          userId,
        }).sort({ pageNumber: 1 });

        if (donorPages.length > 0) {
          extraction = {
            pages: donorPages.map((p) => ({
              pageNumber: p.pageNumber,
              text: p.text,
              characterCount: p.characterCount,
            })),
            pageCount: donorMaterial.pageCount ?? donorPages.length,
            pagesWithText:
              donorMaterial.pagesWithText ??
              donorPages.filter((p) => p.characterCount > 0).length,
            characterCount:
              donorMaterial.characterCount ??
              donorPages.reduce((sum, p) => sum + p.characterCount, 0),
            hasExtractableText: Boolean(donorMaterial.hasExtractableText),
          };
        }
      }
    }

    if (!extraction) {
      extraction = await extractor.extractFromStorage(
        claimed.storageKey,
        storage,
      );
    }

    if (extraction.pages.length > 0) {
      await MaterialPage.insertMany(
        extraction.pages.map((page) => ({
          materialId: claimed._id,
          userId: claimed.userId,
          pageNumber: page.pageNumber,
          text: page.text,
          characterCount: page.characterCount,
        })),
        { ordered: true },
      );
    }

    const updated = await Material.findOneAndUpdate(
      { _id: claimed._id, userId },
      {
        $set: {
          status: 'ready',
          pageCount: extraction.pageCount,
          pagesWithText: extraction.pagesWithText,
          characterCount: extraction.characterCount,
          hasExtractableText: extraction.hasExtractableText,
          extractedAt: new Date(),
          processingErrorCode: null,
        },
      },
      { new: true },
    );

    if (!updated) {
      await MaterialPage.deleteMany({
        materialId: claimed._id,
        userId,
      }).catch(() => {});
      throw new AppError(404, 'Material not found');
    }

    return { material: toPublicMaterial(updated) };
  } catch (error) {
    await MaterialPage.deleteMany({
      materialId: claimed._id,
      userId,
    }).catch(() => {});

    const failure =
      error instanceof PdfExtractionError
        ? {
            code: error.code,
            statusCode: error.statusCode,
            message: error.message,
          }
        : error instanceof AppError
          ? {
              code: 'EXTRACTION_FAILED' as const,
              statusCode: error.statusCode,
              message: error.message,
            }
          : {
              code: 'EXTRACTION_FAILED' as const,
              statusCode: 500,
              message: 'Failed to process PDF material',
            };

    logger.error(
      `Material processing failed (${claimed._id}, ${failure.code})`,
      error,
    );

    const failedDoc = await Material.findOneAndUpdate(
      { _id: claimed._id, userId },
      {
        $set: {
          status: 'failed',
          processingErrorCode: failure.code,
          pageCount: null,
          pagesWithText: null,
          characterCount: null,
          hasExtractableText: null,
          extractedAt: null,
        },
      },
      { new: true },
    );

    return {
      material: toPublicMaterial(failedDoc ?? claimed),
      failure,
    };
  }
}

export async function getUserMaterialPages(
  userId: string,
  materialId: string,
  options: { page: number; limit: number },
): Promise<MaterialPagesResponse> {
  if (!Types.ObjectId.isValid(materialId)) {
    throw new AppError(400, 'Invalid material ID');
  }

  const material = await Material.findOne({ _id: materialId, userId });
  if (!material) {
    throw new AppError(404, 'Material not found');
  }

  const skip = (options.page - 1) * options.limit;
  const [pageDocs, totalItems] = await Promise.all([
    MaterialPage.find({ materialId: material._id, userId })
      .sort({ pageNumber: 1 })
      .skip(skip)
      .limit(options.limit),
    MaterialPage.countDocuments({ materialId: material._id, userId }),
  ]);

  const totalPages =
    totalItems === 0 ? 0 : Math.ceil(totalItems / options.limit);

  return {
    materialId: String(material._id),
    status: material.status,
    pages: pageDocs.map(toPublicMaterialPage),
    pagination: {
      page: options.page,
      limit: options.limit,
      totalItems,
      totalPages,
      hasNextPage: options.page < totalPages,
      hasPreviousPage: options.page > 1 && totalPages > 0,
    },
  };
}
