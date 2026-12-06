import mongoose, { Schema, Types, type Document } from 'mongoose';
import type { StructuringProfileConfig } from '../config/structuringProfiles.js';

export interface IActiveBudgetReservation {
  reservationId: string;
  stage: string;
  modelId: string;
  estimatedInputTokens: number;
  maxOutputTokens: number;
  estimatedInputCostUsd: number;
  reservedOutputCostUsd: number;
  totalReservedCostUsd: number;
  createdAt: Date;
}

export interface IGenerationBudgetLedger extends Document {
  userId: Types.ObjectId;
  materialId: Types.ObjectId;
  generationVersion: number;
  profile: StructuringProfileConfig['name'];
  maxCostUsd: number;
  maxRequests: number;
  maxInputTokens: number;
  maxOutputTokens: number;
  spentEstimatedUsd: number;
  uncertainCostUsd: number;
  activeReservedUsd: number;
  activeReservedInputTokens: number;
  activeReservedOutputTokens: number;
  requestsMade: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalThinkingTokens: number;
  totalCachedTokens: number;
  activeReservations: IActiveBudgetReservation[];
  createdAt: Date;
  updatedAt: Date;
}

const activeBudgetReservationSchema = new Schema<IActiveBudgetReservation>(
  {
    reservationId: { type: String, required: true, trim: true },
    stage: { type: String, required: true, trim: true },
    modelId: { type: String, required: true, trim: true },
    estimatedInputTokens: { type: Number, required: true, min: 0 },
    maxOutputTokens: { type: Number, required: true, min: 0 },
    estimatedInputCostUsd: { type: Number, required: true, min: 0 },
    reservedOutputCostUsd: { type: Number, required: true, min: 0 },
    totalReservedCostUsd: { type: Number, required: true, min: 0 },
    createdAt: { type: Date, required: true },
  },
  { _id: false },
);

const generationBudgetLedgerSchema = new Schema<IGenerationBudgetLedger>(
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
    profile: {
      type: String,
      required: true,
      enum: ['economy', 'balanced'],
    },
    maxCostUsd: { type: Number, required: true, min: 0 },
    maxRequests: { type: Number, required: true, min: 1 },
    maxInputTokens: { type: Number, required: true, min: 1 },
    maxOutputTokens: { type: Number, required: true, min: 1 },
    spentEstimatedUsd: { type: Number, required: true, default: 0, min: 0 },
    uncertainCostUsd: { type: Number, required: true, default: 0, min: 0 },
    activeReservedUsd: { type: Number, required: true, default: 0, min: 0 },
    activeReservedInputTokens: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    activeReservedOutputTokens: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    requestsMade: { type: Number, required: true, default: 0, min: 0 },
    totalInputTokens: { type: Number, required: true, default: 0, min: 0 },
    totalOutputTokens: { type: Number, required: true, default: 0, min: 0 },
    totalThinkingTokens: { type: Number, required: true, default: 0, min: 0 },
    totalCachedTokens: { type: Number, required: true, default: 0, min: 0 },
    activeReservations: {
      type: [activeBudgetReservationSchema],
      default: [],
    },
  },
  {
    collection: 'generation_budget_ledgers',
    timestamps: true,
  },
);

generationBudgetLedgerSchema.index(
  { materialId: 1, generationVersion: 1 },
  { unique: true },
);
generationBudgetLedgerSchema.index({ userId: 1, materialId: 1 });

export const GenerationBudgetLedger = mongoose.model<IGenerationBudgetLedger>(
  'GenerationBudgetLedger',
  generationBudgetLedgerSchema,
);
