import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';
import type {
  ConceptGapStatus,
  EvaluationConfidence,
} from './learningSession.model.js';
import { resolveEffectiveRevisionSchedule } from '../services/learning/revisionScheduler.js';

export type ProgressTrend = 'improved' | 'regressed' | 'steady' | 'new';

export interface IConceptProgress {
  userId: Types.ObjectId;
  materialId: Types.ObjectId;
  generationVersion: number;
  conceptId: Types.ObjectId;
  conceptSlug: string;
  conceptTitle: string;
  topicId: Types.ObjectId;
  topicTitle: string;
  latestStatus: ConceptGapStatus;
  previousStatus: ConceptGapStatus | null;
  latestConfidence: EvaluationConfidence;
  attemptCount: number;
  coveredCount: number;
  partialCount: number;
  incorrectCount: number;
  missingCount: number;
  lastAssessedAt: Date;
  latestSessionId: Types.ObjectId;
  processedSessionIds: Types.ObjectId[];
  nextRevisionAt: Date | null;
  revisionIntervalMinutes: number;
  consecutiveCoveredCount: number;
  lastReviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicConceptProgress {
  id: string;
  materialId: string;
  generationVersion: number;
  conceptId: string;
  conceptSlug: string;
  conceptTitle: string;
  topicId: string;
  topicTitle: string;
  latestStatus: ConceptGapStatus;
  previousStatus: ConceptGapStatus | null;
  trend: ProgressTrend;
  latestConfidence: EvaluationConfidence;
  attemptCount: number;
  coveredCount: number;
  partialCount: number;
  incorrectCount: number;
  missingCount: number;
  lastAssessedAt: string;
  latestSessionId: string;
  sourcePages: number[];
  nextRevisionAt: string | null;
  revisionIntervalMinutes: number;
  consecutiveCoveredCount: number;
  lastReviewedAt: string | null;
  isDueForRevision: boolean;
}

const STATUS_RANK: Record<ConceptGapStatus, number> = {
  incorrect: 0,
  missing: 1,
  partial: 2,
  covered: 3,
};

export function computeProgressTrend(
  latestStatus: ConceptGapStatus,
  previousStatus: ConceptGapStatus | null,
): ProgressTrend {
  if (!previousStatus) {
    return 'new';
  }
  const diff = STATUS_RANK[latestStatus] - STATUS_RANK[previousStatus];
  if (diff > 0) return 'improved';
  if (diff < 0) return 'regressed';
  return 'steady';
}

const conceptProgressSchema = new Schema<IConceptProgress>(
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
    conceptId: {
      type: Schema.Types.ObjectId,
      ref: 'Concept',
      required: true,
    },
    conceptSlug: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    conceptTitle: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    topicId: {
      type: Schema.Types.ObjectId,
      ref: 'Topic',
      required: true,
    },
    topicTitle: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    latestStatus: {
      type: String,
      enum: ['covered', 'partial', 'incorrect', 'missing'],
      required: true,
    },
    previousStatus: {
      type: String,
      enum: ['covered', 'partial', 'incorrect', 'missing', null],
      default: null,
    },
    latestConfidence: {
      type: String,
      enum: ['high', 'medium', 'low'],
      required: true,
    },
    attemptCount: { type: Number, required: true, default: 1, min: 1 },
    coveredCount: { type: Number, required: true, default: 0, min: 0 },
    partialCount: { type: Number, required: true, default: 0, min: 0 },
    incorrectCount: { type: Number, required: true, default: 0, min: 0 },
    missingCount: { type: Number, required: true, default: 0, min: 0 },
    lastAssessedAt: { type: Date, required: true },
    latestSessionId: {
      type: Schema.Types.ObjectId,
      ref: 'LearningSession',
      required: true,
    },
    processedSessionIds: {
      type: [Schema.Types.ObjectId],
      default: [],
      required: true,
    },
    nextRevisionAt: {
      type: Date,
      default: null,
    },
    revisionIntervalMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    consecutiveCoveredCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastReviewedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'concept_progress',
    timestamps: true,
  },
);

conceptProgressSchema.index(
  { userId: 1, materialId: 1, generationVersion: 1, conceptId: 1 },
  { unique: true },
);
conceptProgressSchema.index({ userId: 1, materialId: 1, generationVersion: 1 });
conceptProgressSchema.index({ userId: 1, nextRevisionAt: 1 });

export const ConceptProgress: Model<IConceptProgress> =
  (mongoose.models.ConceptProgress as Model<IConceptProgress> | undefined) ??
  mongoose.model<IConceptProgress>('ConceptProgress', conceptProgressSchema);

export function toPublicConceptProgress(
  doc: HydratedDocument<IConceptProgress>,
  sourcePages: number[] = [],
  now: Date = new Date(),
): PublicConceptProgress {
  const schedule = resolveEffectiveRevisionSchedule(doc);
  return {
    id: String(doc._id),
    materialId: String(doc.materialId),
    generationVersion: doc.generationVersion,
    conceptId: String(doc.conceptId),
    conceptSlug: doc.conceptSlug,
    conceptTitle: doc.conceptTitle,
    topicId: String(doc.topicId),
    topicTitle: doc.topicTitle,
    latestStatus: doc.latestStatus,
    previousStatus: doc.previousStatus ?? null,
    trend: computeProgressTrend(doc.latestStatus, doc.previousStatus ?? null),
    latestConfidence: doc.latestConfidence,
    attemptCount: doc.attemptCount,
    coveredCount: doc.coveredCount,
    partialCount: doc.partialCount,
    incorrectCount: doc.incorrectCount,
    missingCount: doc.missingCount,
    lastAssessedAt: doc.lastAssessedAt.toISOString(),
    latestSessionId: String(doc.latestSessionId),
    sourcePages,
    nextRevisionAt: schedule.nextRevisionAt.toISOString(),
    revisionIntervalMinutes: schedule.revisionIntervalMinutes,
    consecutiveCoveredCount: schedule.consecutiveCoveredCount,
    lastReviewedAt: schedule.lastReviewedAt.toISOString(),
    isDueForRevision: schedule.nextRevisionAt.getTime() <= now.getTime(),
  };
}
