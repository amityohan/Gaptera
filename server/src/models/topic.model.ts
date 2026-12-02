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

export interface ITopic {
  materialId: Types.ObjectId;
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

export interface PublicTopic {
  id: string;
  materialId: string;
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

const topicSchema = new Schema<ITopic>(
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
    collection: 'topics',
    timestamps: true,
  },
);

topicSchema.index({ materialId: 1, generationVersion: 1, order: 1 });
topicSchema.index(
  { materialId: 1, generationVersion: 1, slug: 1 },
  { unique: true },
);
topicSchema.index({ userId: 1, materialId: 1, generationVersion: 1 });

export const Topic: Model<ITopic> =
  (mongoose.models.Topic as Model<ITopic> | undefined) ??
  mongoose.model<ITopic>('Topic', topicSchema);

export function toPublicTopic(topic: HydratedDocument<ITopic>): PublicTopic {
  return {
    id: String(topic._id),
    materialId: String(topic.materialId),
    generationVersion: topic.generationVersion,
    slug: topic.slug,
    title: topic.title,
    summary: topic.summary ?? '',
    order: topic.order,
    sourcePages: (topic.sourcePages ?? []).map(toPublicSourcePageRef),
    pageRange: topic.pageRange
      ? {
          startPage: topic.pageRange.startPage,
          endPage: topic.pageRange.endPage,
        }
      : null,
    isUserEdited: topic.isUserEdited,
    createdAt: topic.createdAt.toISOString(),
    updatedAt: topic.updatedAt.toISOString(),
  };
}
