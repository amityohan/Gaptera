import { Schema, type Types } from 'mongoose';

export type SourceConfidence = 'high' | 'medium' | 'low';

export interface ISourcePageRef {
  pageNumber: number;
  materialPageId: Types.ObjectId;
  excerpt: string;
  confidence: SourceConfidence;
}

export interface PublicSourcePageRef {
  pageNumber: number;
  excerpt: string;
  confidence: SourceConfidence;
}

export interface IPageRange {
  startPage: number;
  endPage: number;
}

export const SOURCE_CONFIDENCES: readonly SourceConfidence[] = [
  'high',
  'medium',
  'low',
];

export const sourcePageRefSchema = new Schema<ISourcePageRef>(
  {
    pageNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    materialPageId: {
      type: Schema.Types.ObjectId,
      ref: 'MaterialPage',
      required: true,
    },
    excerpt: {
      type: String,
      default: '',
      trim: true,
      maxlength: 300,
    },
    confidence: {
      type: String,
      enum: [...SOURCE_CONFIDENCES],
      default: 'high',
      required: true,
    },
  },
  {
    _id: false,
  },
);

export const pageRangeSchema = new Schema<IPageRange>(
  {
    startPage: {
      type: Number,
      required: true,
      min: 1,
    },
    endPage: {
      type: Number,
      required: true,
      min: 1,
    },
  },
  {
    _id: false,
  },
);

export function toPublicSourcePageRef(
  ref: ISourcePageRef,
): PublicSourcePageRef {
  return {
    pageNumber: ref.pageNumber,
    excerpt: ref.excerpt ?? '',
    confidence: ref.confidence,
  };
}
