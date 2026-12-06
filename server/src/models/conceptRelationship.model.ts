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

export type ConceptRelationshipType = 'prerequisite' | 'related' | 'part_of';

export const CONCEPT_RELATIONSHIP_TYPES: readonly ConceptRelationshipType[] = [
  'prerequisite',
  'related',
  'part_of',
];

export interface IConceptRelationship {
  materialId: Types.ObjectId;
  userId: Types.ObjectId;
  generationVersion: number;
  sourceConceptId: Types.ObjectId;
  targetConceptId: Types.ObjectId;
  type: ConceptRelationshipType;
  rationale: string;
  strength: number;
  sourcePages: ISourcePageRef[];
  isUserEdited: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicConceptRelationship {
  id: string;
  materialId: string;
  generationVersion: number;
  sourceConceptId: string;
  targetConceptId: string;
  type: ConceptRelationshipType;
  rationale: string;
  strength: number;
  sourcePages: PublicSourcePageRef[];
  isUserEdited: boolean;
  createdAt: string;
  updatedAt: string;
}

const conceptRelationshipSchema = new Schema<IConceptRelationship>(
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
    sourceConceptId: {
      type: Schema.Types.ObjectId,
      ref: 'Concept',
      required: true,
    },
    targetConceptId: {
      type: Schema.Types.ObjectId,
      ref: 'Concept',
      required: true,
    },
    type: {
      type: String,
      enum: [...CONCEPT_RELATIONSHIP_TYPES],
      required: true,
    },
    rationale: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    strength: {
      type: Number,
      default: 0.8,
      min: 0,
      max: 1,
    },
    sourcePages: {
      type: [sourcePageRefSchema],
      default: [],
    },
    isUserEdited: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  {
    collection: 'concept_relationships',
    timestamps: true,
  },
);

conceptRelationshipSchema.index(
  {
    materialId: 1,
    generationVersion: 1,
    sourceConceptId: 1,
    targetConceptId: 1,
    type: 1,
  },
  { unique: true },
);
conceptRelationshipSchema.index({
  userId: 1,
  materialId: 1,
  generationVersion: 1,
});
conceptRelationshipSchema.index({ userId: 1, sourceConceptId: 1 });
conceptRelationshipSchema.index({ userId: 1, targetConceptId: 1 });

export const ConceptRelationship: Model<IConceptRelationship> =
  (mongoose.models.ConceptRelationship as
    | Model<IConceptRelationship>
    | undefined) ??
  mongoose.model<IConceptRelationship>(
    'ConceptRelationship',
    conceptRelationshipSchema,
  );

export function toPublicConceptRelationship(
  relationship: HydratedDocument<IConceptRelationship>,
): PublicConceptRelationship {
  return {
    id: String(relationship._id),
    materialId: String(relationship.materialId),
    generationVersion: relationship.generationVersion,
    sourceConceptId: String(relationship.sourceConceptId),
    targetConceptId: String(relationship.targetConceptId),
    type: relationship.type,
    rationale: relationship.rationale ?? '',
    strength: relationship.strength,
    sourcePages: (relationship.sourcePages ?? []).map(toPublicSourcePageRef),
    isUserEdited: relationship.isUserEdited,
    createdAt: relationship.createdAt.toISOString(),
    updatedAt: relationship.updatedAt.toISOString(),
  };
}
