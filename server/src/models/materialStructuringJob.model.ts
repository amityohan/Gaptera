import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';
import type { AvailableStructuringProfile } from '../config/structuringProfiles.js';
import {
  MATERIAL_STRUCTURING_ERROR_CODES,
  type MaterialStructuringErrorCode,
} from './material.model.js';

export type StructuringJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export type StructuringJobStage =
  | 'queued'
  | 'chunking'
  | 'text_analysis'
  | 'visual_selection'
  | 'visual_analysis'
  | 'reconciling'
  | 'validating'
  | 'persisting'
  | 'completed'
  | 'failed';

export type VisualReferenceKind =
  | 'diagram'
  | 'chart'
  | 'table'
  | 'figure'
  | 'image';

/**
 * Candidate reference to a visual element detected strictly from text cues
 * (e.g., "See Figure 3"). Text-only analysis never claims to understand the
 * visual itself; these candidates feed later visual analysis milestones.
 */
export interface IVisualReferenceCandidate {
  pageNumber: number;
  label: string;
  kind: VisualReferenceKind;
  description: string;
  conceptSlugs: string[];
}

export interface IMaterialStructuringJob {
  jobId: string;
  claimToken?: string | null;
  materialId: Types.ObjectId;
  userId: Types.ObjectId;
  generationVersion: number;
  profile: AvailableStructuringProfile;
  regenerate: boolean;
  status: StructuringJobStatus;
  stage: StructuringJobStage;
  attemptCount: number;
  maxAttempts: number;
  leaseExpiresAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  errorCode: MaterialStructuringErrorCode | null;
  errorMessage: string | null;
  totalPages: number;
  totalChunks: number;
  completedChunks: number;
  cacheHits: number;
  cacheMisses: number;
  incompleteCoverage: boolean;
  coveredPageNumbers: number[];
  uncoveredPageNumbers: number[];
  coverageReason: string | null;
  visualReferences: IVisualReferenceCandidate[];
  visualCandidatesTotal?: number;
  visualsAnalyzed?: number;
  visualsSkippedBudget?: number;
  visualCoverageIncomplete?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicMaterialStructuringJob {
  jobId: string;
  materialId: string;
  generationVersion: number;
  profile: AvailableStructuringProfile;
  regenerate: boolean;
  status: StructuringJobStatus;
  stage: StructuringJobStage;
  attemptCount: number;
  maxAttempts: number;
  startedAt: string | null;
  completedAt: string | null;
  errorCode: MaterialStructuringErrorCode | null;
  errorMessage: string | null;
  totalPages: number;
  totalChunks: number;
  completedChunks: number;
  cacheHits: number;
  cacheMisses: number;
  incompleteCoverage: boolean;
  coveredPageNumbers: number[];
  uncoveredPageNumbers: number[];
  coverageReason: string | null;
  visualReferenceCount: number;
  visualCandidatesTotal: number;
  visualsAnalyzed: number;
  visualsSkippedBudget: number;
  visualCoverageIncomplete: boolean;
  createdAt: string;
  updatedAt: string;
}

const visualReferenceCandidateSchema = new Schema<IVisualReferenceCandidate>(
  {
    pageNumber: { type: Number, required: true, min: 1 },
    label: { type: String, required: true, trim: true, maxlength: 200 },
    kind: {
      type: String,
      enum: ['diagram', 'chart', 'table', 'figure', 'image'],
      required: true,
    },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    conceptSlugs: { type: [String], default: [] },
  },
  { _id: false },
);

const materialStructuringJobSchema = new Schema<IMaterialStructuringJob>(
  {
    jobId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    claimToken: {
      type: String,
      default: null,
      trim: true,
    },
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
    generationVersion: {
      type: Number,
      required: true,
      min: 1,
    },
    profile: {
      type: String,
      enum: ['economy', 'balanced'],
      required: true,
    },
    regenerate: {
      type: Boolean,
      default: false,
      required: true,
    },
    status: {
      type: String,
      enum: ['queued', 'running', 'completed', 'failed'],
      default: 'queued',
      required: true,
    },
    stage: {
      type: String,
      enum: [
        'queued',
        'chunking',
        'text_analysis',
        'visual_selection',
        'visual_analysis',
        'reconciling',
        'validating',
        'persisting',
        'completed',
        'failed',
      ],
      default: 'queued',
      required: true,
    },
    attemptCount: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    maxAttempts: {
      type: Number,
      default: 2,
      min: 1,
      required: true,
    },
    leaseExpiresAt: {
      type: Date,
      default: null,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    errorCode: {
      type: String,
      enum: [...MATERIAL_STRUCTURING_ERROR_CODES, null],
      default: null,
    },
    errorMessage: {
      type: String,
      default: null,
      maxlength: 1000,
    },
    totalPages: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    totalChunks: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    completedChunks: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    cacheHits: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    cacheMisses: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    incompleteCoverage: {
      type: Boolean,
      default: false,
      required: true,
    },
    coveredPageNumbers: {
      type: [Number],
      default: [],
    },
    uncoveredPageNumbers: {
      type: [Number],
      default: [],
    },
    coverageReason: {
      type: String,
      default: null,
      maxlength: 500,
    },
    visualReferences: {
      type: [visualReferenceCandidateSchema],
      default: [],
    },
    visualCandidatesTotal: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    visualsAnalyzed: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    visualsSkippedBudget: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    visualCoverageIncomplete: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  {
    collection: 'material_structuring_jobs',
    timestamps: true,
  },
);

materialStructuringJobSchema.index({ status: 1, leaseExpiresAt: 1, createdAt: 1 });
materialStructuringJobSchema.index({ materialId: 1, userId: 1, createdAt: -1 });
materialStructuringJobSchema.index({
  userId: 1,
  materialId: 1,
  generationVersion: 1,
});

export const MaterialStructuringJob: Model<IMaterialStructuringJob> =
  (mongoose.models.MaterialStructuringJob as
    | Model<IMaterialStructuringJob>
    | undefined) ??
  mongoose.model<IMaterialStructuringJob>(
    'MaterialStructuringJob',
    materialStructuringJobSchema,
  );

export function toPublicStructuringJob(
  job: HydratedDocument<IMaterialStructuringJob>,
): PublicMaterialStructuringJob {
  return {
    jobId: job.jobId,
    materialId: String(job.materialId),
    generationVersion: job.generationVersion,
    profile: job.profile,
    regenerate: Boolean(job.regenerate),
    status: job.status,
    stage: job.stage,
    attemptCount: job.attemptCount ?? 0,
    maxAttempts: job.maxAttempts ?? 2,
    startedAt: job.startedAt ? job.startedAt.toISOString() : null,
    completedAt: job.completedAt ? job.completedAt.toISOString() : null,
    errorCode: job.errorCode ?? null,
    errorMessage: job.errorMessage ?? null,
    totalPages: job.totalPages ?? 0,
    totalChunks: job.totalChunks ?? 0,
    completedChunks: job.completedChunks ?? 0,
    cacheHits: job.cacheHits ?? 0,
    cacheMisses: job.cacheMisses ?? 0,
    incompleteCoverage: Boolean(job.incompleteCoverage),
    coveredPageNumbers: [...(job.coveredPageNumbers ?? [])],
    uncoveredPageNumbers: [...(job.uncoveredPageNumbers ?? [])],
    coverageReason: job.coverageReason ?? null,
    visualReferenceCount: job.visualReferences?.length ?? 0,
    visualCandidatesTotal: job.visualCandidatesTotal ?? 0,
    visualsAnalyzed: job.visualsAnalyzed ?? 0,
    visualsSkippedBudget: job.visualsSkippedBudget ?? 0,
    visualCoverageIncomplete: Boolean(job.visualCoverageIncomplete),
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
}
