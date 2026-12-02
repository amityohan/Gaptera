import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';

export interface IMaterialPage {
  materialId: Types.ObjectId;
  userId: Types.ObjectId;
  pageNumber: number;
  text: string;
  characterCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicMaterialPage {
  pageNumber: number;
  text: string;
  characterCount: number;
}

const materialPageSchema = new Schema<IMaterialPage>(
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
    pageNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    text: {
      type: String,
      default: '',
    },
    characterCount: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  {
    collection: 'material_pages',
    timestamps: true,
  },
);

materialPageSchema.index({ materialId: 1, pageNumber: 1 }, { unique: true });
materialPageSchema.index({ userId: 1, materialId: 1, pageNumber: 1 });

export const MaterialPage: Model<IMaterialPage> =
  (mongoose.models.MaterialPage as Model<IMaterialPage> | undefined) ??
  mongoose.model<IMaterialPage>('MaterialPage', materialPageSchema);

export function toPublicMaterialPage(
  page: HydratedDocument<IMaterialPage>,
): PublicMaterialPage {
  return {
    pageNumber: page.pageNumber,
    text: page.text,
    characterCount: page.characterCount,
  };
}
