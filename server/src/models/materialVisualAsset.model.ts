import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';
import type { VisualAssetMimeType } from '../services/storage/visualAssetStorage.interface.js';
import type { PublicMaterialVisualOccurrence } from './materialVisualOccurrence.model.js';

export type VisualAssetType =
  | 'embedded_image'
  | 'vector_region'
  | 'rendered_region'
  | 'full_page_fallback';

export type VisualExtractionMethod =
  | 'unpdf_extract_images'
  | 'pdf_vector_cluster_crop'
  | 'pdf_page_region_render'
  | 'pdf_full_page_render';

export type VisualAssetExtractionStatus = 'ready' | 'failed';

export interface INormalizedVisualBbox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface IMaterialVisualAsset {
  materialId: Types.ObjectId;
  userId: Types.ObjectId;
  contentHash: string;
  storageKey: string;
  mimeType: VisualAssetMimeType;
  width: number;
  height: number;
  sizeBytes: number;
  extractionStatus: VisualAssetExtractionStatus;
  extractedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicMaterialVisualAsset {
  id: string;
  materialId: string;
  contentHash: string;
  mimeType: VisualAssetMimeType;
  width: number;
  height: number;
  sizeBytes: number;
  extractionStatus: VisualAssetExtractionStatus;
  extractedAt: string;
  createdAt: string;
  occurrenceCount: number;
  occurrences: PublicMaterialVisualOccurrence[];
}

export const normalizedBboxSchema = new Schema<INormalizedVisualBbox>(
  {
    x: { type: Number, required: true, min: 0, max: 1 },
    y: { type: Number, required: true, min: 0, max: 1 },
    width: { type: Number, required: true, min: 0, max: 1 },
    height: { type: Number, required: true, min: 0, max: 1 },
  },
  { _id: false },
);

const materialVisualAssetSchema = new Schema<IMaterialVisualAsset>(
  {
    materialId: {
      type: Schema.Types.ObjectId,
      ref: 'Material',
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    contentHash: {
      type: String,
      required: true,
      trim: true,
    },
    storageKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    mimeType: {
      type: String,
      enum: ['image/png', 'image/webp', 'image/jpeg'],
      required: true,
    },
    width: {
      type: Number,
      required: true,
      min: 1,
    },
    height: {
      type: Number,
      required: true,
      min: 1,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
    },
    extractionStatus: {
      type: String,
      enum: ['ready', 'failed'],
      default: 'ready',
      required: true,
    },
    extractedAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: 'material_visual_assets',
    timestamps: true,
  },
);

materialVisualAssetSchema.index(
  { materialId: 1, contentHash: 1 },
  { unique: true },
);
materialVisualAssetSchema.index({ userId: 1, materialId: 1 });

export const MaterialVisualAsset: Model<IMaterialVisualAsset> =
  (mongoose.models.MaterialVisualAsset as
    | Model<IMaterialVisualAsset>
    | undefined) ??
  mongoose.model<IMaterialVisualAsset>(
    'MaterialVisualAsset',
    materialVisualAssetSchema,
  );

export function toPublicMaterialVisualAsset(
  asset: HydratedDocument<IMaterialVisualAsset>,
  occurrences: PublicMaterialVisualOccurrence[] = [],
): PublicMaterialVisualAsset {
  return {
    id: String(asset._id),
    materialId: String(asset.materialId),
    contentHash: asset.contentHash,
    mimeType: asset.mimeType,
    width: asset.width,
    height: asset.height,
    sizeBytes: asset.sizeBytes,
    extractionStatus: asset.extractionStatus,
    extractedAt: asset.extractedAt.toISOString(),
    createdAt: asset.createdAt.toISOString(),
    occurrenceCount: occurrences.length,
    occurrences,
  };
}
