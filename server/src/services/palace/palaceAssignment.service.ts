import { Types } from 'mongoose';
import { Concept } from '../../models/concept.model.js';
import { Material } from '../../models/material.model.js';
import {
  MAX_MEMORY_ASSOCIATION_LENGTH,
  MAX_ROOM_SECTION_INDEX,
  PALACE_ENVIRONMENT_ID_SET,
  PALACE_OBJECT_ID_SETS_BY_ENV,
  PalaceAssignment,
  ROOM_SECTION_ID_REGEX,
  toPublicPalaceAssignment,
  type PalaceEnvironmentId,
  type PalaceObjectId,
  type PublicPalaceAssignment,
} from '../../models/palaceAssignment.model.js';
import {
  PalaceRoomPreference,
  toPublicPalaceRoomPreference,
  type PublicPalaceRoomPreference,
} from '../../models/palaceRoomPreference.model.js';
import { Topic } from '../../models/topic.model.js';
import { AppError } from '../../utils/appError.js';

export interface MaterialPalaceAssignmentsResponse {
  materialId: string;
  activeGenerationVersion: number;
  assignments: PublicPalaceAssignment[];
  roomPreferences: PublicPalaceRoomPreference[];
}

export interface UpsertPalaceAssignmentInput {
  topicId: unknown;
  roomSectionId: unknown;
  objectId: unknown;
  conceptId: unknown;
  personalMemoryAssociation?: unknown;
  confirmReassign?: unknown;
}

export interface SetRoomEnvironmentInput {
  environmentId: unknown;
  confirmClearAssignments?: unknown;
}

export class PalaceAssignmentConflictError extends AppError {
  readonly code: 'CONCEPT_ALREADY_ASSIGNED' | 'OBJECT_ALREADY_ASSIGNED';
  readonly existingAssignment: PublicPalaceAssignment;

  constructor(
    code: 'CONCEPT_ALREADY_ASSIGNED' | 'OBJECT_ALREADY_ASSIGNED',
    message: string,
    existingAssignment: PublicPalaceAssignment,
  ) {
    super(409, message);
    this.name = 'PalaceAssignmentConflictError';
    this.code = code;
    this.existingAssignment = existingAssignment;
  }
}

export class PalaceRoomChangeConfirmationError extends AppError {
  readonly code = 'ROOM_CHANGE_CONFIRMATION_REQUIRED' as const;
  readonly assignmentCount: number;
  readonly currentEnvironmentId: PalaceEnvironmentId;
  readonly targetEnvironmentId: PalaceEnvironmentId;

  constructor(
    assignmentCount: number,
    currentEnvironmentId: PalaceEnvironmentId,
    targetEnvironmentId: PalaceEnvironmentId,
  ) {
    super(
      409,
      'Changing the room environment will clear existing object assignments for this topic. Confirm to continue.',
    );
    this.name = 'PalaceRoomChangeConfirmationError';
    this.assignmentCount = assignmentCount;
    this.currentEnvironmentId = currentEnvironmentId;
    this.targetEnvironmentId = targetEnvironmentId;
  }
}

function parseObjectId(raw: unknown, label: string): Types.ObjectId {
  if (typeof raw !== 'string' || !Types.ObjectId.isValid(raw)) {
    throw new AppError(400, `Invalid ${label}`);
  }
  return new Types.ObjectId(raw);
}

function parseEnvironmentId(raw: unknown): PalaceEnvironmentId {
  if (typeof raw !== 'string' || !PALACE_ENVIRONMENT_ID_SET.has(raw.trim())) {
    throw new AppError(
      400,
      'Invalid room environmentId. Supported: living_room, bedroom, library',
    );
  }
  return raw.trim() as PalaceEnvironmentId;
}

function parseRoomSectionId(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new AppError(400, 'roomSectionId must be a string');
  }
  const trimmed = raw.trim();
  const match = ROOM_SECTION_ID_REGEX.exec(trimmed);
  if (!match) {
    throw new AppError(
      400,
      'roomSectionId must match format "section-0", "section-1", etc.',
    );
  }
  const index = Number(match[1]);
  if (
    !Number.isSafeInteger(index) ||
    index < 0 ||
    index > MAX_ROOM_SECTION_INDEX
  ) {
    throw new AppError(400, 'roomSectionId is out of supported range');
  }
  return trimmed;
}

function parsePalaceObjectIdForEnv(
  raw: unknown,
  environmentId: PalaceEnvironmentId,
): PalaceObjectId {
  if (typeof raw !== 'string') {
    throw new AppError(400, 'objectId must be a string');
  }
  const trimmed = raw.trim();
  const allowedSet = PALACE_OBJECT_ID_SETS_BY_ENV[environmentId];
  if (!allowedSet.has(trimmed)) {
    throw new AppError(
      400,
      `Invalid physical objectId "${trimmed}" for room environment "${environmentId}"`,
    );
  }
  return trimmed as PalaceObjectId;
}

function parseMemoryAssociation(raw: unknown): string {
  if (raw === undefined || raw === null) {
    return '';
  }
  if (typeof raw !== 'string') {
    throw new AppError(400, 'personalMemoryAssociation must be a string');
  }
  const trimmed = raw.trim();
  if (trimmed.length > MAX_MEMORY_ASSOCIATION_LENGTH) {
    throw new AppError(
      400,
      `personalMemoryAssociation must be at most ${MAX_MEMORY_ASSOCIATION_LENGTH} characters`,
    );
  }
  return trimmed;
}

export class PalaceAssignmentService {
  async listMaterialAssignments(
    userId: string,
    materialId: string,
  ): Promise<MaterialPalaceAssignmentsResponse> {
    const materialObjectId = parseObjectId(materialId, 'material ID');
    const userObjectId = parseObjectId(userId, 'user ID');

    const material = await Material.findOne({
      _id: materialObjectId,
      userId,
    }).lean();
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const activeVersion = material.activeStructuringVersion ?? 0;
    if (activeVersion <= 0) {
      return {
        materialId: material._id.toString(),
        activeGenerationVersion: 0,
        assignments: [],
        roomPreferences: [],
      };
    }

    const [docs, prefDocs] = await Promise.all([
      PalaceAssignment.find({
        userId: userObjectId,
        materialId: materialObjectId,
        generationVersion: activeVersion,
      })
        .sort({ createdAt: 1 })
        .lean(),
      PalaceRoomPreference.find({
        userId: userObjectId,
        materialId: materialObjectId,
        generationVersion: activeVersion,
      })
        .sort({ createdAt: 1 })
        .lean(),
    ]);

    return {
      materialId: material._id.toString(),
      activeGenerationVersion: activeVersion,
      assignments: docs.map((d) => toPublicPalaceAssignment(d)),
      roomPreferences: prefDocs.map((p) => toPublicPalaceRoomPreference(p)),
    };
  }

  async setTopicRoomEnvironment(
    userId: string,
    materialId: string,
    topicId: string,
    input: SetRoomEnvironmentInput,
  ): Promise<{
    preference: PublicPalaceRoomPreference;
    clearedAssignmentsCount: number;
  }> {
    const materialObjectId = parseObjectId(materialId, 'material ID');
    const userObjectId = parseObjectId(userId, 'user ID');
    const topicObjectId = parseObjectId(topicId, 'topic ID');
    const targetEnvironmentId = parseEnvironmentId(input.environmentId);
    const confirmClear = input.confirmClearAssignments === true;

    const material = await Material.findOne({
      _id: materialObjectId,
      userId,
    }).lean();
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const activeVersion = material.activeStructuringVersion ?? 0;
    if (material.structuringStatus !== 'ready' || activeVersion <= 0) {
      throw new AppError(
        422,
        'Material must have active structured content before selecting a Memory Palace room',
      );
    }

    const topic = await Topic.findOne({
      _id: topicObjectId,
      materialId: materialObjectId,
      userId,
      generationVersion: activeVersion,
    }).lean();
    if (!topic) {
      throw new AppError(
        404,
        'Topic not found in the active generation for this material',
      );
    }

    const scopeFilter = {
      userId: userObjectId,
      materialId: materialObjectId,
      generationVersion: activeVersion,
      topicId: topicObjectId,
    };

    const [existingPref, existingAssignmentCount] = await Promise.all([
      PalaceRoomPreference.findOne(scopeFilter).lean(),
      PalaceAssignment.countDocuments(scopeFilter),
    ]);

    const currentEnv: PalaceEnvironmentId =
      existingPref?.environmentId ?? 'living_room';
    const isChangingEnvironment =
      existingAssignmentCount > 0 && currentEnv !== targetEnvironmentId;

    if (isChangingEnvironment && !confirmClear) {
      throw new PalaceRoomChangeConfirmationError(
        existingAssignmentCount,
        currentEnv,
        targetEnvironmentId,
      );
    }

    let clearedAssignmentsCount = 0;
    if (isChangingEnvironment && confirmClear) {
      const del = await PalaceAssignment.deleteMany(scopeFilter);
      clearedAssignmentsCount = del.deletedCount ?? 0;
    }

    const saved = await PalaceRoomPreference.findOneAndUpdate(
      scopeFilter,
      { $set: { environmentId: targetEnvironmentId } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    return {
      preference: toPublicPalaceRoomPreference(saved),
      clearedAssignmentsCount,
    };
  }

  async upsertAssignment(
    userId: string,
    materialId: string,
    input: UpsertPalaceAssignmentInput,
  ): Promise<{ assignment: PublicPalaceAssignment }> {
    const materialObjectId = parseObjectId(materialId, 'material ID');
    const userObjectId = parseObjectId(userId, 'user ID');
    const topicObjectId = parseObjectId(input.topicId, 'topic ID');
    const conceptObjectId = parseObjectId(input.conceptId, 'concept ID');
    const roomSectionId = parseRoomSectionId(input.roomSectionId);
    const personalMemoryAssociation = parseMemoryAssociation(
      input.personalMemoryAssociation,
    );
    const confirmReassign = input.confirmReassign === true;

    const material = await Material.findOne({
      _id: materialObjectId,
      userId,
    }).lean();
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const activeVersion = material.activeStructuringVersion ?? 0;
    if (material.structuringStatus !== 'ready' || activeVersion <= 0) {
      throw new AppError(
        422,
        'Material must have active structured content before assigning Memory Palace landmarks',
      );
    }

    const [topic, concept, roomPref] = await Promise.all([
      Topic.findOne({
        _id: topicObjectId,
        materialId: materialObjectId,
        userId,
        generationVersion: activeVersion,
      }).lean(),
      Concept.findOne({
        _id: conceptObjectId,
        materialId: materialObjectId,
        userId,
        topicId: topicObjectId,
        generationVersion: activeVersion,
      }).lean(),
      PalaceRoomPreference.findOne({
        userId: userObjectId,
        materialId: materialObjectId,
        generationVersion: activeVersion,
        topicId: topicObjectId,
      }).lean(),
    ]);

    if (!topic) {
      throw new AppError(
        404,
        'Topic not found in the active generation for this material',
      );
    }
    if (!concept) {
      throw new AppError(
        404,
        'Concept not found in the selected topic and active generation',
      );
    }

    // Validate objectId against the topic's selected room environment (defaulting to living_room)
    const activeEnv: PalaceEnvironmentId =
      roomPref?.environmentId ?? 'living_room';
    const objectId = parsePalaceObjectIdForEnv(input.objectId, activeEnv);

    const scopeFilter = {
      userId: userObjectId,
      materialId: materialObjectId,
      generationVersion: activeVersion,
      topicId: topicObjectId,
    };

    const [existingForConcept, existingForObject] = await Promise.all([
      PalaceAssignment.findOne({
        ...scopeFilter,
        conceptId: conceptObjectId,
      }),
      PalaceAssignment.findOne({
        ...scopeFilter,
        roomSectionId,
        objectId,
      }),
    ]);

    if (
      existingForObject &&
      existingForObject.conceptId.equals(conceptObjectId)
    ) {
      existingForObject.personalMemoryAssociation = personalMemoryAssociation;
      await existingForObject.save();
      return { assignment: toPublicPalaceAssignment(existingForObject) };
    }

    if (existingForConcept && !confirmReassign) {
      throw new PalaceAssignmentConflictError(
        'CONCEPT_ALREADY_ASSIGNED',
        'This concept is already assigned to another object in this topic. Confirm to move it here.',
        toPublicPalaceAssignment(existingForConcept),
      );
    }

    if (existingForObject && !confirmReassign) {
      throw new PalaceAssignmentConflictError(
        'OBJECT_ALREADY_ASSIGNED',
        'This physical object already holds another concept. Confirm to replace its assignment.',
        toPublicPalaceAssignment(existingForObject),
      );
    }

    const idsToDelete: Types.ObjectId[] = [];
    if (existingForConcept) {
      idsToDelete.push(existingForConcept._id);
    }
    if (
      existingForObject &&
      (!existingForConcept ||
        !existingForObject._id.equals(existingForConcept._id))
    ) {
      idsToDelete.push(existingForObject._id);
    }
    if (idsToDelete.length > 0) {
      await PalaceAssignment.deleteMany({ _id: { $in: idsToDelete } });
    }

    const created = await PalaceAssignment.create({
      userId: userObjectId,
      materialId: materialObjectId,
      generationVersion: activeVersion,
      topicId: topicObjectId,
      roomSectionId,
      objectId,
      conceptId: conceptObjectId,
      personalMemoryAssociation,
    });

    return { assignment: toPublicPalaceAssignment(created) };
  }

  async deleteAssignment(
    userId: string,
    materialId: string,
    assignmentId: string,
  ): Promise<{ deletedId: string }> {
    const materialObjectId = parseObjectId(materialId, 'material ID');
    const userObjectId = parseObjectId(userId, 'user ID');
    const assignmentObjectId = parseObjectId(assignmentId, 'assignment ID');

    const material = await Material.findOne({
      _id: materialObjectId,
      userId,
    }).lean();
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const deleted = await PalaceAssignment.findOneAndDelete({
      _id: assignmentObjectId,
      userId: userObjectId,
      materialId: materialObjectId,
    });

    if (!deleted) {
      throw new AppError(404, 'Memory Palace assignment not found');
    }

    return { deletedId: deleted._id.toString() };
  }
}

export const palaceAssignmentService = new PalaceAssignmentService();
