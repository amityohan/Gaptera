import {
  model,
  Schema,
  type HydratedDocument,
  type Types,
} from 'mongoose';

/**
 * Curated allowlist of stable physical object identities present in the
 * reusable isometric Memory Palace room.
 */
export const PALACE_ENVIRONMENT_IDS = [
  'living_room',
  'bedroom',
  'library',
] as const;

export type PalaceEnvironmentId = (typeof PALACE_ENVIRONMENT_IDS)[number];
export const PALACE_ENVIRONMENT_ID_SET = new Set<string>(PALACE_ENVIRONMENT_IDS);

export const LIVING_ROOM_OBJECT_IDS = [
  // Composite furniture (8)
  'sofa',
  'coffee_table',
  'bookshelf',
  'console_table',
  'study_desk',
  'study_chair',
  'floor_lamp',
  'window',
  // Tabletop & decorative props (12)
  'computer',
  'desk_lamp',
  'globe',
  'radio',
  'picture_frame',
  'clock',
  'vase',
  'books',
  'notebook',
  'storage_box',
  'sculpture',
  'plant',
] as const;

export const BEDROOM_OBJECT_IDS = [
  'bed',
  'bedside_table',
  'alarm_clock',
  'bedside_lamp',
  'wardrobe',
  'mirror',
  'bedroom_desk',
  'bedroom_chair',
  'bedroom_laptop',
  'laundry_basket',
  'bedroom_window',
  'wall_posters',
  'bedroom_plant',
  'bedroom_books',
] as const;

export const LIBRARY_OBJECT_IDS = [
  'library_bookshelf_left',
  'library_bookshelf_back',
  'reading_armchair',
  'writing_desk',
  'library_chair',
  'library_globe',
  'stacked_books',
  'library_desk_lamp',
  'filing_cabinet',
  'bookshelf_ladder',
  'blackboard',
  'vintage_clock',
  'library_window',
  'library_plant',
] as const;

export const PALACE_OBJECT_IDS = [
  ...LIVING_ROOM_OBJECT_IDS,
  ...BEDROOM_OBJECT_IDS,
  ...LIBRARY_OBJECT_IDS,
] as const;

export type PalaceObjectId = (typeof PALACE_OBJECT_IDS)[number];

export const PALACE_OBJECT_ID_SETS_BY_ENV: Record<
  PalaceEnvironmentId,
  Set<string>
> = {
  living_room: new Set<string>(LIVING_ROOM_OBJECT_IDS),
  bedroom: new Set<string>(BEDROOM_OBJECT_IDS),
  library: new Set<string>(LIBRARY_OBJECT_IDS),
};

export const PALACE_OBJECT_ID_SET = new Set<string>(PALACE_OBJECT_IDS);

export const ROOM_SECTION_ID_REGEX = /^section-([0-9]+)$/;
export const MAX_ROOM_SECTION_INDEX = 20;
export const MAX_MEMORY_ASSOCIATION_LENGTH = 500;

export interface IPalaceAssignment {
  userId: Types.ObjectId;
  materialId: Types.ObjectId;
  generationVersion: number;
  topicId: Types.ObjectId;
  roomSectionId: string;
  objectId: PalaceObjectId;
  conceptId: Types.ObjectId;
  personalMemoryAssociation: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicPalaceAssignment {
  id: string;
  materialId: string;
  generationVersion: number;
  topicId: string;
  roomSectionId: string;
  objectId: PalaceObjectId;
  conceptId: string;
  personalMemoryAssociation: string;
  createdAt: string;
  updatedAt: string;
}

const palaceAssignmentSchema = new Schema<IPalaceAssignment>(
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
    roomSectionId: {
      type: String,
      required: true,
      trim: true,
      match: ROOM_SECTION_ID_REGEX,
    },
    objectId: {
      type: String,
      required: true,
      enum: PALACE_OBJECT_IDS,
    },
    conceptId: {
      type: Schema.Types.ObjectId,
      ref: 'Concept',
      required: true,
    },
    personalMemoryAssociation: {
      type: String,
      default: '',
      trim: true,
      maxlength: MAX_MEMORY_ASSOCIATION_LENGTH,
    },
  },
  {
    timestamps: true,
    collection: 'palace_assignments',
  },
);

// One concept can be assigned to at most one object across all sections of a topic
palaceAssignmentSchema.index(
  {
    userId: 1,
    materialId: 1,
    generationVersion: 1,
    topicId: 1,
    conceptId: 1,
  },
  { unique: true, name: 'uniq_palace_topic_concept' },
);

// One physical object in a room section can hold at most one concept
palaceAssignmentSchema.index(
  {
    userId: 1,
    materialId: 1,
    generationVersion: 1,
    topicId: 1,
    roomSectionId: 1,
    objectId: 1,
  },
  { unique: true, name: 'uniq_palace_section_object' },
);

export type PalaceAssignmentDocument = HydratedDocument<IPalaceAssignment>;

export function toPublicPalaceAssignment(
  doc: PalaceAssignmentDocument | (IPalaceAssignment & { _id: Types.ObjectId }),
): PublicPalaceAssignment {
  return {
    id: doc._id.toString(),
    materialId: doc.materialId.toString(),
    generationVersion: doc.generationVersion,
    topicId: doc.topicId.toString(),
    roomSectionId: doc.roomSectionId,
    objectId: doc.objectId,
    conceptId: doc.conceptId.toString(),
    personalMemoryAssociation: doc.personalMemoryAssociation ?? '',
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const PalaceAssignment = model<IPalaceAssignment>(
  'PalaceAssignment',
  palaceAssignmentSchema,
);
