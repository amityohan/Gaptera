import { Types, type HydratedDocument } from 'mongoose';
import { Concept } from '../../models/concept.model.js';
import {
  ConceptProgress,
  toPublicConceptProgress,
  type PublicConceptProgress,
} from '../../models/conceptProgress.model.js';
import {
  LearningSession,
  type ConceptGapStatus,
  type ILearningSession,
} from '../../models/learningSession.model.js';
import { Material } from '../../models/material.model.js';
import { Topic } from '../../models/topic.model.js';
import { AppError } from '../../utils/appError.js';
import {
  computeNextRevisionSchedule,
  COVERED_INTERVAL_DAYS,
  INCORRECT_OR_MISSING_INTERVAL_MINUTES,
  MINUTES_PER_DAY,
  PARTIAL_INTERVAL_MINUTES,
} from './revisionScheduler.js';

export interface PublicUnassessedConcept {
  conceptId: string;
  conceptSlug: string;
  conceptTitle: string;
  topicId: string;
  topicTitle: string;
  sourcePages: number[];
}

export interface PublicWeakConceptRecommendation {
  conceptId: string;
  conceptTitle: string;
  topicId: string;
  topicTitle: string;
  latestStatus: Exclude<ConceptGapStatus, 'covered'>;
  attemptCount: number;
  lastAssessedAt: string;
  latestSessionId: string;
  sourcePages: number[];
  priorityReason: string;
}

export interface PublicRecentSessionScore {
  sessionId: string;
  title: string;
  scopeType: 'topic' | 'concept';
  generationVersion: number;
  overallScore: number;
  evaluatedAt: string;
}

export interface MaterialLearningProgressResponse {
  materialId: string;
  activeGenerationVersion: number;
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
    improvedCount: number;
    needsAttentionCount: number;
    totalCompletedSessions: number;
    currentGenerationCompletedSessions: number;
    hasHistoricalSessions: boolean;
  };
  conceptProgress: PublicConceptProgress[];
  unassessedConcepts: PublicUnassessedConcept[];
  weakConcepts: PublicWeakConceptRecommendation[];
  recentSessions: PublicRecentSessionScore[];
}

const WEAK_STATUS_PRIORITY: Record<Exclude<ConceptGapStatus, 'covered'>, number> =
  {
    incorrect: 0,
    partial: 1,
    missing: 2,
  };

const WEAK_STATUS_REASON: Record<Exclude<ConceptGapStatus, 'covered'>, string> = {
  incorrect: 'Misunderstanding detected — review and clarify first',
  partial: 'Partially explained — strengthen missing details',
  missing: 'Not addressed in your last attempt — practice recalling it',
};

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

/**
 * Idempotently updates persistent `ConceptProgress` records for every concept
 * assessed in a completed `LearningSession`. Never increments progress twice
 * for the same session ID, and ignores unfinished/failed sessions.
 */
export async function recordCompletedSessionProgress(
  session: HydratedDocument<ILearningSession>,
): Promise<void> {
  if (session.status !== 'completed' || !session.evaluation) {
    return;
  }

  const evaluatedAt =
    session.evaluation.evaluatedAt ?? session.evaluatedAt ?? new Date();
  const slugByConceptId = new Map<string, string>();
  for (const target of session.conceptTargets ?? []) {
    slugByConceptId.set(String(target.conceptId), target.slug);
  }

  for (const assessment of session.evaluation.conceptAssessments ?? []) {
    const conceptId = assessment.conceptId;
    const conceptSlug =
      slugByConceptId.get(String(conceptId)) ??
      assessment.conceptTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 120);

    const status = assessment.status;
    const filterBase = {
      userId: session.userId,
      materialId: session.materialId,
      generationVersion: session.generationVersion,
      conceptId,
    };

    const coveredIntervalsMinutes = COVERED_INTERVAL_DAYS.map(
      (days) => days * MINUTES_PER_DAY,
    );

    const tryAtomicUpdate = () =>
      ConceptProgress.findOneAndUpdate(
        {
          ...filterBase,
          processedSessionIds: { $ne: session._id },
        },
        [
          {
            $set: {
              previousStatus: '$latestStatus',
              latestStatus: status,
              latestConfidence: assessment.confidence,
              conceptTitle: assessment.conceptTitle,
              conceptSlug,
              topicId: session.topicId,
              topicTitle: session.topicTitle,
              lastAssessedAt: evaluatedAt,
              lastReviewedAt: evaluatedAt,
              latestSessionId: session._id,
              attemptCount: { $add: ['$attemptCount', 1] },
              coveredCount: {
                $add: ['$coveredCount', status === 'covered' ? 1 : 0],
              },
              partialCount: {
                $add: ['$partialCount', status === 'partial' ? 1 : 0],
              },
              incorrectCount: {
                $add: ['$incorrectCount', status === 'incorrect' ? 1 : 0],
              },
              missingCount: {
                $add: ['$missingCount', status === 'missing' ? 1 : 0],
              },
              consecutiveCoveredCount:
                status === 'covered'
                  ? { $add: [{ $ifNull: ['$consecutiveCoveredCount', 0] }, 1] }
                  : 0,
              processedSessionIds: {
                $concatArrays: ['$processedSessionIds', [session._id]],
              },
            },
          },
          {
            $set: {
              revisionIntervalMinutes:
                status === 'incorrect' || status === 'missing'
                  ? INCORRECT_OR_MISSING_INTERVAL_MINUTES
                  : status === 'partial'
                    ? PARTIAL_INTERVAL_MINUTES
                    : {
                        $arrayElemAt: [
                          coveredIntervalsMinutes,
                          {
                            $min: [
                              {
                                $max: [
                                  { $subtract: ['$consecutiveCoveredCount', 1] },
                                  0,
                                ],
                              },
                              coveredIntervalsMinutes.length - 1,
                            ],
                          },
                        ],
                      },
            },
          },
          {
            $set: {
              nextRevisionAt: {
                $dateAdd: {
                  startDate: evaluatedAt,
                  unit: 'minute',
                  amount: '$revisionIntervalMinutes',
                },
              },
            },
          },
        ],
        { new: true },
      );

    const updated = await tryAtomicUpdate();
    if (updated) {
      continue;
    }

    // Either the progress document does not exist yet or this session was already applied.
    const alreadyExists = await ConceptProgress.findOne(filterBase).select(
      '_id processedSessionIds',
    );
    if (alreadyExists) {
      // Session already recorded — idempotent no-op!
      continue;
    }

    const initialSchedule = computeNextRevisionSchedule(status, 0, evaluatedAt);
    try {
      await ConceptProgress.create({
        ...filterBase,
        conceptSlug: conceptSlug || 'concept',
        conceptTitle: assessment.conceptTitle,
        topicId: session.topicId,
        topicTitle: session.topicTitle,
        latestStatus: status,
        previousStatus: null,
        latestConfidence: assessment.confidence,
        attemptCount: 1,
        coveredCount: status === 'covered' ? 1 : 0,
        partialCount: status === 'partial' ? 1 : 0,
        incorrectCount: status === 'incorrect' ? 1 : 0,
        missingCount: status === 'missing' ? 1 : 0,
        lastAssessedAt: evaluatedAt,
        latestSessionId: session._id,
        processedSessionIds: [session._id],
        nextRevisionAt: initialSchedule.nextRevisionAt,
        revisionIntervalMinutes: initialSchedule.revisionIntervalMinutes,
        consecutiveCoveredCount: initialSchedule.consecutiveCoveredCount,
        lastReviewedAt: initialSchedule.lastReviewedAt,
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        // Concurrent creation race: retry the idempotent conditional update once
        await tryAtomicUpdate();
      } else {
        throw error;
      }
    }
  }
}

/**
 * Simple idempotent backfill so completed Phase 6A/6B learning sessions on the
 * active generation contribute to `ConceptProgress` without re-running Gemini.
 */
async function backfillCompletedSessionsForGeneration(
  userId: Types.ObjectId,
  materialId: Types.ObjectId,
  generationVersion: number,
): Promise<void> {
  if (generationVersion <= 0) {
    return;
  }

  const completedSessions = await LearningSession.find({
    userId,
    materialId,
    generationVersion,
    status: 'completed',
    evaluation: { $ne: null },
  }).sort({ evaluatedAt: 1, createdAt: 1 });

  for (const session of completedSessions) {
    await recordCompletedSessionProgress(session);
  }
}

export async function getMaterialLearningProgress(
  userId: string,
  materialId: string,
): Promise<MaterialLearningProgressResponse> {
  if (!Types.ObjectId.isValid(materialId)) {
    throw new AppError(400, 'Invalid material ID');
  }

  const materialObjectId = new Types.ObjectId(materialId);
  const material = await Material.findOne({ _id: materialObjectId, userId });
  if (!material) {
    throw new AppError(404, 'Material not found');
  }

  const activeVersion = material.activeStructuringVersion ?? 0;
  const userObjectId = material.userId;

  if (activeVersion > 0) {
    await backfillCompletedSessionsForGeneration(
      userObjectId,
      material._id,
      activeVersion,
    );
  }

  const [topicDocs, conceptDocs, progressDocs, completedSessions] =
    await Promise.all([
      activeVersion > 0
        ? Topic.find({
            materialId: material._id,
            userId,
            generationVersion: activeVersion,
          }).sort({ order: 1 })
        : Promise.resolve([]),
      activeVersion > 0
        ? Concept.find({
            materialId: material._id,
            userId,
            generationVersion: activeVersion,
          }).sort({ order: 1 })
        : Promise.resolve([]),
      activeVersion > 0
        ? ConceptProgress.find({
            userId,
            materialId: material._id,
            generationVersion: activeVersion,
          }).sort({ lastAssessedAt: -1 })
        : Promise.resolve([]),
      LearningSession.find({
        userId,
        materialId: material._id,
        status: 'completed',
        evaluation: { $ne: null },
      })
        .sort({ evaluatedAt: -1, createdAt: -1 })
        .limit(50),
    ]);

  const topicTitleById = new Map<string, string>(
    topicDocs.map((t) => [String(t._id), t.title]),
  );
  const conceptPagesById = new Map<string, number[]>(
    conceptDocs.map((c) => [
      String(c._id),
      [...new Set((c.sourcePages ?? []).map((sp) => sp.pageNumber))].sort(
        (a, b) => a - b,
      ),
    ]),
  );
  const conceptOrderById = new Map<string, number>(
    conceptDocs.map((c, idx) => [String(c._id), idx]),
  );

  const progressByConceptId = new Map<string, PublicConceptProgress>();
  const publicProgressList: PublicConceptProgress[] = [];

  for (const doc of progressDocs) {
    const cid = String(doc.conceptId);
    const pub = toPublicConceptProgress(doc, conceptPagesById.get(cid) ?? []);
    progressByConceptId.set(cid, pub);
    publicProgressList.push(pub);
  }

  const unassessedConcepts: PublicUnassessedConcept[] = [];
  for (const concept of conceptDocs) {
    const cid = String(concept._id);
    if (!progressByConceptId.has(cid)) {
      unassessedConcepts.push({
        conceptId: cid,
        conceptSlug: concept.slug,
        conceptTitle: concept.title,
        topicId: String(concept.topicId),
        topicTitle: topicTitleById.get(String(concept.topicId)) ?? 'Topic',
        sourcePages: conceptPagesById.get(cid) ?? [],
      });
    }
  }

  let coveredCount = 0;
  let partialCount = 0;
  let incorrectCount = 0;
  let missingCount = 0;
  let improvedCount = 0;

  const weakConcepts: PublicWeakConceptRecommendation[] = [];

  for (const item of publicProgressList) {
    if (item.trend === 'improved') {
      improvedCount += 1;
    }
    switch (item.latestStatus) {
      case 'covered':
        coveredCount += 1;
        break;
      case 'partial':
        partialCount += 1;
        weakConcepts.push({
          conceptId: item.conceptId,
          conceptTitle: item.conceptTitle,
          topicId: item.topicId,
          topicTitle: item.topicTitle,
          latestStatus: 'partial',
          attemptCount: item.attemptCount,
          lastAssessedAt: item.lastAssessedAt,
          latestSessionId: item.latestSessionId,
          sourcePages: item.sourcePages,
          priorityReason: WEAK_STATUS_REASON.partial,
        });
        break;
      case 'incorrect':
        incorrectCount += 1;
        weakConcepts.push({
          conceptId: item.conceptId,
          conceptTitle: item.conceptTitle,
          topicId: item.topicId,
          topicTitle: item.topicTitle,
          latestStatus: 'incorrect',
          attemptCount: item.attemptCount,
          lastAssessedAt: item.lastAssessedAt,
          latestSessionId: item.latestSessionId,
          sourcePages: item.sourcePages,
          priorityReason: WEAK_STATUS_REASON.incorrect,
        });
        break;
      case 'missing':
        missingCount += 1;
        weakConcepts.push({
          conceptId: item.conceptId,
          conceptTitle: item.conceptTitle,
          topicId: item.topicId,
          topicTitle: item.topicTitle,
          latestStatus: 'missing',
          attemptCount: item.attemptCount,
          lastAssessedAt: item.lastAssessedAt,
          latestSessionId: item.latestSessionId,
          sourcePages: item.sourcePages,
          priorityReason: WEAK_STATUS_REASON.missing,
        });
        break;
    }
  }

  weakConcepts.sort((a, b) => {
    const prioDiff =
      WEAK_STATUS_PRIORITY[a.latestStatus] -
      WEAK_STATUS_PRIORITY[b.latestStatus];
    if (prioDiff !== 0) return prioDiff;
    const orderA = conceptOrderById.get(a.conceptId) ?? 9999;
    const orderB = conceptOrderById.get(b.conceptId) ?? 9999;
    return orderA - orderB;
  });

  const totalConcepts = conceptDocs.length;
  const assessedCount = publicProgressList.length;
  const notAssessedCount = unassessedConcepts.length;
  const assessmentCoveragePercent =
    totalConcepts > 0 ? Math.round((assessedCount / totalConcepts) * 100) : 0;
  const coveredPercent =
    totalConcepts > 0 ? Math.round((coveredCount / totalConcepts) * 100) : 0;

  const currentGenSessions = completedSessions.filter(
    (s) => s.generationVersion === activeVersion,
  );
  const hasHistoricalSessions = completedSessions.some(
    (s) => s.generationVersion !== activeVersion,
  );

  const recentSessions: PublicRecentSessionScore[] = completedSessions
    .slice(0, 6)
    .map((s) => ({
      sessionId: String(s._id),
      title:
        s.scopeType === 'concept' && s.conceptTargets.length > 0
          ? s.conceptTargets[0].title
          : s.topicTitle,
      scopeType: s.scopeType,
      generationVersion: s.generationVersion,
      overallScore: s.evaluation?.overallScore ?? 0,
      evaluatedAt: (s.evaluatedAt ?? s.createdAt).toISOString(),
    }));

  return {
    materialId: String(material._id),
    activeGenerationVersion: activeVersion,
    summary: {
      totalConcepts,
      assessedCount,
      notAssessedCount,
      coveredCount,
      partialCount,
      incorrectCount,
      missingCount,
      assessmentCoveragePercent,
      coveredPercent,
      improvedCount,
      needsAttentionCount: weakConcepts.length,
      totalCompletedSessions: completedSessions.length,
      currentGenerationCompletedSessions: currentGenSessions.length,
      hasHistoricalSessions,
    },
    conceptProgress: publicProgressList,
    unassessedConcepts,
    weakConcepts,
    recentSessions,
  };
}
