import {
  model,
  Schema,
  type HydratedDocument,
  type Types,
} from 'mongoose';
import {
  PALACE_ENVIRONMENT_IDS,
  type PalaceEnvironmentId,
} from './palaceAssignment.model.js';

export interface IPalaceRoomPreference {
  userId: Types.ObjectId;
  materialId: Types.ObjectId;
  generationVersion: number;
  topicId: Types.ObjectId;
  environmentId: PalaceEnvironmentId;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicPalaceRoomPreference {
  id: string;
  materialId: string;
  generationVersion: number;
  topicId: string;
  environmentId: PalaceEnvironmentId;
  createdAt: string;
  updatedAt: string;
}

const palaceRoomPreferenceSchema = new Schema<IPalaceRoomPreference>(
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
    topicId: {
      type: Schema.Types.ObjectId,
      ref: 'Topic',
      required: true,
    },
    environmentId: {
      type: String,
      required: true,
      enum: PALACE_ENVIRONMENT_IDS,
    },
  },
  {
    timestamps: true,
    collection: 'palace_room_preferences',
  },
);

palaceRoomPreferenceSchema.index(
  {
    userId: 1,
    materialId: 1,
    generationVersion: 1,
    topicId: 1,
  },
  { unique: true, name: 'uniq_palace_room_pref_topic' },
);

export type PalaceRoomPreferenceDocument =
  HydratedDocument<IPalaceRoomPreference>;

export function toPublicPalaceRoomPreference(
  doc:
    | PalaceRoomPreferenceDocument
    | (IPalaceRoomPreference & { _id: Types.ObjectId }),
): PublicPalaceRoomPreference {
  return {
    id: doc._id.toString(),
    materialId: doc.materialId.toString(),
    generationVersion: doc.generationVersion,
    topicId: doc.topicId.toString(),
    environmentId: doc.environmentId,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const PalaceRoomPreference = model<IPalaceRoomPreference>(
  'PalaceRoomPreference',
  palaceRoomPreferenceSchema,
);
