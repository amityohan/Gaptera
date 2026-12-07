import { Types } from 'mongoose';
import { Concept } from '../models/concept.model.js';
import { ConceptProgress } from '../models/conceptProgress.model.js';
import {
  LearningSession,
  type ConceptGapStatus,
} from '../models/learningSession.model.js';
import {
  Material,
  toPublicMaterial,
  type PublicMaterial,
} from '../models/material.model.js';
import {
  PalaceAssignment,
  toPublicPalaceAssignment,
  type PublicPalaceAssignment,
} from '../models/palaceAssignment.model.js';
import {
  PalaceRoomPreference,
  type IPalaceRoomPreference,
} from '../models/palaceRoomPreference.model.js';

type PalaceEnvironmentId = IPalaceRoomPreference['environmentId'];
import {
  SUBJECT_COLORS,
  SUBJECT_ICONS,
  Subject,
  toPublicSubject,
  type PublicSubject,
  type SubjectColorId,
  type SubjectIconId,
} from '../models/subject.model.js';
import { Topic } from '../models/topic.model.js';
import { AppError } from '../utils/appError.js';
import {
  classifyRevisionCategory,
  resolveEffectiveRevisionSchedule,
  type RevisionCategory,
} from './learning/revisionScheduler.js';

export interface SubjectLearningStats {
  totalMaterials: number;
  structuredMaterials: number;
  totalActiveConcepts: number;
  assessedConcepts: number;
  coveredCount: number;
  partialCount: number;
  incorrectCount: number;
  missingCount: number;
  notAssessedCount: number;
  coveredPercent: number;
  completedSessionsCount: number;
  dueForRevisionCount: number;
  overdueCount: number;
  dueTodayCount: number;
}

export interface SubjectListItem {
  subject: PublicSubject;
  stats: SubjectLearningStats;
}

export interface SubjectListResponse {
  subjects: SubjectListItem[];
  unassignedMaterialsCount: number;
}

export interface SubjectMaterialSummary {
  material: PublicMaterial;
  totalConcepts: number;
  coveredCount: number;
  partialCount: number;
  incorrectCount: number;
  missingCount: number;
  notAssessedCount: number;
  coveredPercent: number;
  dueForRevisionCount: number;
}

export interface SubjectPalaceTopicSummary {
  topicId: string;
  title: string;
  summary: string;
  order: number;
  environmentId: PalaceEnvironmentId;
  hasExplicitEnvironment: boolean;
  totalConcepts: number;
  coveredCount: number;
  assignedCount: number;
  assignments: PublicPalaceAssignment[];
}

export interface SubjectPalaceWing {
  materialId: string;
  materialTitle: string;
  isStructured: boolean;
  structuringStatus: PublicMaterial['structuringStatus'];
  activeGenerationVersion: number;
  totalConcepts: number;
  coveredCount: number;
  assignedCount: number;
  representativeTopicId: string | null;
  representativeEnvironmentId: PalaceEnvironmentId;
  topics: SubjectPalaceTopicSummary[];
}

export interface SubjectRevisionItem {
  conceptId: string;
  conceptTitle: string;
  materialId: string;
  materialTitle: string;
  topicId: string;
  topicTitle: string;
  latestStatus: ConceptGapStatus;
  attemptCount: number;
  lastAssessedAt: string;
  nextRevisionAt: string;
  revisionIntervalMinutes: number;
  consecutiveCoveredCount: number;
  category: RevisionCategory;
  sourcePages: number[];
}

export interface SubjectUnassessedItem {
  conceptId: string;
  conceptTitle: string;
  materialId: string;
  materialTitle: string;
  topicId: string;
  topicTitle: string;
  sourcePages: number[];
}

export interface SubjectDetailResponse {
  subject: PublicSubject;
  stats: SubjectLearningStats;
  materials: SubjectMaterialSummary[];
  unassignedMaterials: PublicMaterial[];
  otherSubjects: PublicSubject[];
  palaceWings: SubjectPalaceWing[];
  revision: {
    summary: {
      overdueCount: number;
      dueTodayCount: number;
      upcomingCount: number;
      notAssessedCount: number;
      totalDueNow: number;
    };
    overdue: SubjectRevisionItem[];
    dueToday: SubjectRevisionItem[];
    upcoming: SubjectRevisionItem[];
    notAssessed: SubjectUnassessedItem[];
  };
}

const VALID_COLORS = new Set<string>(SUBJECT_COLORS);
const VALID_ICONS = new Set<string>(SUBJECT_ICONS);

function assertObjectId(raw: string, label: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(raw)) {
    throw new AppError(400, `Invalid ${label}`);
  }
  return new Types.ObjectId(raw);
}

function validateSubjectInput(
  body: Record<string, unknown>,
  isPatch: boolean,
): {
  name?: string;
  description?: string;
  color?: SubjectColorId;
  icon?: SubjectIconId;
} {
  const result: {
    name?: string;
    description?: string;
    color?: SubjectColorId;
    icon?: SubjectIconId;
  } = {};

  if (!isPatch || body.name !== undefined) {
    if (typeof body.name !== 'string') {
      throw new AppError(400, 'Subject name is required');
    }
    const trimmed = body.name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      throw new AppError(400, 'Subject name must be between 2 and 80 characters');
    }
    result.name = trimmed;
  }

  if (body.description !== undefined) {
    if (typeof body.description !== 'string') {
      throw new AppError(400, 'Description must be a string');
    }
    const trimmed = body.description.trim();
    if (trimmed.length > 300) {
      throw new AppError(400, 'Description must not exceed 300 characters');
    }
    result.description = trimmed;
  }

  if (body.color !== undefined) {
    if (typeof body.color !== 'string' || !VALID_COLORS.has(body.color)) {
      throw new AppError(
        400,
        `Color must be one of: ${SUBJECT_COLORS.join(', ')}`,
      );
    }
    result.color = body.color as SubjectColorId;
  } else if (!isPatch) {
    result.color = 'violet';
  }

  if (body.icon !== undefined) {
    if (typeof body.icon !== 'string' || !VALID_ICONS.has(body.icon)) {
      throw new AppError(
        400,
        `Icon must be one of: ${SUBJECT_ICONS.join(', ')}`,
      );
    }
    result.icon = body.icon as SubjectIconId;
  } else if (!isPatch) {
    result.icon = 'book';
  }

  return result;
}

function emptyStats(): SubjectLearningStats {
  return {
    totalMaterials: 0,
    structuredMaterials: 0,
    totalActiveConcepts: 0,
    assessedConcepts: 0,
    coveredCount: 0,
    partialCount: 0,
    incorrectCount: 0,
    missingCount: 0,
    notAssessedCount: 0,
    coveredPercent: 0,
    completedSessionsCount: 0,
    dueForRevisionCount: 0,
    overdueCount: 0,
    dueTodayCount: 0,
  };
}

export async function listUserSubjects(
  rawUserId: string,
  tzOffsetMinutes = 0,
): Promise<SubjectListResponse> {
  const userId = assertObjectId(rawUserId, 'user ID');
  const now = new Date();

  const [subjects, materials] = await Promise.all([
    Subject.find({ userId }).sort({ updatedAt: -1 }),
    Material.find({ userId }).sort({ createdAt: -1 }),
  ]);

  let unassignedMaterialsCount = 0;
  const materialsBySubjectId = new Map<string, typeof materials>();
  const activeVersionByMaterialId = new Map<string, number>();

  for (const mat of materials) {
    const sid = mat.subjectId ? String(mat.subjectId) : null;
    if (!sid) {
      unassignedMaterialsCount++;
      continue;
    }
    const list = materialsBySubjectId.get(sid) ?? [];
    list.push(mat);
    materialsBySubjectId.set(sid, list);
    if (mat.structuringStatus === 'ready' && (mat.activeStructuringVersion ?? 0) > 0) {
      activeVersionByMaterialId.set(String(mat._id), mat.activeStructuringVersion);
    }
  }

  const assignedMaterialObjectIds = materials
    .filter((m) => Boolean(m.subjectId))
    .map((m) => m._id);

  // Batch fetch concepts, concept progress, and completed sessions across all assigned materials (zero N+1)
  const [allConcepts, allProgress, completedSessionCounts] =
    assignedMaterialObjectIds.length > 0
      ? await Promise.all([
          Concept.find({
            userId,
            materialId: { $in: assignedMaterialObjectIds },
          }).select('_id materialId generationVersion'),
          ConceptProgress.find({
            userId,
            materialId: { $in: assignedMaterialObjectIds },
          }).select(
            'conceptId materialId generationVersion latestStatus lastAssessedAt nextRevisionAt revisionIntervalMinutes consecutiveCoveredCount coveredCount',
          ),
          LearningSession.aggregate<{ _id: Types.ObjectId; count: number }>([
            {
              $match: {
                userId,
                materialId: { $in: assignedMaterialObjectIds },
                status: 'completed',
              },
            },
            { $group: { _id: '$materialId', count: { $sum: 1 } } },
          ]),
        ])
      : [[], [], []];

  // Index active-generation progress by conceptId
  const progressByConceptId = new Map<string, (typeof allProgress)[number]>();
  for (const p of allProgress) {
    const activeVer = activeVersionByMaterialId.get(String(p.materialId));
    if (activeVer && p.generationVersion === activeVer) {
      progressByConceptId.set(String(p.conceptId), p);
    }
  }

  const sessionsCountByMaterialId = new Map<string, number>(
    completedSessionCounts.map((row) => [String(row._id), row.count]),
  );

  // Map materialId -> active concept stats
  const conceptsByMaterialId = new Map<string, string[]>();
  for (const c of allConcepts) {
    const mid = String(c.materialId);
    const activeVer = activeVersionByMaterialId.get(mid);
    if (activeVer && c.generationVersion === activeVer) {
      const arr = conceptsByMaterialId.get(mid) ?? [];
      arr.push(String(c._id));
      conceptsByMaterialId.set(mid, arr);
    }
  }

  const items: SubjectListItem[] = subjects.map((subj) => {
    const sid = String(subj._id);
    const subjMats = materialsBySubjectId.get(sid) ?? [];
    const stats = emptyStats();
    stats.totalMaterials = subjMats.length;

    for (const mat of subjMats) {
      const mid = String(mat._id);
      if (mat.structuringStatus === 'ready' && (mat.activeStructuringVersion ?? 0) > 0) {
        stats.structuredMaterials++;
      }
      stats.completedSessionsCount += sessionsCountByMaterialId.get(mid) ?? 0;

      const conceptIds = conceptsByMaterialId.get(mid) ?? [];
      stats.totalActiveConcepts += conceptIds.length;

      for (const cid of conceptIds) {
        const prog = progressByConceptId.get(cid);
        if (!prog) {
          stats.notAssessedCount++;
          continue;
        }
        stats.assessedConcepts++;
        if (prog.latestStatus === 'covered') stats.coveredCount++;
        else if (prog.latestStatus === 'partial') stats.partialCount++;
        else if (prog.latestStatus === 'incorrect') stats.incorrectCount++;
        else if (prog.latestStatus === 'missing') stats.missingCount++;

        const schedule = resolveEffectiveRevisionSchedule(prog);
        const cat = classifyRevisionCategory(
          schedule.nextRevisionAt,
          now,
          tzOffsetMinutes,
        );
        if (cat === 'overdue') {
          stats.overdueCount++;
          stats.dueForRevisionCount++;
        } else if (cat === 'due_today') {
          stats.dueTodayCount++;
          stats.dueForRevisionCount++;
        }
      }
    }

    stats.coveredPercent =
      stats.totalActiveConcepts > 0
        ? Math.round((stats.coveredCount / stats.totalActiveConcepts) * 100)
        : 0;

    return {
      subject: toPublicSubject(subj),
      stats,
    };
  });

  return {
    subjects: items,
    unassignedMaterialsCount,
  };
}

export async function createSubject(
  rawUserId: string,
  body: Record<string, unknown>,
): Promise<PublicSubject> {
  const userId = assertObjectId(rawUserId, 'user ID');
  const validated = validateSubjectInput(body, false);

  const created = await Subject.create({
    userId,
    name: validated.name!,
    description: validated.description ?? '',
    color: validated.color ?? 'violet',
    icon: validated.icon ?? 'book',
  });

  return toPublicSubject(created);
}

export async function updateSubject(
  rawUserId: string,
  rawSubjectId: string,
  body: Record<string, unknown>,
): Promise<PublicSubject> {
  const userId = assertObjectId(rawUserId, 'user ID');
  const subjectId = assertObjectId(rawSubjectId, 'subject ID');
  const validated = validateSubjectInput(body, true);

  const updated = await Subject.findOneAndUpdate(
    { _id: subjectId, userId },
    { $set: validated },
    { new: true, runValidators: true },
  );
  if (!updated) {
    throw new AppError(404, 'Subject not found');
  }
  return toPublicSubject(updated);
}

/**
 * Deleting a subject preserves all materials, learning history, concept progress,
 * and Memory Palace assignments — materials simply return to the unassigned state.
 */
export async function deleteSubject(
  rawUserId: string,
  rawSubjectId: string,
): Promise<{ deletedSubjectId: string; unassignedMaterialsCount: number }> {
  const userId = assertObjectId(rawUserId, 'user ID');
  const subjectId = assertObjectId(rawSubjectId, 'subject ID');

  const subject = await Subject.findOne({ _id: subjectId, userId });
  if (!subject) {
    throw new AppError(404, 'Subject not found');
  }

  const updateRes = await Material.updateMany(
    { userId, subjectId },
    { $set: { subjectId: null } },
  );
  await Subject.deleteOne({ _id: subjectId, userId });

  return {
    deletedSubjectId: String(subjectId),
    unassignedMaterialsCount: updateRes.modifiedCount ?? 0,
  };
}

export async function addMaterialsToSubject(
  rawUserId: string,
  rawSubjectId: string,
  rawMaterialIds: unknown,
): Promise<{ addedCount: number }> {
  const userId = assertObjectId(rawUserId, 'user ID');
  const subjectId = assertObjectId(rawSubjectId, 'subject ID');

  if (!Array.isArray(rawMaterialIds) || rawMaterialIds.length === 0) {
    throw new AppError(400, '"materialIds" must be a non-empty array');
  }

  const materialObjectIds = rawMaterialIds.map((id) => {
    if (typeof id !== 'string') {
      throw new AppError(400, 'Each material ID must be a string');
    }
    return assertObjectId(id, 'material ID');
  });

  const subjectExists = await Subject.exists({ _id: subjectId, userId });
  if (!subjectExists) {
    throw new AppError(404, 'Subject not found');
  }

  const ownedCount = await Material.countDocuments({
    _id: { $in: materialObjectIds },
    userId,
  });
  if (ownedCount !== materialObjectIds.length) {
    throw new AppError(404, 'One or more materials were not found');
  }

  const res = await Material.updateMany(
    { _id: { $in: materialObjectIds }, userId },
    { $set: { subjectId } },
  );

  await Subject.updateOne({ _id: subjectId, userId }, { $set: { updatedAt: new Date() } });

  return { addedCount: res.modifiedCount ?? 0 };
}

export async function removeMaterialFromSubject(
  rawUserId: string,
  rawSubjectId: string,
  rawMaterialId: string,
): Promise<PublicMaterial> {
  const userId = assertObjectId(rawUserId, 'user ID');
  const subjectId = assertObjectId(rawSubjectId, 'subject ID');
  const materialId = assertObjectId(rawMaterialId, 'material ID');

  const updated = await Material.findOneAndUpdate(
    { _id: materialId, userId, subjectId },
    { $set: { subjectId: null } },
    { new: true },
  );
  if (!updated) {
    throw new AppError(404, 'Material not found in this subject');
  }
  return toPublicMaterial(updated);
}

export async function assignMaterialSubject(
  rawUserId: string,
  rawMaterialId: string,
  rawTargetSubjectId: string | null,
): Promise<PublicMaterial> {
  const userId = assertObjectId(rawUserId, 'user ID');
  const materialId = assertObjectId(rawMaterialId, 'material ID');

  let targetSubjectId: Types.ObjectId | null = null;
  if (rawTargetSubjectId !== null && rawTargetSubjectId !== '') {
    targetSubjectId = assertObjectId(rawTargetSubjectId, 'subject ID');
    const ownedSubject = await Subject.exists({ _id: targetSubjectId, userId });
    if (!ownedSubject) {
      throw new AppError(404, 'Target subject not found');
    }
  }

  const updated = await Material.findOneAndUpdate(
    { _id: materialId, userId },
    { $set: { subjectId: targetSubjectId } },
    { new: true },
  );
  if (!updated) {
    throw new AppError(404, 'Material not found');
  }

  if (targetSubjectId) {
    await Subject.updateOne(
      { _id: targetSubjectId, userId },
      { $set: { updatedAt: new Date() } },
    );
  }

  return toPublicMaterial(updated);
}

/**
 * Deterministically picks the single representative topic for a material in
 * the combined Subject Memory Palace overview without overwriting any
 * topic-level room environments or assignments:
 * 1. Persisted `representativePalaceTopicId` if it matches an active topic.
 * 2. First active topic (by order) with an explicit persisted room preference
 *    (preferring one with landmark assignments if multiple are configured).
 * 3. Deterministic fallback: first active topic by order.
 */
export function resolveRepresentativeTopic(
  topics: readonly SubjectPalaceTopicSummary[],
  persistedTopicId: string | null,
): SubjectPalaceTopicSummary | null {
  if (topics.length === 0) return null;
  const sorted = [...topics].sort((a, b) => a.order - b.order);

  if (persistedTopicId) {
    const persisted = sorted.find((t) => t.topicId === persistedTopicId);
    if (persisted) return persisted;
  }

  const explicitTopics = sorted.filter((t) => t.hasExplicitEnvironment);
  if (explicitTopics.length > 0) {
    const withAssignments = explicitTopics.find((t) => t.assignedCount > 0);
    return withAssignments ?? explicitTopics[0];
  }

  const withAssignments = sorted.find((t) => t.assignedCount > 0);
  return withAssignments ?? sorted[0];
}

export async function setMaterialRepresentativePalaceTopic(
  rawUserId: string,
  rawMaterialId: string,
  rawTopicId: string | null,
): Promise<PublicMaterial> {
  const userId = assertObjectId(rawUserId, 'user ID');
  const materialId = assertObjectId(rawMaterialId, 'material ID');

  const material = await Material.findOne({ _id: materialId, userId });
  if (!material) {
    throw new AppError(404, 'Material not found');
  }

  let targetTopicId: Types.ObjectId | null = null;
  if (rawTopicId !== null && rawTopicId !== '') {
    targetTopicId = assertObjectId(rawTopicId, 'topic ID');
    const topic = await Topic.findOne({
      _id: targetTopicId,
      userId,
      materialId,
      generationVersion: material.activeStructuringVersion,
    });
    if (!topic) {
      throw new AppError(
        404,
        'Topic not found in the active version of this material',
      );
    }
  }

  material.representativePalaceTopicId = targetTopicId;
  await material.save();
  return toPublicMaterial(material);
}

export async function getSubjectDetail(
  rawUserId: string,
  rawSubjectId: string,
  tzOffsetMinutes = 0,
): Promise<SubjectDetailResponse> {
  const userId = assertObjectId(rawUserId, 'user ID');
  const subjectId = assertObjectId(rawSubjectId, 'subject ID');
  const now = new Date();

  const [subject, subjectMaterials, unassignedDocs, otherSubjectDocs] =
    await Promise.all([
      Subject.findOne({ _id: subjectId, userId }),
      Material.find({ userId, subjectId }).sort({ createdAt: 1 }),
      Material.find({ userId, $or: [{ subjectId: null }, { subjectId: { $exists: false } }] })
        .sort({ createdAt: -1 }),
      Subject.find({ userId, _id: { $ne: subjectId } }).sort({ name: 1 }),
    ]);

  if (!subject) {
    throw new AppError(404, 'Subject not found');
  }

  const matIds = subjectMaterials.map((m) => m._id);
  const activeVersionByMat = new Map<string, number>();
  for (const m of subjectMaterials) {
    if (m.structuringStatus === 'ready' && (m.activeStructuringVersion ?? 0) > 0) {
      activeVersionByMat.set(String(m._id), m.activeStructuringVersion);
    }
  }

  const [topics, concepts, progressDocs, roomPrefs, assignments, sessionCounts] =
    matIds.length > 0
      ? await Promise.all([
          Topic.find({ userId, materialId: { $in: matIds } }).sort({ order: 1 }),
          Concept.find({ userId, materialId: { $in: matIds } }).sort({ order: 1 }),
          ConceptProgress.find({ userId, materialId: { $in: matIds } }),
          PalaceRoomPreference.find({ userId, materialId: { $in: matIds } }),
          PalaceAssignment.find({ userId, materialId: { $in: matIds } }),
          LearningSession.aggregate<{ _id: Types.ObjectId; count: number }>([
            {
              $match: {
                userId,
                materialId: { $in: matIds },
                status: 'completed',
              },
            },
            { $group: { _id: '$materialId', count: { $sum: 1 } } },
          ]),
        ])
      : [[], [], [], [], [], []];

  // Filter strictly to active structuring generation per material
  const activeTopicsByMat = new Map<string, typeof topics>();
  const topicTitleById = new Map<string, string>();
  for (const t of topics) {
    const mid = String(t.materialId);
    if (activeVersionByMat.get(mid) === t.generationVersion) {
      const list = activeTopicsByMat.get(mid) ?? [];
      list.push(t);
      activeTopicsByMat.set(mid, list);
      topicTitleById.set(String(t._id), t.title);
    }
  }

  const activeConceptsByTopic = new Map<string, typeof concepts>();
  const activeConceptsByMat = new Map<string, typeof concepts>();
  for (const c of concepts) {
    const mid = String(c.materialId);
    if (activeVersionByMat.get(mid) === c.generationVersion) {
      const tid = String(c.topicId);
      const tList = activeConceptsByTopic.get(tid) ?? [];
      tList.push(c);
      activeConceptsByTopic.set(tid, tList);

      const mList = activeConceptsByMat.get(mid) ?? [];
      mList.push(c);
      activeConceptsByMat.set(mid, mList);
    }
  }

  const progressByConceptId = new Map<string, (typeof progressDocs)[number]>();
  for (const p of progressDocs) {
    const mid = String(p.materialId);
    if (activeVersionByMat.get(mid) === p.generationVersion) {
      progressByConceptId.set(String(p.conceptId), p);
    }
  }

  const roomPrefByTopicId = new Map<string, PalaceEnvironmentId>();
  for (const pref of roomPrefs) {
    const mid = String(pref.materialId);
    if (activeVersionByMat.get(mid) === pref.generationVersion) {
      roomPrefByTopicId.set(String(pref.topicId), pref.environmentId);
    }
  }

  const assignmentsByTopicId = new Map<string, PublicPalaceAssignment[]>();
  for (const a of assignments) {
    const mid = String(a.materialId);
    if (activeVersionByMat.get(mid) === a.generationVersion) {
      const tid = String(a.topicId);
      const list = assignmentsByTopicId.get(tid) ?? [];
      list.push(toPublicPalaceAssignment(a));
      assignmentsByTopicId.set(tid, list);
    }
  }

  const sessionCountByMat = new Map<string, number>(
    sessionCounts.map((r) => [String(r._id), r.count]),
  );

  const stats = emptyStats();
  stats.totalMaterials = subjectMaterials.length;

  const materialSummaries: SubjectMaterialSummary[] = [];
  const palaceWings: SubjectPalaceWing[] = [];
  const overdue: SubjectRevisionItem[] = [];
  const dueToday: SubjectRevisionItem[] = [];
  const upcoming: SubjectRevisionItem[] = [];
  const notAssessed: SubjectUnassessedItem[] = [];

  for (const mat of subjectMaterials) {
    const mid = String(mat._id);
    const pubMat = toPublicMaterial(mat);
    const isStructured =
      mat.structuringStatus === 'ready' && (mat.activeStructuringVersion ?? 0) > 0;
    if (isStructured) stats.structuredMaterials++;
    stats.completedSessionsCount += sessionCountByMat.get(mid) ?? 0;

    const matConcepts = activeConceptsByMat.get(mid) ?? [];
    let mCovered = 0;
    let mPartial = 0;
    let mIncorrect = 0;
    let mMissing = 0;
    let mNotAssessed = 0;
    let mDue = 0;

    for (const c of matConcepts) {
      const cid = String(c._id);
      const tid = String(c.topicId);
      const prog = progressByConceptId.get(cid);
      const sourcePages = (c.sourcePages ?? []).map((sp) => sp.pageNumber);

      if (!prog) {
        mNotAssessed++;
        notAssessed.push({
          conceptId: cid,
          conceptTitle: c.title,
          materialId: mid,
          materialTitle: mat.originalFileName,
          topicId: tid,
          topicTitle: topicTitleById.get(tid) ?? 'Topic',
          sourcePages,
        });
        continue;
      }

      if (prog.latestStatus === 'covered') mCovered++;
      else if (prog.latestStatus === 'partial') mPartial++;
      else if (prog.latestStatus === 'incorrect') mIncorrect++;
      else if (prog.latestStatus === 'missing') mMissing++;

      const schedule = resolveEffectiveRevisionSchedule(prog);
      const cat = classifyRevisionCategory(
        schedule.nextRevisionAt,
        now,
        tzOffsetMinutes,
      );
      const revItem: SubjectRevisionItem = {
        conceptId: cid,
        conceptTitle: c.title,
        materialId: mid,
        materialTitle: mat.originalFileName,
        topicId: tid,
        topicTitle: topicTitleById.get(tid) ?? 'Topic',
        latestStatus: prog.latestStatus,
        attemptCount: prog.attemptCount,
        lastAssessedAt: prog.lastAssessedAt.toISOString(),
        nextRevisionAt: schedule.nextRevisionAt.toISOString(),
        revisionIntervalMinutes: schedule.revisionIntervalMinutes,
        consecutiveCoveredCount: schedule.consecutiveCoveredCount,
        category: cat,
        sourcePages,
      };

      if (cat === 'overdue') {
        mDue++;
        stats.overdueCount++;
        overdue.push(revItem);
      } else if (cat === 'due_today') {
        mDue++;
        stats.dueTodayCount++;
        dueToday.push(revItem);
      } else {
        upcoming.push(revItem);
      }
    }

    stats.totalActiveConcepts += matConcepts.length;
    stats.coveredCount += mCovered;
    stats.partialCount += mPartial;
    stats.incorrectCount += mIncorrect;
    stats.missingCount += mMissing;
    stats.notAssessedCount += mNotAssessed;
    stats.assessedConcepts += mCovered + mPartial + mIncorrect + mMissing;
    stats.dueForRevisionCount += mDue;

    materialSummaries.push({
      material: pubMat,
      totalConcepts: matConcepts.length,
      coveredCount: mCovered,
      partialCount: mPartial,
      incorrectCount: mIncorrect,
      missingCount: mMissing,
      notAssessedCount: mNotAssessed,
      coveredPercent:
        matConcepts.length > 0
          ? Math.round((mCovered / matConcepts.length) * 100)
          : 0,
      dueForRevisionCount: mDue,
    });

    // Build architectural Palace Wing metadata from active topics & persisted assignments
    const matTopics = activeTopicsByMat.get(mid) ?? [];
    let wingAssigned = 0;
    const topicSummaries: SubjectPalaceTopicSummary[] = matTopics.map((t) => {
      const tid = String(t._id);
      const tConcepts = activeConceptsByTopic.get(tid) ?? [];
      const tAssignments = assignmentsByTopicId.get(tid) ?? [];
      wingAssigned += tAssignments.length;

      let tCovered = 0;
      for (const tc of tConcepts) {
        if (progressByConceptId.get(String(tc._id))?.latestStatus === 'covered') {
          tCovered++;
        }
      }

      const explicitEnv = roomPrefByTopicId.get(tid);
      return {
        topicId: tid,
        title: t.title,
        summary: t.summary ?? '',
        order: t.order,
        environmentId: explicitEnv ?? 'living_room',
        hasExplicitEnvironment: Boolean(explicitEnv),
        totalConcepts: tConcepts.length,
        coveredCount: tCovered,
        assignedCount: tAssignments.length,
        assignments: tAssignments,
      };
    });

    const repTopic = resolveRepresentativeTopic(
      topicSummaries,
      pubMat.representativePalaceTopicId,
    );

    palaceWings.push({
      materialId: mid,
      materialTitle: mat.originalFileName,
      isStructured,
      structuringStatus: pubMat.structuringStatus,
      activeGenerationVersion: mat.activeStructuringVersion ?? 0,
      totalConcepts: matConcepts.length,
      coveredCount: mCovered,
      assignedCount: wingAssigned,
      representativeTopicId: repTopic?.topicId ?? null,
      representativeEnvironmentId: repTopic?.environmentId ?? 'living_room',
      topics: topicSummaries,
    });
  }

  stats.coveredPercent =
    stats.totalActiveConcepts > 0
      ? Math.round((stats.coveredCount / stats.totalActiveConcepts) * 100)
      : 0;

  overdue.sort(
    (a, b) =>
      new Date(a.nextRevisionAt).getTime() - new Date(b.nextRevisionAt).getTime(),
  );
  dueToday.sort(
    (a, b) =>
      new Date(a.nextRevisionAt).getTime() - new Date(b.nextRevisionAt).getTime(),
  );
  upcoming.sort(
    (a, b) =>
      new Date(a.nextRevisionAt).getTime() - new Date(b.nextRevisionAt).getTime(),
  );

  return {
    subject: toPublicSubject(subject),
    stats,
    materials: materialSummaries,
    unassignedMaterials: unassignedDocs.map(toPublicMaterial),
    otherSubjects: otherSubjectDocs.map(toPublicSubject),
    palaceWings,
    revision: {
      summary: {
        overdueCount: overdue.length,
        dueTodayCount: dueToday.length,
        upcomingCount: upcoming.length,
        notAssessedCount: notAssessed.length,
        totalDueNow: overdue.length + dueToday.length,
      },
      overdue,
      dueToday,
      upcoming,
      notAssessed,
    },
  };
}
