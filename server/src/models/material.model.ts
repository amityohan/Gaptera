import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';

export type MaterialStatus = 'uploaded' | 'processing' | 'ready' | 'failed';

export type MaterialVisualExtractionStatus =
  | 'idle'
  | 'ready'
  | 'partial'
  | 'failed';

export type MaterialVisualExtractionErrorCode =
  | 'EXTRACTION_REQUIRED'
  | 'FILE_NOT_FOUND'
  | 'INVALID_PDF'
  | 'PASSWORD_PROTECTED'
  | 'VISUAL_LIMIT_EXCEEDED'
  | 'VISUAL_EXTRACTION_FAILED';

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
  | 'PROVIDER_AUTH_FAILED'
  | 'MODEL_UNSUPPORTED'
  | 'MODEL_UNAVAILABLE_FOR_TIER'
  | 'PROVIDER_RATE_LIMITED'
  | 'PROVIDER_QUOTA_EXCEEDED'
  | 'BUDGET_EXCEEDED'
  | 'INCOMPLETE_COVERAGE'
  | 'PROFILE_NOT_AVAILABLE'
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

export const MATERIAL_VISUAL_EXTRACTION_ERROR_CODES: readonly MaterialVisualExtractionErrorCode[] =
  [
    'EXTRACTION_REQUIRED',
    'FILE_NOT_FOUND',
    'INVALID_PDF',
    'PASSWORD_PROTECTED',
    'VISUAL_LIMIT_EXCEEDED',
    'VISUAL_EXTRACTION_FAILED',
  ];

export const MATERIAL_STRUCTURING_ERROR_CODES: readonly MaterialStructuringErrorCode[] =
  [
    'EXTRACTION_REQUIRED',
    'NO_EXTRACTABLE_TEXT',
    'CONTENT_TOO_LARGE',
    'PROVIDER_NOT_CONFIGURED',
    'PROVIDER_AUTH_FAILED',
    'MODEL_UNSUPPORTED',
    'MODEL_UNAVAILABLE_FOR_TIER',
    'PROVIDER_RATE_LIMITED',
    'PROVIDER_QUOTA_EXCEEDED',
    'BUDGET_EXCEEDED',
    'INCOMPLETE_COVERAGE',
    'PROFILE_NOT_AVAILABLE',
    'INVALID_STRUCTURED_OUTPUT',
    'STRUCTURING_TIMEOUT',
    'STRUCTURING_FAILED',
    'CONFIRMATION_REQUIRED',
  ];

export interface IMaterial {
  userId: Types.ObjectId;
  subjectId?: Types.ObjectId | null;
  representativePalaceTopicId?: Types.ObjectId | null;
  originalFileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  contentSha256?: string | null;
  contentFingerprintVersion?: number;
  structuringCompatibilityKey?: string | null;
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
  structuringClaimToken?: string | null;
  topicCount: number | null;
  subtopicCount: number | null;
  conceptCount: number | null;
  relationshipCount: number | null;
  visualExtractionStatus: MaterialVisualExtractionStatus;
  visualAssetCount: number | null;
  visualExtractedAt: Date | null;
  visualExtractionErrorCode: MaterialVisualExtractionErrorCode | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicMaterial {
  id: string;
  subjectId: string | null;
  representativePalaceTopicId: string | null;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  contentSha256: string | null;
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
  visualExtractionStatus: MaterialVisualExtractionStatus;
  visualAssetCount: number | null;
  visualExtractedAt: string | null;
  visualExtractionErrorCode: MaterialVisualExtractionErrorCode | null;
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
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: 'Subject',
      default: null,
    },
    representativePalaceTopicId: {
      type: Schema.Types.ObjectId,
      ref: 'Topic',
      default: null,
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
    contentSha256: {
      type: String,
      default: null,
      trim: true,
    },
    contentFingerprintVersion: {
      type: Number,
      default: 1,
      min: 1,
    },
    structuringCompatibilityKey: {
      type: String,
      default: null,
      trim: true,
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
    structuringClaimToken: {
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
    visualExtractionStatus: {
      type: String,
      enum: ['idle', 'ready', 'partial', 'failed'],
      default: 'idle',
      required: true,
    },
    visualAssetCount: {
      type: Number,
      default: null,
      min: 0,
    },
    visualExtractedAt: {
      type: Date,
      default: null,
    },
    visualExtractionErrorCode: {
      type: String,
      enum: [...MATERIAL_VISUAL_EXTRACTION_ERROR_CODES, null],
      default: null,
    },
  },
  {
    collection: 'materials',
    timestamps: true,
  },
);

materialSchema.index({ userId: 1, createdAt: -1 });
materialSchema.index({ userId: 1, subjectId: 1, createdAt: -1 });
materialSchema.index({ userId: 1, contentSha256: 1 });

export const Material: Model<IMaterial> =
  (mongoose.models.Material as Model<IMaterial> | undefined) ??
  mongoose.model<IMaterial>('Material', materialSchema);

export function toPublicMaterial(
  material: HydratedDocument<IMaterial>,
): PublicMaterial {
  return {
    id: String(material._id),
    subjectId: material.subjectId ? String(material.subjectId) : null,
    representativePalaceTopicId: material.representativePalaceTopicId
      ? String(material.representativePalaceTopicId)
      : null,
    originalFileName: material.originalFileName,
    mimeType: material.mimeType,
    sizeBytes: material.sizeBytes,
    contentSha256: material.contentSha256 ?? null,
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
    visualExtractionStatus: material.visualExtractionStatus ?? 'idle',
    visualAssetCount: material.visualAssetCount ?? null,
    visualExtractedAt: material.visualExtractedAt
      ? material.visualExtractedAt.toISOString()
      : null,
    visualExtractionErrorCode: material.visualExtractionErrorCode ?? null,
    createdAt: material.createdAt.toISOString(),
    updatedAt: material.updatedAt.toISOString(),
  };
}
