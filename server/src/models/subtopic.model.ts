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

export interface ISubtopic {
  materialId: Types.ObjectId;
  topicId: Types.ObjectId;
  userId: Types.ObjectId;
  generationVersion: number;
  slug: string;
  title: string;
  summary: string;
  order: number;
  sourcePages: ISourcePageRef[];
  pageRange: IPageRange | null;
  isUserEdited: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicSubtopic {
  id: string;
  materialId: string;
  topicId: string;
  generationVersion: number;
  slug: string;
  title: string;
  summary: string;
  order: number;
  sourcePages: PublicSourcePageRef[];
  pageRange: IPageRange | null;
  isUserEdited: boolean;
  createdAt: string;
  updatedAt: string;
}

const subtopicSchema = new Schema<ISubtopic>(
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
    summary: {
      type: String,
      default: '',
      trim: true,
      maxlength: 1500,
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
    isUserEdited: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  {
    collection: 'subtopics',
    timestamps: true,
  },
);

subtopicSchema.index({ topicId: 1, order: 1 });
subtopicSchema.index(
  { materialId: 1, generationVersion: 1, topicId: 1, slug: 1 },
  { unique: true },
);
subtopicSchema.index({ userId: 1, materialId: 1, generationVersion: 1 });

export const Subtopic: Model<ISubtopic> =
  (mongoose.models.Subtopic as Model<ISubtopic> | undefined) ??
  mongoose.model<ISubtopic>('Subtopic', subtopicSchema);

export function toPublicSubtopic(
  subtopic: HydratedDocument<ISubtopic>,
): PublicSubtopic {
  return {
    id: String(subtopic._id),
    materialId: String(subtopic.materialId),
    topicId: String(subtopic.topicId),
    generationVersion: subtopic.generationVersion,
    slug: subtopic.slug,
    title: subtopic.title,
    summary: subtopic.summary ?? '',
    order: subtopic.order,
    sourcePages: (subtopic.sourcePages ?? []).map(toPublicSourcePageRef),
    pageRange: subtopic.pageRange
      ? {
          startPage: subtopic.pageRange.startPage,
          endPage: subtopic.pageRange.endPage,
        }
      : null,
    isUserEdited: subtopic.isUserEdited,
    createdAt: subtopic.createdAt.toISOString(),
    updatedAt: subtopic.updatedAt.toISOString(),
  };
}
