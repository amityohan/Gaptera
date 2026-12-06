import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';
import {
  pageRangeSchema,
  sourcePageRefSchema,
  toPublicSourcePageRef,
  type IPageRange,
  type ISourcePageRef,
  type PublicSourcePageRef,
} from './sourcePageRef.schema.js';

export type ConceptAttributionStatus =
  | 'grounded'
  | 'uncertain'
  | 'unattributed';

export interface IConceptKeyTerm {
  term: string;
  definition: string;
}

export interface IConceptVisualContext {
  materialVisualAssetId: Types.ObjectId;
  occurrenceId: Types.ObjectId;
  title: string;
  visualType: string;
  takeaway: string;
  pageNumbers: number[];
}

export interface PublicConceptVisualContext {
  materialVisualAssetId: string;
  occurrenceId: string;
  title: string;
  visualType: string;
  takeaway: string;
  pageNumbers: number[];
}

export interface IConcept {
  materialId: Types.ObjectId;
  topicId: Types.ObjectId;
  subtopicId: Types.ObjectId | null;
  userId: Types.ObjectId;
  generationVersion: number;
  slug: string;
  title: string;
  explanation: string;
  keyPoints: string[];
  keyTerms: IConceptKeyTerm[];
  order: number;
  sourcePages: ISourcePageRef[];
  pageRange: IPageRange | null;
  attributionStatus: ConceptAttributionStatus;
  visualContext?: IConceptVisualContext[];
  isUserEdited: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicConcept {
  id: string;
  materialId: string;
  topicId: string;
  subtopicId: string | null;
  generationVersion: number;
  slug: string;
  title: string;
  explanation: string;
  keyPoints: string[];
  keyTerms: IConceptKeyTerm[];
  order: number;
  sourcePages: PublicSourcePageRef[];
  pageRange: IPageRange | null;
  attributionStatus: ConceptAttributionStatus;
  visualContext: PublicConceptVisualContext[];
  isUserEdited: boolean;
  createdAt: string;
  updatedAt: string;
}

const keyTermSchema = new Schema<IConceptKeyTerm>(
  {
    term: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    definition: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
  },
  {
    _id: false,
  },
);

const conceptVisualContextSchema = new Schema<IConceptVisualContext>(
  {
    materialVisualAssetId: {
      type: Schema.Types.ObjectId,
      ref: 'MaterialVisualAsset',
      required: true,
    },
    occurrenceId: {
      type: Schema.Types.ObjectId,
      ref: 'MaterialVisualOccurrence',
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 250 },
    visualType: { type: String, required: true, trim: true, maxlength: 60 },
    takeaway: { type: String, default: '', trim: true, maxlength: 1000 },
    pageNumbers: { type: [Number], default: [] },
  },
  { _id: false },
);

const conceptSchema = new Schema<IConcept>(
  {
    materialId: {
      type: Schema.Types.ObjectId,
      ref: 'Material',
      required: true,
    },
    topicId: {
      type: Schema.Types.ObjectId,
      ref: 'Topic',
      required: true,
    },
    subtopicId: {
      type: Schema.Types.ObjectId,
      ref: 'Subtopic',
      default: null,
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
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 120,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    explanation: {
      type: String,
      required: true,
      trim: true,
      maxlength: 4000,
    },
    keyPoints: {
      type: [String],
      default: [],
    },
    keyTerms: {
      type: [keyTermSchema],
      default: [],
    },
    order: {
      type: Number,
      required: true,
      min: 0,
    },
    sourcePages: {
      type: [sourcePageRefSchema],
      default: [],
    },
    pageRange: {
      type: pageRangeSchema,
      default: null,
    },
    attributionStatus: {
      type: String,
      enum: ['grounded', 'uncertain', 'unattributed'],
      default: 'grounded',
      required: true,
    },
    visualContext: {
      type: [conceptVisualContextSchema],
      default: [],
    },
    isUserEdited: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  {
    collection: 'concepts',
    timestamps: true,
  },
);

conceptSchema.index({ materialId: 1, generationVersion: 1, topicId: 1, order: 1 });
conceptSchema.index(
  { materialId: 1, generationVersion: 1, slug: 1 },
  { unique: true },
);
conceptSchema.index({ userId: 1, materialId: 1, generationVersion: 1 });

export const Concept: Model<IConcept> =
  (mongoose.models.Concept as Model<IConcept> | undefined) ??
  mongoose.model<IConcept>('Concept', conceptSchema);

export function toPublicConcept(
  concept: HydratedDocument<IConcept>,
): PublicConcept {
  return {
    id: String(concept._id),
    materialId: String(concept.materialId),
    topicId: String(concept.topicId),
    subtopicId: concept.subtopicId ? String(concept.subtopicId) : null,
    generationVersion: concept.generationVersion,
    slug: concept.slug,
    title: concept.title,
    explanation: concept.explanation,
    keyPoints: [...(concept.keyPoints ?? [])],
    keyTerms: (concept.keyTerms ?? []).map((item) => ({
      term: item.term,
      definition: item.definition,
    })),
    order: concept.order,
    sourcePages: (concept.sourcePages ?? []).map(toPublicSourcePageRef),
    pageRange: concept.pageRange
      ? {
          startPage: concept.pageRange.startPage,
          endPage: concept.pageRange.endPage,
        }
      : null,
    attributionStatus: concept.attributionStatus,
    visualContext: (concept.visualContext ?? []).map((ctx) => ({
      materialVisualAssetId: String(ctx.materialVisualAssetId),
      occurrenceId: String(ctx.occurrenceId),
      title: ctx.title,
      visualType: ctx.visualType,
      takeaway: ctx.takeaway,
      pageNumbers: [...(ctx.pageNumbers ?? [])],
    })),
    isUserEdited: concept.isUserEdited,
    createdAt: concept.createdAt.toISOString(),
    updatedAt: concept.updatedAt.toISOString(),
  };
}
