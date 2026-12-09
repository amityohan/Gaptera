import mongoose, {
  Schema,
  type Model,
  type Types,
} from 'mongoose';
import type { AvailableStructuringProfile } from '../config/structuringProfiles.js';

export interface IStructuringStageCache {
  userId: Types.ObjectId;
  materialId?: Types.ObjectId | null;
  cacheKey: string;
  stage: string;
  inputContentHash: string;
  promptVersion: string;
  schemaVersion: string;
  modelId: string;
  profile: AvailableStructuringProfile;
  configHash: string;
  payload: Record<string, unknown>;
  expiresAt: Date;
  lastAccessedAt: Date;
  hitCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const structuringStageCacheSchema = new Schema<IStructuringStageCache>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    materialId: {
      type: Schema.Types.ObjectId,
      ref: 'Material',
      default: null,
    },
    cacheKey: {
      type: String,
      required: true,
      trim: true,
    },
    stage: {
      type: String,
      required: true,
      trim: true,
    },
    inputContentHash: {
      type: String,
      required: true,
      trim: true,
    },
    promptVersion: {
      type: String,
      required: true,
      trim: true,
    },
    schemaVersion: {
      type: String,
      required: true,
      trim: true,
    },
    modelId: {
      type: String,
      required: true,
      trim: true,
    },
    profile: {
      type: String,
      enum: ['economy', 'balanced'],
      required: true,
    },
    configHash: {
      type: String,
      required: true,
      trim: true,
    },
    payload: {
      type: Schema.Types.Mixed,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    lastAccessedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    hitCount: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
  },
  {
    collection: 'structuring_stage_cache',
    timestamps: true,
  },
);

// Strict tenant-scoped uniqueness: one user's cache entry can never be looked up by another user.
structuringStageCacheSchema.index({ userId: 1, cacheKey: 1 }, { unique: true });
structuringStageCacheSchema.index({ userId: 1, materialId: 1 });
structuringStageCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
structuringStageCacheSchema.index({ lastAccessedAt: 1 });

export const StructuringStageCache: Model<IStructuringStageCache> =
  (mongoose.models.StructuringStageCache as
    | Model<IStructuringStageCache>
    | undefined) ??
  mongoose.model<IStructuringStageCache>(
    'StructuringStageCache',
    structuringStageCacheSchema,
  );
