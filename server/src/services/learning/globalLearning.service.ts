import { Types } from 'mongoose';
import { Concept } from '../../models/concept.model.js';
import {
  ConceptProgress,
  type IConceptProgress,
} from '../../models/conceptProgress.model.js';
import {
  LearningSession,
  type ConceptGapStatus,
} from '../../models/learningSession.model.js';
import { Material, type MaterialStatus, type MaterialStructuringStatus } from '../../models/material.model.js';
import {
  PalaceAssignment,
  type PalaceEnvironmentId,
  type PalaceObjectId,
} from '../../models/palaceAssignment.model.js';
import { PalaceRoomPreference } from '../../models/palaceRoomPreference.model.js';
import { Topic } from '../../models/topic.model.js';
import { AppError } from '../../utils/appError.js';
import { recordCompletedSessionProgress } from './conceptProgress.service.js';
import {
  classifyRevisionCategory,
  MINUTES_MS,
  resolveEffectiveRevisionSchedule,
  REVISION_STATUS_PRIORITY,
  type RevisionCategory,
} from './revisionScheduler.js';

export interface RevisionPalaceLocation {
  materialId: string;
  topicId: string;
  roomSectionId: string;
  objectId: PalaceObjectId;
  environmentId: PalaceEnvironmentId;
}

export interface PublicRevisionItem {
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
  palaceLocation: RevisionPalaceLocation | null;
}

export interface PublicUnassessedRevisionItem {
  conceptId: string;
  conceptTitle: string;
  materialId: string;
  materialTitle: string;
  topicId: string;
  topicTitle: string;
  sourcePages: number[];
  palaceLocation: RevisionPalaceLocation | null;
}

export interface GlobalRevisionQueueResponse {
  generatedAt: string;
  summary: {
    overdueCount: number;
    dueTodayCount: number;
    upcomingCount: number;
    notAssessedCount: number;
    totalDueNow: number;
  };
  materials: Array<{ id: string; title: string }>;
  overdue: PublicRevisionItem[];
  dueToday: PublicRevisionItem[];
  upcoming: PublicRevisionItem[];
  notAssessed: PublicUnassessedRevisionItem[];
}

export interface DashboardActivityDay {
  dateKey: string;
  label: string;
  completedSessions: number;
}

export interface DashboardRecentMaterial {
  id: string;
  title: string;
  status: MaterialStatus;
  structuringStatus: MaterialStructuringStatus;
  activeStructuringVersion: number;
  conceptCount: number;
  assessmentCoveragePercent: number | null;
  coveredPercent: number | null;
  updatedAt: string;
}

export interface LearningDashboardResponse {
  generatedAt: string;
  summary: {
    dueForRevisionCount: number;
    overdueCount: number;
    dueTodayCount: number;
    coveredCount: number;
    needsAttentionCount: number;
    completedSessionsCount: number;
    structuredMaterialsCount: number;
    totalMaterialsCount: number;
    totalActiveConcepts: number;
  };
  todaysRevisions: PublicRevisionItem[];
  inProgressSession: {
    sessionId: string;
    materialId: string;
    materialTitle: string;
    title: string;
    scopeType: 'topic' | 'concept';
    updatedAt: string;
  } | null;
  recentActivity: DashboardActivityDay[];
  recentMaterials: DashboardRecentMaterial[];
  featuredPalace: {
    materialId: string;
    materialTitle: string;
    topicCount: number;
    conceptCount: number;
    assignedLandmarksCount: number;
  } | null;
}

export interface GlobalMaterialProgressItem {
  materialId: string;
  materialTitle: string;
  activeGenerationVersion: number;
  totalConcepts: number;
  assessedCount: number;
  notAssessedCount: number;
  coveredCount: number;
  partialCount: number;
  incorrectCount: number;
  missingCount: number;
  assessmentCoveragePercent: number;
  coveredPercent: number;
  dueForRevisionCount: number;
}

export interface GlobalWeakConceptItem {
  conceptId: string;
  conceptTitle: string;
  materialId: string;
  materialTitle: string;
  topicId: string;
  topicTitle: string;
  latestStatus: Exclude<ConceptGapStatus, 'covered'>;
  attemptCount: number;
  lastAssessedAt: string;
  nextRevisionAt: string;
  isDueForRevision: boolean;
  sourcePages: number[];
  palaceLocation: RevisionPalaceLocation | null;
}

export interface GlobalSessionHistoryItem {
  sessionId: string;
  materialId: string;
  materialTitle: string;
  title: string;
  scopeType: 'topic' | 'concept';
  generationVersion: number;
  isHistoricalGeneration: boolean;
  overallScore: number;
  evaluatedAt: string;
}

export interface GlobalLearningProgressResponse {
  generatedAt: string;
  summary: {
    totalConcepts: number;
    assessedCount: number;
    notAssessedCount: number;
    coveredCount: number;
    partialCount: number;
    incorrectCount: number;
    missingCount: number;
    assessmentCoveragePercent: number;
    coveredPercent: number;
    totalCompletedSessions: number;
    dueForRevisionCount: number;
  };
  materials: GlobalMaterialProgressItem[];
  weakConcepts: GlobalWeakConceptItem[];
  recentSessions: GlobalSessionHistoryItem[];
}

export interface RevisionQueueOptions {
  tzOffsetMinutes?: number;
  materialId?: string;
  status?: string;
  category?: string;
  limit?: number;
  now?: Date;
}

function clampTzOffset(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(-840, Math.min(840, Math.trunc(raw)));
}

function toLocalDateKey(date: Date, tzOffsetMinutes: number): string {
  const shifted = new Date(date.getTime() - tzOffsetMinutes * MINUTES_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function compareRevisionItems(a: PublicRevisionItem, b: PublicRevisionItem): number {
  const catRank: Record<RevisionCategory, number> = {
    overdue: 0,
    due_today: 1,
    upcoming: 2,
  };
  const catDiff = catRank[a.category] - catRank[b.category];
  if (catDiff !== 0) return catDiff;

  const statusDiff =
    REVISION_STATUS_PRIORITY[a.latestStatus] -
    REVISION_STATUS_PRIORITY[b.latestStatus];
  if (statusDiff !== 0) return statusDiff;

  const dueDiff =
    new Date(a.nextRevisionAt).getTime() - new Date(b.nextRevisionAt).getTime();
  if (dueDiff !== 0) return dueDiff;

  return a.conceptTitle.localeCompare(b.conceptTitle);
}

interface AggregatedUserLearningSnapshot {
  now: Date;
  tzOffsetMinutes: number;
  allMaterials: Array<{
    _id: Types.ObjectId;
    originalFileName: string;
    status: MaterialStatus;
    structuringStatus?: MaterialStructuringStatus;
    activeStructuringVersion?: number;
    topicCount?: number | null;
    conceptCount?: number | null;
    updatedAt: Date;
  }>;
  structuredMaterials: Array<{
    id: string;
    title: string;
    activeVersion: number;
    topicCount: number;
  }>;
  overdue: PublicRevisionItem[];
  dueToday: PublicRevisionItem[];
  upcoming: PublicRevisionItem[];
  notAssessed: PublicUnassessedRevisionItem[];
  perMaterial: GlobalMaterialProgressItem[];
  weakConcepts: GlobalWeakConceptItem[];
  totalConcepts: number;
  assessedCount: number;
  notAssessedCount: number;
  coveredCount: number;
  partialCount: number;
  incorrectCount: number;
  missingCount: number;
  totalCompletedSessions: number;
  completedSessions: Array<{
    _id: Types.ObjectId;
    materialId: Types.ObjectId;
    generationVersion: number;
    scopeType: 'topic' | 'concept';
    topicTitle: string;
    conceptTargets: Array<{ title: string }>;
    evaluatedAt?: Date | null;
    updatedAt: Date;
    evaluation?: { overallScore: number; evaluatedAt?: Date | null } | null;
  }>;
  inProgressSession: LearningDashboardResponse['inProgressSession'];
  assignedCountByMaterialId: Map<string, number>;
}

async function loadUserLearningSnapshot(
  userId: string,
  tzOffsetMinutes: number,
  now: Date = new Date(),
): Promise<AggregatedUserLearningSnapshot> {
  if (!Types.ObjectId.isValid(userId)) {
    throw new AppError(400, 'Invalid user ID');
  }
  const userObjectId = new Types.ObjectId(userId);

  const allMaterials = await Material.find({ userId: userObjectId })
    .select(
      'originalFileName status structuringStatus activeStructuringVersion topicCount conceptCount updatedAt',
    )
    .sort({ updatedAt: -1 })
    .lean();

  const activeMaterials = allMaterials.filter(
    (m) =>
      m.structuringStatus === 'ready' && (m.activeStructuringVersion ?? 0) > 0,
  );

  const materialTitleById = new Map<string, string>();
  const activeVersionByMaterialId = new Map<string, number>();
  for (const m of allMaterials) {
    const id = String(m._id);
    materialTitleById.set(id, m.originalFileName);
    if (m.structuringStatus === 'ready' && (m.activeStructuringVersion ?? 0) > 0) {
      activeVersionByMaterialId.set(id, m.activeStructuringVersion ?? 0);
    }
  }

  const activePairs = activeMaterials.map((m) => ({
    materialId: m._id,
    generationVersion: m.activeStructuringVersion ?? 0,
  }));

  // Fetch all user sessions (completed + latest in-progress) in parallel
  const [completedSessions, latestInProgress] = await Promise.all([
    LearningSession.find({
      userId: userObjectId,
      status: 'completed',
      evaluation: { $ne: null },
    })
      .sort({ evaluatedAt: -1, updatedAt: -1 })
      .lean(),
    LearningSession.findOne({
      userId: userObjectId,
      status: 'in_progress',
    })
      .sort({ updatedAt: -1 })
      .lean(),
  ]);

  // If no structured materials exist, return a clean empty snapshot
  if (activePairs.length === 0) {
    const inProgress = latestInProgress
      ? {
          sessionId: String(latestInProgress._id),
          materialId: String(latestInProgress.materialId),
          materialTitle:
            materialTitleById.get(String(latestInProgress.materialId)) ??
            'Study Material',
          title:
            latestInProgress.scopeType === 'concept' &&
            latestInProgress.conceptTargets?.[0]
              ? latestInProgress.conceptTargets[0].title
              : latestInProgress.topicTitle,
          scopeType: latestInProgress.scopeType,
          updatedAt: latestInProgress.updatedAt.toISOString(),
        }
      : null;

    return {
      now,
      tzOffsetMinutes,
      allMaterials,
      structuredMaterials: [],
      overdue: [],
      dueToday: [],
      upcoming: [],
      notAssessed: [],
      perMaterial: [],
      weakConcepts: [],
      totalConcepts: 0,
      assessedCount: 0,
      notAssessedCount: 0,
      coveredCount: 0,
      partialCount: 0,
      incorrectCount: 0,
      missingCount: 0,
      totalCompletedSessions: completedSessions.length,
      completedSessions,
      inProgressSession: inProgress,
      assignedCountByMaterialId: new Map(),
    };
  }

  // Ensure any completed sessions on active generations are reflected in ConceptProgress (idempotent)
  const activePairKeySet = new Set(
    activePairs.map((p) => `${String(p.materialId)}:${p.generationVersion}`),
  );
  const progressDocsInitial = await ConceptProgress.find({
    userId: userObjectId,
    $or: activePairs,
  }).lean();

  const processedSessionIdSet = new Set<string>();
  for (const p of progressDocsInitial) {
    for (const sid of p.processedSessionIds ?? []) {
      processedSessionIdSet.add(String(sid));
    }
  }

  const unrecordedActiveSessions = completedSessions.filter((s) => {
    const key = `${String(s.materialId)}:${s.generationVersion}`;
    return activePairKeySet.has(key) && !processedSessionIdSet.has(String(s._id));
  });

  if (unrecordedActiveSessions.length > 0) {
    // Hydrate only missing sessions chronologically so schedules progress accurately
    const chronologicalIds = [...unrecordedActiveSessions]
      .reverse()
      .map((s) => s._id);
    const hydratedSessions = await LearningSession.find({
      _id: { $in: chronologicalIds },
    }).sort({ evaluatedAt: 1, createdAt: 1 });
    for (const session of hydratedSessions) {
      await recordCompletedSessionProgress(session);
    }
  }

  // Bulk-load active-generation topics, concepts, progress, palace assignments & room prefs
  const [topics, concepts, progressDocs, palaceAssignments, roomPrefs] =
    await Promise.all([
      Topic.find({ userId: userObjectId, $or: activePairs })
        .select('_id materialId title order')
        .lean(),
      Concept.find({ userId: userObjectId, $or: activePairs })
        .select('_id materialId topicId title order sourcePages')
        .lean(),
      unrecordedActiveSessions.length > 0
        ? ConceptProgress.find({ userId: userObjectId, $or: activePairs }).lean()
        : Promise.resolve(progressDocsInitial),
      PalaceAssignment.find({ userId: userObjectId, $or: activePairs }).lean(),
      PalaceRoomPreference.find({
        userId: userObjectId,
        $or: activePairs,
      }).lean(),
    ]);

  const topicTitleById = new Map<string, string>();
  const topicCountByMaterialId = new Map<string, number>();
  for (const t of topics) {
    topicTitleById.set(String(t._id), t.title);
    const mid = String(t.materialId);
    topicCountByMaterialId.set(mid, (topicCountByMaterialId.get(mid) ?? 0) + 1);
  }

  const envByTopicKey = new Map<string, PalaceEnvironmentId>();
  for (const pref of roomPrefs) {
    envByTopicKey.set(
      `${String(pref.materialId)}:${String(pref.topicId)}`,
      pref.environmentId,
    );
  }

  const palaceByConceptId = new Map<string, RevisionPalaceLocation>();
  const assignedCountByMaterialId = new Map<string, number>();
  for (const a of palaceAssignments) {
    const mid = String(a.materialId);
    const tid = String(a.topicId);
    const cid = String(a.conceptId);
    assignedCountByMaterialId.set(
      mid,
      (assignedCountByMaterialId.get(mid) ?? 0) + 1,
    );
    palaceByConceptId.set(cid, {
      materialId: mid,
      topicId: tid,
      roomSectionId: a.roomSectionId,
      objectId: a.objectId,
      environmentId: envByTopicKey.get(`${mid}:${tid}`) ?? 'living_room',
    });
  }

  const progressByConceptId = new Map<string, IConceptProgress>();
  for (const p of progressDocs) {
    progressByConceptId.set(String(p.conceptId), p);
  }

  // Per-material accumulators
  const perMaterialMap = new Map<string, GlobalMaterialProgressItem>();
  for (const m of activeMaterials) {
    const mid = String(m._id);
    perMaterialMap.set(mid, {
      materialId: mid,
      materialTitle: m.originalFileName,
      activeGenerationVersion: m.activeStructuringVersion ?? 1,
      totalConcepts: 0,
      assessedCount: 0,
      notAssessedCount: 0,
      coveredCount: 0,
      partialCount: 0,
      incorrectCount: 0,
      missingCount: 0,
      assessmentCoveragePercent: 0,
      coveredPercent: 0,
      dueForRevisionCount: 0,
    });
  }

  const overdue: PublicRevisionItem[] = [];
  const dueToday: PublicRevisionItem[] = [];
  const upcoming: PublicRevisionItem[] = [];
  const notAssessed: PublicUnassessedRevisionItem[] = [];
  const weakConcepts: GlobalWeakConceptItem[] = [];

  let totalConcepts = 0;
  let assessedCount = 0;
  let notAssessedCount = 0;
  let coveredCount = 0;
  let partialCount = 0;
  let incorrectCount = 0;
  let missingCount = 0;

  for (const c of concepts) {
    const cid = String(c._id);
    const mid = String(c.materialId);
    const tid = String(c.topicId);
    const matStats = perMaterialMap.get(mid);
    if (!matStats) continue;

    const materialTitle = materialTitleById.get(mid) ?? 'Study Material';
    const topicTitle = topicTitleById.get(tid) ?? 'Topic';
    const sourcePages = Array.from(
      new Set((c.sourcePages ?? []).map((sp) => sp.pageNumber)),
    ).sort((a, b) => a - b);
    const palaceLocation = palaceByConceptId.get(cid) ?? null;

    totalConcepts += 1;
    matStats.totalConcepts += 1;

    const prog = progressByConceptId.get(cid);
    if (!prog) {
      notAssessedCount += 1;
      matStats.notAssessedCount += 1;
      notAssessed.push({
        conceptId: cid,
        conceptTitle: c.title,
        materialId: mid,
        materialTitle,
        topicId: tid,
        topicTitle,
        sourcePages,
        palaceLocation,
      });
      continue;
    }

    assessedCount += 1;
    matStats.assessedCount += 1;

    if (prog.latestStatus === 'covered') {
      coveredCount += 1;
      matStats.coveredCount += 1;
    } else if (prog.latestStatus === 'partial') {
      partialCount += 1;
      matStats.partialCount += 1;
    } else if (prog.latestStatus === 'incorrect') {
      incorrectCount += 1;
      matStats.incorrectCount += 1;
    } else if (prog.latestStatus === 'missing') {
      missingCount += 1;
      matStats.missingCount += 1;
    }

    const schedule = resolveEffectiveRevisionSchedule(prog);
    const category = classifyRevisionCategory(
      schedule.nextRevisionAt,
      now,
      tzOffsetMinutes,
    );
    const isDueNow = category === 'overdue';
    if (category === 'overdue' || category === 'due_today') {
      matStats.dueForRevisionCount += 1;
    }

    const revItem: PublicRevisionItem = {
      conceptId: cid,
      conceptTitle: c.title,
      materialId: mid,
      materialTitle,
      topicId: tid,
      topicTitle,
      latestStatus: prog.latestStatus,
      attemptCount: prog.attemptCount,
      lastAssessedAt: prog.lastAssessedAt.toISOString(),
      nextRevisionAt: schedule.nextRevisionAt.toISOString(),
      revisionIntervalMinutes: schedule.revisionIntervalMinutes,
      consecutiveCoveredCount: schedule.consecutiveCoveredCount,
      category,
      sourcePages,
      palaceLocation,
    };

    if (category === 'overdue') {
      overdue.push(revItem);
    } else if (category === 'due_today') {
      dueToday.push(revItem);
    } else {
      upcoming.push(revItem);
    }

    if (prog.latestStatus !== 'covered') {
      weakConcepts.push({
        conceptId: cid,
        conceptTitle: c.title,
        materialId: mid,
        materialTitle,
        topicId: tid,
        topicTitle,
        latestStatus: prog.latestStatus,
        attemptCount: prog.attemptCount,
        lastAssessedAt: prog.lastAssessedAt.toISOString(),
        nextRevisionAt: schedule.nextRevisionAt.toISOString(),
        isDueForRevision: isDueNow,
        sourcePages,
        palaceLocation,
      });
    }
  }

  overdue.sort(compareRevisionItems);
  dueToday.sort(compareRevisionItems);
  upcoming.sort(compareRevisionItems);
  notAssessed.sort(
    (a, b) =>
      a.materialTitle.localeCompare(b.materialTitle) ||
      a.topicTitle.localeCompare(b.topicTitle) ||
      a.conceptTitle.localeCompare(b.conceptTitle),
  );
  weakConcepts.sort(
    (a, b) =>
      Number(b.isDueForRevision) - Number(a.isDueForRevision) ||
      REVISION_STATUS_PRIORITY[a.latestStatus] -
        REVISION_STATUS_PRIORITY[b.latestStatus] ||
      new Date(a.nextRevisionAt).getTime() -
        new Date(b.nextRevisionAt).getTime(),
  );

  const perMaterial: GlobalMaterialProgressItem[] = [];
  for (const m of activeMaterials) {
    const stats = perMaterialMap.get(String(m._id));
    if (!stats) continue;
    stats.assessmentCoveragePercent =
      stats.totalConcepts > 0
        ? Math.round((stats.assessedCount / stats.totalConcepts) * 100)
        : 0;
    stats.coveredPercent =
      stats.totalConcepts > 0
        ? Math.round((stats.coveredCount / stats.totalConcepts) * 100)
        : 0;
    perMaterial.push(stats);
  }

  const inProgressSession = latestInProgress
    ? {
        sessionId: String(latestInProgress._id),
        materialId: String(latestInProgress.materialId),
        materialTitle:
          materialTitleById.get(String(latestInProgress.materialId)) ??
          'Study Material',
        title:
          latestInProgress.scopeType === 'concept' &&
          latestInProgress.conceptTargets?.[0]
            ? latestInProgress.conceptTargets[0].title
            : latestInProgress.topicTitle,
        scopeType: latestInProgress.scopeType,
        updatedAt: latestInProgress.updatedAt.toISOString(),
      }
    : null;

  return {
    now,
    tzOffsetMinutes,
    allMaterials,
    structuredMaterials: activeMaterials.map((m) => ({
      id: String(m._id),
      title: m.originalFileName,
      activeVersion: m.activeStructuringVersion ?? 1,
      topicCount: topicCountByMaterialId.get(String(m._id)) ?? m.topicCount ?? 0,
    })),
    overdue,
    dueToday,
    upcoming,
    notAssessed,
    perMaterial,
    weakConcepts,
    totalConcepts,
    assessedCount,
    notAssessedCount,
    coveredCount,
    partialCount,
    incorrectCount,
    missingCount,
    totalCompletedSessions: completedSessions.length,
    completedSessions,
    inProgressSession,
    assignedCountByMaterialId,
  };
}

export async function getGlobalRevisionQueue(
  userId: string,
  options: RevisionQueueOptions = {},
): Promise<GlobalRevisionQueueResponse> {
  const tzOffset = clampTzOffset(options.tzOffsetMinutes);
  const now = options.now ?? new Date();
  const limit = Math.max(1, Math.min(200, options.limit ?? 100));

  const snapshot = await loadUserLearningSnapshot(userId, tzOffset, now);

  const filterMaterialId = options.materialId?.trim() || null;
  const filterStatus = options.status?.trim() || null;
  const filterCategory = options.category?.trim() || null;

  const filterScheduled = (items: PublicRevisionItem[]) =>
    items
      .filter((item) => {
        if (filterMaterialId && item.materialId !== filterMaterialId) {
          return false;
        }
        if (filterStatus && item.latestStatus !== filterStatus) {
          return false;
        }
        return true;
      })
      .slice(0, limit);

  const filterUnassessed = (items: PublicUnassessedRevisionItem[]) =>
    items
      .filter((item) => {
        if (filterMaterialId && item.materialId !== filterMaterialId) {
          return false;
        }
        if (filterStatus && filterStatus !== 'not_assessed') {
          return false;
        }
        return true;
      })
      .slice(0, limit);

  const overdue =
    !filterCategory || filterCategory === 'overdue'
      ? filterScheduled(snapshot.overdue)
      : [];
  const dueToday =
    !filterCategory || filterCategory === 'due_today'
      ? filterScheduled(snapshot.dueToday)
      : [];
  const upcoming =
    !filterCategory || filterCategory === 'upcoming'
      ? filterScheduled(snapshot.upcoming)
      : [];
  const notAssessed =
    !filterCategory || filterCategory === 'not_assessed'
      ? filterUnassessed(snapshot.notAssessed)
      : [];

  return {
    generatedAt: now.toISOString(),
    summary: {
      overdueCount: snapshot.overdue.length,
      dueTodayCount: snapshot.dueToday.length,
      upcomingCount: snapshot.upcoming.length,
      notAssessedCount: snapshot.notAssessed.length,
      totalDueNow: snapshot.overdue.length,
    },
    materials: snapshot.structuredMaterials.map((m) => ({
      id: m.id,
      title: m.title,
    })),
    overdue,
    dueToday,
    upcoming,
    notAssessed,
  };
}

export async function getLearningDashboard(
  userId: string,
  options: { tzOffsetMinutes?: number; now?: Date } = {},
): Promise<LearningDashboardResponse> {
  const tzOffset = clampTzOffset(options.tzOffsetMinutes);
  const now = options.now ?? new Date();
  const snapshot = await loadUserLearningSnapshot(userId, tzOffset, now);

  // Build 7-day activity window in student's local calendar days (including 0-activity days)
  const dayCounts = new Map<string, number>();
  for (const s of snapshot.completedSessions) {
    const ts = s.evaluation?.evaluatedAt ?? s.evaluatedAt ?? s.updatedAt;
    if (ts instanceof Date) {
      const key = toLocalDateKey(ts, tzOffset);
      dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
    }
  }

  const recentActivity: DashboardActivityDay[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dayUtc = new Date(now.getTime() - offset * 24 * 60 * MINUTES_MS);
    const shifted = new Date(dayUtc.getTime() - tzOffset * MINUTES_MS);
    const dateKey = toLocalDateKey(dayUtc, tzOffset);
    const label =
      offset === 0 ? 'Today' : WEEKDAY_SHORT[shifted.getUTCDay()];
    recentActivity.push({
      dateKey,
      label,
      completedSessions: dayCounts.get(dateKey) ?? 0,
    });
  }

  const perMatMap = new Map(
    snapshot.perMaterial.map((m) => [m.materialId, m]),
  );

  const recentMaterials: DashboardRecentMaterial[] = snapshot.allMaterials
    .slice(0, 4)
    .map((m) => {
      const mid = String(m._id);
      const stats = perMatMap.get(mid);
      return {
        id: mid,
        title: m.originalFileName,
        status: m.status,
        structuringStatus: m.structuringStatus ?? 'idle',
        activeStructuringVersion: m.activeStructuringVersion ?? 0,
        conceptCount: stats?.totalConcepts ?? m.conceptCount ?? 0,
        assessmentCoveragePercent: stats
          ? stats.assessmentCoveragePercent
          : null,
        coveredPercent: stats ? stats.coveredPercent : null,
        updatedAt: m.updatedAt.toISOString(),
      };
    });

  // Highest-priority due items (overdue first, then due today)
  const todaysRevisions = [...snapshot.overdue, ...snapshot.dueToday].slice(
    0,
    5,
  );

  const firstStructured = snapshot.structuredMaterials[0] ?? null;
  const featuredPalace = firstStructured
    ? {
        materialId: firstStructured.id,
        materialTitle: firstStructured.title,
        topicCount: firstStructured.topicCount,
        conceptCount:
          perMatMap.get(firstStructured.id)?.totalConcepts ?? 0,
        assignedLandmarksCount:
          snapshot.assignedCountByMaterialId.get(firstStructured.id) ?? 0,
      }
    : null;

  return {
    generatedAt: now.toISOString(),
    summary: {
      dueForRevisionCount: snapshot.overdue.length + snapshot.dueToday.length,
      overdueCount: snapshot.overdue.length,
      dueTodayCount: snapshot.dueToday.length,
      coveredCount: snapshot.coveredCount,
      needsAttentionCount:
        snapshot.partialCount + snapshot.incorrectCount + snapshot.missingCount,
      completedSessionsCount: snapshot.totalCompletedSessions,
      structuredMaterialsCount: snapshot.structuredMaterials.length,
      totalMaterialsCount: snapshot.allMaterials.length,
      totalActiveConcepts: snapshot.totalConcepts,
    },
    todaysRevisions,
    inProgressSession: snapshot.inProgressSession,
    recentActivity,
    recentMaterials,
    featuredPalace,
  };
}

export async function getGlobalLearningProgress(
  userId: string,
  options: { tzOffsetMinutes?: number; historyLimit?: number; now?: Date } = {},
): Promise<GlobalLearningProgressResponse> {
  const tzOffset = clampTzOffset(options.tzOffsetMinutes);
  const now = options.now ?? new Date();
  const historyLimit = Math.max(1, Math.min(50, options.historyLimit ?? 20));
  const snapshot = await loadUserLearningSnapshot(userId, tzOffset, now);

  const materialTitleById = new Map(
    snapshot.allMaterials.map((m) => [String(m._id), m.originalFileName]),
  );
  const activeVersionByMatId = new Map(
    snapshot.structuredMaterials.map((m) => [m.id, m.activeVersion]),
  );

  const recentSessions: GlobalSessionHistoryItem[] = snapshot.completedSessions
    .slice(0, historyLimit)
    .map((s) => {
      const mid = String(s.materialId);
      const activeVer = activeVersionByMatId.get(mid) ?? 0;
      const evaluatedAt =
        s.evaluation?.evaluatedAt ?? s.evaluatedAt ?? s.updatedAt;
      const title =
        s.scopeType === 'concept' && s.conceptTargets?.[0]
          ? s.conceptTargets[0].title
          : s.topicTitle;
      return {
        sessionId: String(s._id),
        materialId: mid,
        materialTitle: materialTitleById.get(mid) ?? 'Study Material',
        title,
        scopeType: s.scopeType,
        generationVersion: s.generationVersion,
        isHistoricalGeneration: activeVer > 0 && s.generationVersion !== activeVer,
        overallScore: s.evaluation?.overallScore ?? 0,
        evaluatedAt: evaluatedAt.toISOString(),
      };
    });

  const assessmentCoveragePercent =
    snapshot.totalConcepts > 0
      ? Math.round((snapshot.assessedCount / snapshot.totalConcepts) * 100)
      : 0;
  const coveredPercent =
    snapshot.totalConcepts > 0
      ? Math.round((snapshot.coveredCount / snapshot.totalConcepts) * 100)
      : 0;

  return {
    generatedAt: now.toISOString(),
    summary: {
      totalConcepts: snapshot.totalConcepts,
      assessedCount: snapshot.assessedCount,
      notAssessedCount: snapshot.notAssessedCount,
      coveredCount: snapshot.coveredCount,
      partialCount: snapshot.partialCount,
      incorrectCount: snapshot.incorrectCount,
      missingCount: snapshot.missingCount,
      assessmentCoveragePercent,
      coveredPercent,
      totalCompletedSessions: snapshot.totalCompletedSessions,
      dueForRevisionCount: snapshot.overdue.length + snapshot.dueToday.length,
    },
    materials: snapshot.perMaterial,
    weakConcepts: snapshot.weakConcepts.slice(0, 20),
    recentSessions,
  };
}
