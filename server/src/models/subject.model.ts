import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';

export type SubjectColorId = 'violet' | 'blue' | 'mint' | 'amber' | 'coral';

export type SubjectIconId =
  | 'book'
  | 'atom'
  | 'brain'
  | 'code'
  | 'compass'
  | 'flask'
  | 'globe'
  | 'landmark'
  | 'layers'
  | 'sparkles';

export const SUBJECT_COLORS: readonly SubjectColorId[] = [
  'violet',
  'blue',
  'mint',
  'amber',
  'coral',
] as const;

export const SUBJECT_ICONS: readonly SubjectIconId[] = [
  'book',
  'atom',
  'brain',
  'code',
  'compass',
  'flask',
  'globe',
  'landmark',
  'layers',
  'sparkles',
] as const;

export interface ISubject {
  userId: Types.ObjectId;
  name: string;
  description: string;
  color: SubjectColorId;
  icon: SubjectIconId;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicSubject {
  id: string;
  name: string;
  description: string;
  color: SubjectColorId;
  icon: SubjectIconId;
  createdAt: string;
  updatedAt: string;
}

const subjectSchema = new Schema<ISubject>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 300,
    },
    color: {
      type: String,
      enum: [...SUBJECT_COLORS],
      default: 'violet',
      required: true,
    },
    icon: {
      type: String,
      enum: [...SUBJECT_ICONS],
      default: 'book',
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

subjectSchema.index({ userId: 1, updatedAt: -1 });
subjectSchema.index({ userId: 1, name: 1 });

export const Subject: Model<ISubject> =
  (mongoose.models.Subject as Model<ISubject> | undefined) ??
  mongoose.model<ISubject>('Subject', subjectSchema);

export function toPublicSubject(doc: HydratedDocument<ISubject>): PublicSubject {
  return {
    id: String(doc._id),
    name: doc.name,
    description: doc.description ?? '',
    color: doc.color,
    icon: doc.icon,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
