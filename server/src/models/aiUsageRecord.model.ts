import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';
import type { AvailableStructuringProfile } from '../config/structuringProfiles.js';

export type AiUsageOutcome =
  | 'succeeded'
  | 'failed'
  | 'timeout_uncertain'
  | 'budget_rejected'
  | 'cache_hit'
  | 'deduplicated';

export type AiUsageCacheStatus = 'hit' | 'miss' | 'bypass';

export interface IModalityTokenCount {
  modality: string;
  tokenCount: number;
}

export interface IAiUsageRecord {
  userId: Types.ObjectId;
  materialId: Types.ObjectId;
  generationVersion: number;
  stage: string;
  chunkId: string | null;
  provider: string;
  modelId: string;
  profile: AvailableStructuringProfile;
  pricingVersion: string;
  cacheStatus: AiUsageCacheStatus;
  incompleteCoverage: boolean;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cachedTokens: number;
  estimatedTokensAvoided?: number;
  retryCount?: number;
  modalityTokenBreakdown: IModalityTokenCount[];
  estimatedCostUsd: number;
  actualBilledCostUsd: number | null;
  reservedCostUsd: number;
  uncertainCostUsd: number;
  outcome: AiUsageOutcome;
  errorCode: string | null;
  durationMs: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicAiUsageRecord {
  id: string;
  materialId: string;
  generationVersion: number;
  stage: string;
  chunkId: string | null;
  provider: string;
  modelId: string;
  profile: AvailableStructuringProfile;
  pricingVersion: string;
  cacheStatus: AiUsageCacheStatus;
  incompleteCoverage: boolean;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cachedTokens: number;
  estimatedTokensAvoided: number;
  retryCount: number;
  modalityTokenBreakdown: IModalityTokenCount[];
  estimatedCostUsd: number;
  actualBilledCostUsd: number | null;
  reservedCostUsd: number;
  uncertainCostUsd: number;
  outcome: AiUsageOutcome;
  errorCode: string | null;
  durationMs: number;
  createdAt: string;
}

const modalityTokenSchema = new Schema<IModalityTokenCount>(
  {
    modality: {
      type: String,
      required: true,
      trim: true,
    },
    tokenCount: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false },
);

const aiUsageRecordSchema = new Schema<IAiUsageRecord>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    materialId: {
      type: Schema.Types.ObjectId,
      ref: 'Material',
      required: true,
    },
    generationVersion: {
      type: Number,
      required: true,
      min: 1,
    },
    stage: {
      type: String,
      required: true,
      trim: true,
    },
    chunkId: {
      type: String,
      default: null,
      trim: true,
    },
    provider: {
      type: String,
      required: true,
      default: 'gemini',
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
    pricingVersion: {
      type: String,
      required: true,
      trim: true,
    },
    cacheStatus: {
      type: String,
      enum: ['hit', 'miss', 'bypass'],
      default: 'miss',
      required: true,
    },
    incompleteCoverage: {
      type: Boolean,
      default: false,
      required: true,
    },
    inputTokens: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    outputTokens: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    thinkingTokens: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    cachedTokens: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    estimatedTokensAvoided: {
      type: Number,
      min: 0,
      default: 0,
    },
    retryCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    modalityTokenBreakdown: {
      type: [modalityTokenSchema],
      default: [],
    },
    estimatedCostUsd: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    actualBilledCostUsd: {
      type: Number,
      min: 0,
      default: null,
    },
    reservedCostUsd: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    uncertainCostUsd: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    outcome: {
      type: String,
      enum: [
        'succeeded',
        'failed',
        'timeout_uncertain',
        'budget_rejected',
        'cache_hit',
        'deduplicated',
      ],
      required: true,
    },
    errorCode: {
      type: String,
      default: null,
    },
    durationMs: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
  },
  {
    collection: 'ai_usage_records',
    timestamps: true,
  },
);

aiUsageRecordSchema.index({ userId: 1, materialId: 1, createdAt: -1 });
aiUsageRecordSchema.index({ materialId: 1, generationVersion: 1 });
aiUsageRecordSchema.index({ userId: 1, stage: 1, createdAt: -1 });
aiUsageRecordSchema.index({ createdAt: -1 });

export const AiUsageRecord: Model<IAiUsageRecord> =
  (mongoose.models.AiUsageRecord as Model<IAiUsageRecord> | undefined) ??
  mongoose.model<IAiUsageRecord>('AiUsageRecord', aiUsageRecordSchema);

export function toPublicAiUsageRecord(
  record: HydratedDocument<IAiUsageRecord>,
): PublicAiUsageRecord {
  return {
    id: String(record._id),
    materialId: String(record.materialId),
    generationVersion: record.generationVersion,
    stage: record.stage,
    chunkId: record.chunkId ?? null,
    provider: record.provider,
    modelId: record.modelId,
    profile: record.profile,
    pricingVersion: record.pricingVersion,
    cacheStatus: record.cacheStatus ?? 'miss',
    incompleteCoverage: Boolean(record.incompleteCoverage),
    inputTokens: record.inputTokens,
    outputTokens: record.outputTokens,
    thinkingTokens: record.thinkingTokens,
    cachedTokens: record.cachedTokens,
    estimatedTokensAvoided: record.estimatedTokensAvoided ?? 0,
    retryCount: record.retryCount ?? 0,
    modalityTokenBreakdown: (record.modalityTokenBreakdown ?? []).map((item) => ({
      modality: item.modality,
      tokenCount: item.tokenCount,
    })),
    estimatedCostUsd: record.estimatedCostUsd,
    actualBilledCostUsd: record.actualBilledCostUsd ?? null,
    reservedCostUsd: record.reservedCostUsd,
    uncertainCostUsd: record.uncertainCostUsd,
    outcome: record.outcome,
    errorCode: record.errorCode ?? null,
    durationMs: record.durationMs,
    createdAt: record.createdAt.toISOString(),
  };
}
