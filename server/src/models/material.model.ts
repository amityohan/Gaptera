import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';

export type MaterialStatus = 'uploaded' | 'processing' | 'ready' | 'failed';

export type MaterialStructuringStatus =
  | 'idle'
  | 'structuring'
  | 'ready'
  | 'failed';

export type MaterialProcessingErrorCode =
  | 'INVALID_PDF'
  | 'PASSWORD_PROTECTED'
  | 'PAGE_LIMIT_EXCEEDED'
  | 'TEXT_LIMIT_EXCEEDED'
  | 'FILE_TOO_LARGE'
  | 'FILE_NOT_FOUND'
  | 'PROCESSING_TIMEOUT'
  | 'EXTRACTION_FAILED';

export type MaterialStructuringErrorCode =
  | 'EXTRACTION_REQUIRED'
  | 'NO_EXTRACTABLE_TEXT'
  | 'CONTENT_TOO_LARGE'
  | 'PROVIDER_NOT_CONFIGURED'
  | 'INVALID_STRUCTURED_OUTPUT'
  | 'STRUCTURING_TIMEOUT'
  | 'STRUCTURING_FAILED'
  | 'CONFIRMATION_REQUIRED';

export const MATERIAL_PROCESSING_ERROR_CODES: readonly MaterialProcessingErrorCode[] =
  [
    'INVALID_PDF',
    'PASSWORD_PROTECTED',
    'PAGE_LIMIT_EXCEEDED',
    'TEXT_LIMIT_EXCEEDED',
    'FILE_TOO_LARGE',
    'FILE_NOT_FOUND',
    'PROCESSING_TIMEOUT',
    'EXTRACTION_FAILED',
  ];

export const MATERIAL_STRUCTURING_ERROR_CODES: readonly MaterialStructuringErrorCode[] =
  [
    'EXTRACTION_REQUIRED',
    'NO_EXTRACTABLE_TEXT',
    'CONTENT_TOO_LARGE',
    'PROVIDER_NOT_CONFIGURED',
    'INVALID_STRUCTURED_OUTPUT',
    'STRUCTURING_TIMEOUT',
    'STRUCTURING_FAILED',
    'CONFIRMATION_REQUIRED',
  ];

export interface IMaterial {
  userId: Types.ObjectId;
  originalFileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  status: MaterialStatus;
  pageCount: number | null;
  pagesWithText: number | null;
  characterCount: number | null;
  hasExtractableText: boolean | null;
  extractedAt: Date | null;
  processingErrorCode: MaterialProcessingErrorCode | null;
  structuringStatus: MaterialStructuringStatus;
  activeStructuringVersion: number;
  nextStructuringVersion: number;
  structuringErrorCode: MaterialStructuringErrorCode | null;
  structuredAt: Date | null;
  structuringStartedAt: Date | null;
  structuringLeaseExpiresAt: Date | null;
  structuringJobId: string | null;
  topicCount: number | null;
  subtopicCount: number | null;
  conceptCount: number | null;
  relationshipCount: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicMaterial {
  id: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  status: MaterialStatus;
  pageCount: number | null;
  pagesWithText: number | null;
  characterCount: number | null;
  hasExtractableText: boolean | null;
  extractedAt: string | null;
  processingErrorCode: MaterialProcessingErrorCode | null;
  structuringStatus: MaterialStructuringStatus;
  activeStructuringVersion: number;
  structuringErrorCode: MaterialStructuringErrorCode | null;
  structuredAt: string | null;
  topicCount: number | null;
  subtopicCount: number | null;
  conceptCount: number | null;
  relationshipCount: number | null;
  createdAt: string;
  updatedAt: string;
}

const materialSchema = new Schema<IMaterial>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    originalFileName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    storageKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      enum: ['uploaded', 'processing', 'ready', 'failed'],
      default: 'uploaded',
      required: true,
    },
    pageCount: {
      type: Number,
      default: null,
      min: 0,
    },
    pagesWithText: {
      type: Number,
      default: null,
      min: 0,
    },
    characterCount: {
      type: Number,
      default: null,
      min: 0,
    },
    hasExtractableText: {
      type: Boolean,
      default: null,
    },
    extractedAt: {
      type: Date,
      default: null,
    },
    processingErrorCode: {
      type: String,
      enum: [...MATERIAL_PROCESSING_ERROR_CODES, null],
      default: null,
    },
    structuringStatus: {
      type: String,
      enum: ['idle', 'structuring', 'ready', 'failed'],
      default: 'idle',
      required: true,
    },
    activeStructuringVersion: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    nextStructuringVersion: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    structuringErrorCode: {
      type: String,
      enum: [...MATERIAL_STRUCTURING_ERROR_CODES, null],
      default: null,
    },
    structuredAt: {
      type: Date,
      default: null,
    },
    structuringStartedAt: {
      type: Date,
      default: null,
    },
    structuringLeaseExpiresAt: {
      type: Date,
      default: null,
    },
    structuringJobId: {
      type: String,
      default: null,
    },
    topicCount: {
      type: Number,
      default: null,
      min: 0,
    },
    subtopicCount: {
      type: Number,
      default: null,
      min: 0,
    },
    conceptCount: {
      type: Number,
      default: null,
      min: 0,
    },
    relationshipCount: {
      type: Number,
      default: null,
      min: 0,
    },
  },
  {
    collection: 'materials',
    timestamps: true,
  },
);

materialSchema.index({ userId: 1, createdAt: -1 });

export const Material: Model<IMaterial> =
  (mongoose.models.Material as Model<IMaterial> | undefined) ??
  mongoose.model<IMaterial>('Material', materialSchema);

export function toPublicMaterial(
  material: HydratedDocument<IMaterial>,
): PublicMaterial {
  return {
    id: String(material._id),
    originalFileName: material.originalFileName,
    mimeType: material.mimeType,
    sizeBytes: material.sizeBytes,
    status: material.status,
    pageCount: material.pageCount ?? null,
    pagesWithText: material.pagesWithText ?? null,
    characterCount: material.characterCount ?? null,
    hasExtractableText: material.hasExtractableText ?? null,
    extractedAt: material.extractedAt
      ? material.extractedAt.toISOString()
      : null,
    processingErrorCode: material.processingErrorCode ?? null,
    structuringStatus: material.structuringStatus ?? 'idle',
    activeStructuringVersion: material.activeStructuringVersion ?? 0,
    structuringErrorCode: material.structuringErrorCode ?? null,
    structuredAt: material.structuredAt
      ? material.structuredAt.toISOString()
      : null,
    topicCount: material.topicCount ?? null,
    subtopicCount: material.subtopicCount ?? null,
    conceptCount: material.conceptCount ?? null,
    relationshipCount: material.relationshipCount ?? null,
    createdAt: material.createdAt.toISOString(),
    updatedAt: material.updatedAt.toISOString(),
  };
}
