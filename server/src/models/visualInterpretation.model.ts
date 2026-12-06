import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';
import {
  sourcePageRefSchema,
  toPublicSourcePageRef,
  type ISourcePageRef,
  type PublicSourcePageRef,
} from './sourcePageRef.schema.js';

export type VisualClassification =
  | 'essential'
  | 'supporting'
  | 'decorative'
  | 'uncertain';

export type VisualAnalysisStatus = 'analyzed' | 'budget_skipped';

export type VisualResolutionTier = 'low' | 'medium' | 'high';

export type VisualInterpretationType =
  | 'diagram'
  | 'flowchart'
  | 'chart'
  | 'graph'
  | 'illustration'
  | 'table'
  | 'figure'
  | 'image'
  | 'other';

export type VisualInterpretationConfidence = 'high' | 'medium' | 'low';

export interface IVisualComponentRelationship {
  from: string;
  to: string;
  relation: string;
}

export interface IVisualInterpretation {
  materialId: Types.ObjectId;
  userId: Types.ObjectId;
  generationVersion: number;
  materialVisualAssetId: Types.ObjectId;
  occurrenceIds: Types.ObjectId[];
  primaryOccurrenceId: Types.ObjectId;
  analysisStatus: VisualAnalysisStatus;
  classification: VisualClassification;
  resolutionTier: VisualResolutionTier | null;
  title: string;
  visualType: VisualInterpretationType;
  visibleDescription: string;
  inferredMeaning: string;
  undeterminedAspects: string[];
  labelsAndComponents: string[];
  componentRelationships: IVisualComponentRelationship[];
  educationalTakeaway: string;
  confidence: VisualInterpretationConfidence;
  relatedTopicIds: Types.ObjectId[];
  relatedConceptIds: Types.ObjectId[];
  sourcePages: ISourcePageRef[];
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicVisualInterpretation {
  id: string;
  materialId: string;
  generationVersion: number;
  materialVisualAssetId: string;
  occurrenceIds: string[];
  primaryOccurrenceId: string;
  analysisStatus: VisualAnalysisStatus;
  classification: VisualClassification;
  resolutionTier: VisualResolutionTier | null;
  title: string;
  visualType: VisualInterpretationType;
  visibleDescription: string;
  inferredMeaning: string;
  undeterminedAspects: string[];
  labelsAndComponents: string[];
  componentRelationships: IVisualComponentRelationship[];
  educationalTakeaway: string;
  confidence: VisualInterpretationConfidence;
  relatedTopicIds: string[];
  relatedConceptIds: string[];
  sourcePages: PublicSourcePageRef[];
  createdAt: string;
  updatedAt: string;
}

const visualComponentRelationshipSchema =
  new Schema<IVisualComponentRelationship>(
    {
      from: { type: String, required: true, trim: true, maxlength: 200 },
      to: { type: String, required: true, trim: true, maxlength: 200 },
      relation: { type: String, required: true, trim: true, maxlength: 300 },
    },
    { _id: false },
  );

const visualInterpretationSchema = new Schema<IVisualInterpretation>(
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
    generationVersion: {
      type: Number,
      required: true,
      min: 1,
    },
    materialVisualAssetId: {
      type: Schema.Types.ObjectId,
      ref: 'MaterialVisualAsset',
      required: true,
    },
    occurrenceIds: {
      type: [Schema.Types.ObjectId],
      ref: 'MaterialVisualOccurrence',
      default: [],
      required: true,
    },
    primaryOccurrenceId: {
      type: Schema.Types.ObjectId,
      ref: 'MaterialVisualOccurrence',
      required: true,
    },
    analysisStatus: {
      type: String,
      enum: ['analyzed', 'budget_skipped'],
      required: true,
    },
    classification: {
      type: String,
      enum: ['essential', 'supporting', 'decorative', 'uncertain'],
      required: true,
    },
    resolutionTier: {
      type: String,
      enum: ['low', 'medium', 'high', null],
      default: null,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 250,
    },
    visualType: {
      type: String,
      enum: [
        'diagram',
        'flowchart',
        'chart',
        'graph',
        'illustration',
        'table',
        'figure',
        'image',
        'other',
      ],
      required: true,
    },
    visibleDescription: {
      type: String,
      default: '',
      trim: true,
      maxlength: 3000,
    },
    inferredMeaning: {
      type: String,
      default: '',
      trim: true,
      maxlength: 2000,
    },
    undeterminedAspects: {
      type: [String],
      default: [],
    },
    labelsAndComponents: {
      type: [String],
      default: [],
    },
    componentRelationships: {
      type: [visualComponentRelationshipSchema],
      default: [],
    },
    educationalTakeaway: {
      type: String,
      default: '',
      trim: true,
      maxlength: 2000,
    },
    confidence: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium',
      required: true,
    },
    relatedTopicIds: {
      type: [Schema.Types.ObjectId],
      ref: 'Topic',
      default: [],
    },
    relatedConceptIds: {
      type: [Schema.Types.ObjectId],
      ref: 'Concept',
      default: [],
    },
    sourcePages: {
      type: [sourcePageRefSchema],
      default: [],
    },
  },
  {
    collection: 'visual_interpretations',
    timestamps: true,
  },
);

visualInterpretationSchema.index(
  { materialId: 1, generationVersion: 1, materialVisualAssetId: 1 },
  { unique: true },
);
visualInterpretationSchema.index({
  userId: 1,
  materialId: 1,
  generationVersion: 1,
});
visualInterpretationSchema.index({
  materialId: 1,
  generationVersion: 1,
  relatedConceptIds: 1,
});

export const VisualInterpretation: Model<IVisualInterpretation> =
  (mongoose.models.VisualInterpretation as
    | Model<IVisualInterpretation>
    | undefined) ??
  mongoose.model<IVisualInterpretation>(
    'VisualInterpretation',
    visualInterpretationSchema,
  );

export function toPublicVisualInterpretation(
  doc: HydratedDocument<IVisualInterpretation>,
): PublicVisualInterpretation {
  return {
    id: String(doc._id),
    materialId: String(doc.materialId),
    generationVersion: doc.generationVersion,
    materialVisualAssetId: String(doc.materialVisualAssetId),
    occurrenceIds: (doc.occurrenceIds ?? []).map(String),
    primaryOccurrenceId: String(doc.primaryOccurrenceId),
    analysisStatus: doc.analysisStatus,
    classification: doc.classification,
    resolutionTier: doc.resolutionTier ?? null,
    title: doc.title,
    visualType: doc.visualType,
    visibleDescription: doc.visibleDescription ?? '',
    inferredMeaning: doc.inferredMeaning ?? '',
    undeterminedAspects: [...(doc.undeterminedAspects ?? [])],
    labelsAndComponents: [...(doc.labelsAndComponents ?? [])],
    componentRelationships: (doc.componentRelationships ?? []).map((rel) => ({
      from: rel.from,
      to: rel.to,
      relation: rel.relation,
    })),
    educationalTakeaway: doc.educationalTakeaway ?? '',
    confidence: doc.confidence,
    relatedTopicIds: (doc.relatedTopicIds ?? []).map(String),
    relatedConceptIds: (doc.relatedConceptIds ?? []).map(String),
    sourcePages: (doc.sourcePages ?? []).map(toPublicSourcePageRef),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
