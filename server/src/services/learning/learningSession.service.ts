import { Types, type HydratedDocument } from 'mongoose';
import { Concept, type IConcept } from '../../models/concept.model.js';
import { ConceptRelationship } from '../../models/conceptRelationship.model.js';
import {
  LearningSession,
  toPublicLearningSession,
  type ILearningEvaluationContextSnapshot,
  type PublicLearningSession,
} from '../../models/learningSession.model.js';
import { Material } from '../../models/material.model.js';
import { Topic, type ITopic } from '../../models/topic.model.js';
import { VisualInterpretation } from '../../models/visualInterpretation.model.js';
import { AppError } from '../../utils/appError.js';
import { logger } from '../../utils/logger.js';
import {
  getMaterialLearningProgress as fetchMaterialLearningProgress,
  recordCompletedSessionProgress,
  type MaterialLearningProgressResponse,
} from './conceptProgress.service.js';
import { GeminiLearningEvaluator } from './geminiLearningEvaluator.js';
import {
  LearningEvaluationError,
  type EvaluationConceptContext,
  type EvaluationRelationshipContext,
  type EvaluationVisualContext,
  type LearningEvaluationProvider,
} from './learningEvaluation.types.js';

export const MIN_EXPLANATION_LENGTH = 10;
export const MAX_EXPLANATION_LENGTH = 15_000;

export interface CreateLearningSessionInput {
  topicId?: string;
  conceptId?: string;
  sessionPurpose?: 'learning' | 'revision';
}

export interface SubmitExplanationInput {
  explanation: string;
}

export interface SubmitExplanationResult {
  session: PublicLearningSession;
  evaluationStatus: 'completed';
}

function assertValidObjectId(id: string, label: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(400, `Invalid ${label}`);
  }
  return new Types.ObjectId(id);
}

function buildFeynmanInstruction(
  scopeType: 'topic' | 'concept',
  topicTitle: string,
  conceptTitle?: string,
): string {
  if (scopeType === 'concept' && conceptTitle) {
    return `Explain "${conceptTitle}" (from "${topicTitle}") in your own words without looking at the source material. Focus on what it means, why it matters, and how it connects to related ideas.`;
  }
  return `Explain the topic "${topicTitle}" in your own words without looking at the source material. Cover the core concepts, how they work, and how they connect to one another.`;
}

async function buildEvaluationContextSnapshot(params: {
  materialId: Types.ObjectId;
  userId: string;
  generationVersion: number;
  scopeType: 'topic' | 'concept';
  topic: HydratedDocument<ITopic>;
  concepts: HydratedDocument<IConcept>[];
}): Promise<ILearningEvaluationContextSnapshot> {
  const { materialId, userId, generationVersion, scopeType, topic, concepts } =
    params;

  const generationFilter = { materialId, userId, generationVersion };
  const conceptIdList = concepts.map((c) => c._id);
  const conceptTitleById = new Map(
    concepts.map((c) => [String(c._id), c.title]),
  );

  const [relationshipDocs, visualDocs] = await Promise.all([
    ConceptRelationship.find({
      ...generationFilter,
      $or: [
        { sourceConceptId: { $in: conceptIdList } },
        { targetConceptId: { $in: conceptIdList } },
      ],
    }),
    VisualInterpretation.find({
      ...generationFilter,
      analysisStatus: 'analyzed',
      $or: [
        { relatedConceptIds: { $in: conceptIdList } },
        ...(scopeType === 'topic' ? [{ relatedTopicIds: topic._id }] : []),
      ],
    }),
  ]);

  const relationships: ILearningEvaluationContextSnapshot['relationships'] = [];
  for (const rel of relationshipDocs) {
    const srcTitle = conceptTitleById.get(String(rel.sourceConceptId));
    const tgtTitle = conceptTitleById.get(String(rel.targetConceptId));
    if (srcTitle && tgtTitle) {
      relationships.push({
        sourceConceptTitle: srcTitle,
        targetConceptTitle: tgtTitle,
        type: rel.type,
        rationale: rel.rationale ?? '',
      });
    }
  }

  return {
    topicTitle: topic.title,
    topicSummary: topic.summary ?? '',
    targetConcepts: concepts.map((c) => ({
      conceptId: c._id,
      slug: c.slug,
      title: c.title,
      explanation: c.explanation,
      keyPoints: [...(c.keyPoints ?? [])],
      keyTerms: (c.keyTerms ?? []).map((kt) => ({
        term: kt.term,
        definition: kt.definition,
      })),
      sourcePages: (c.sourcePages ?? []).map((sp) => sp.pageNumber),
      visualContext: (c.visualContext ?? []).map((vc) => ({
        title: vc.title,
        visualType: vc.visualType,
        takeaway: vc.takeaway,
        pageNumbers: [...(vc.pageNumbers ?? [])],
      })),
    })),
    relationships,
    visuals: visualDocs.map((v) => ({
      title: v.title,
      visualType: v.visualType,
      visibleDescription: v.visibleDescription ?? '',
      educationalTakeaway: v.educationalTakeaway ?? '',
      labelsAndComponents: [...(v.labelsAndComponents ?? [])],
      sourcePages: (v.sourcePages ?? []).map((sp) => sp.pageNumber),
    })),
  };
}

export class LearningSessionService {
  constructor(
    private readonly evaluator: LearningEvaluationProvider = new GeminiLearningEvaluator(),
  ) {}

  async createLearningSession(
    userId: string,
    materialId: string,
    input: CreateLearningSessionInput,
  ): Promise<PublicLearningSession> {
    const materialObjectId = assertValidObjectId(materialId, 'material ID');
    const rawTopicId = input.topicId?.trim();
    const rawConceptId = input.conceptId?.trim();

    if (!rawTopicId && !rawConceptId) {
      throw new AppError(
        400,
        'Either "topicId" or "conceptId" must be provided to start a learning session',
      );
    }

    const material = await Material.findOne({ _id: materialObjectId, userId });
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const activeVersion = material.activeStructuringVersion ?? 0;
    if (activeVersion <= 0 || material.structuringStatus !== 'ready') {
      throw new AppError(
        422,
        'Material must be structured before starting a learning session',
      );
    }

    if (rawConceptId) {
      const conceptObjectId = assertValidObjectId(rawConceptId, 'concept ID');
      const concept = await Concept.findOne({
        _id: conceptObjectId,
        materialId: material._id,
        userId,
        generationVersion: activeVersion,
      });
      if (!concept) {
        throw new AppError(
          404,
          'Concept not found in the active material generation',
        );
      }

      if (rawTopicId) {
        const requestedTopicObjectId = assertValidObjectId(
          rawTopicId,
          'topic ID',
        );
        if (!concept.topicId.equals(requestedTopicObjectId)) {
          throw new AppError(
            400,
            'Selected concept does not belong to the specified topic',
          );
        }
      }

      const topic = await Topic.findOne({
        _id: concept.topicId,
        materialId: material._id,
        userId,
        generationVersion: activeVersion,
      });
      if (!topic) {
        throw new AppError(
          404,
          'Parent topic not found in the active material generation',
        );
      }

      const evaluationContextSnapshot = await buildEvaluationContextSnapshot({
        materialId: material._id,
        userId,
        generationVersion: activeVersion,
        scopeType: 'concept',
        topic,
        concepts: [concept],
      });

      const created = await LearningSession.create({
        userId: material.userId,
        materialId: material._id,
        generationVersion: activeVersion,
        scopeType: 'concept',
        sessionPurpose: input.sessionPurpose ?? 'learning',
        topicId: topic._id,
        topicTitle: topic.title,
        selectedConceptIds: [concept._id],
        conceptTargets: [
          {
            conceptId: concept._id,
            slug: concept.slug,
            title: concept.title,
          },
        ],
        evaluationContextSnapshot,
        promptInstruction: buildFeynmanInstruction(
          'concept',
          topic.title,
          concept.title,
        ),
        status: 'in_progress',
      });

      return toPublicLearningSession(created);
    }

    // Topic-scoped session
    const topicObjectId = assertValidObjectId(rawTopicId!, 'topic ID');
    const topic = await Topic.findOne({
      _id: topicObjectId,
      materialId: material._id,
      userId,
      generationVersion: activeVersion,
    });
    if (!topic) {
      throw new AppError(
        404,
        'Topic not found in the active material generation',
      );
    }

    const concepts = await Concept.find({
      materialId: material._id,
      topicId: topic._id,
      userId,
      generationVersion: activeVersion,
    }).sort({ order: 1 });

    if (concepts.length === 0) {
      throw new AppError(
        422,
        'Selected topic has no structured concepts to evaluate',
      );
    }

    const evaluationContextSnapshot = await buildEvaluationContextSnapshot({
      materialId: material._id,
      userId,
      generationVersion: activeVersion,
      scopeType: 'topic',
      topic,
      concepts,
    });

    const created = await LearningSession.create({
      userId: material.userId,
      materialId: material._id,
      generationVersion: activeVersion,
      scopeType: 'topic',
      sessionPurpose: input.sessionPurpose ?? 'learning',
      topicId: topic._id,
      topicTitle: topic.title,
      selectedConceptIds: concepts.map((c) => c._id),
      conceptTargets: concepts.map((c) => ({
        conceptId: c._id,
        slug: c.slug,
        title: c.title,
      })),
      evaluationContextSnapshot,
      promptInstruction: buildFeynmanInstruction('topic', topic.title),
      status: 'in_progress',
    });

    return toPublicLearningSession(created);
  }

  async listMaterialLearningSessions(
    userId: string,
    materialId: string,
  ): Promise<PublicLearningSession[]> {
    const materialObjectId = assertValidObjectId(materialId, 'material ID');
    const material = await Material.findOne({ _id: materialObjectId, userId });
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const sessions = await LearningSession.find({
      userId,
      materialId: material._id,
    }).sort({ createdAt: -1 });

    return sessions.map(toPublicLearningSession);
  }

  async getLearningSession(
    userId: string,
    sessionId: string,
  ): Promise<PublicLearningSession> {
    const sessionObjectId = assertValidObjectId(sessionId, 'session ID');
    const session = await LearningSession.findOne({
      _id: sessionObjectId,
      userId,
    });
    if (!session) {
      throw new AppError(404, 'Learning session not found');
    }

    return toPublicLearningSession(session);
  }

  async submitLearningExplanation(
    userId: string,
    sessionId: string,
    input: SubmitExplanationInput,
  ): Promise<SubmitExplanationResult> {
    const sessionObjectId = assertValidObjectId(sessionId, 'session ID');

    if (typeof input.explanation !== 'string') {
      throw new AppError(400, '"explanation" must be a string');
    }
    const explanationText = input.explanation.trim();
    if (explanationText.length < MIN_EXPLANATION_LENGTH) {
      throw new AppError(
        400,
        `Explanation must be at least ${MIN_EXPLANATION_LENGTH} characters long`,
      );
    }
    if (explanationText.length > MAX_EXPLANATION_LENGTH) {
      throw new AppError(
        400,
        `Explanation cannot exceed ${MAX_EXPLANATION_LENGTH} characters`,
      );
    }

    if (!this.evaluator.isConfigured) {
      throw new LearningEvaluationError(
        'EVALUATION_PROVIDER_NOT_CONFIGURED',
        503,
        'Learning evaluation provider is not configured',
      );
    }

    // Atomically claim the session for evaluation to prevent duplicate submissions
    const now = new Date();
    const claimed = await LearningSession.findOneAndUpdate(
      {
        _id: sessionObjectId,
        userId,
        status: 'in_progress',
      },
      {
        $set: {
          status: 'evaluating',
          explanationText,
          submittedAt: now,
          errorCode: null,
          errorMessage: null,
        },
      },
      { new: true },
    );

    if (!claimed) {
      const existing = await LearningSession.findOne({
        _id: sessionObjectId,
        userId,
      });
      if (!existing) {
        throw new AppError(404, 'Learning session not found');
      }
      throw new AppError(
        409,
        `Learning session cannot be submitted because its status is "${existing.status}"`,
      );
    }

    try {
      // Prefer the compact session-scoped context snapshot captured at session
      // creation so students can complete in-progress sessions even if the
      // material is subsequently restructured and old generation docs are purged.
      let snapshot = claimed.evaluationContextSnapshot ?? null;

      if (!snapshot || snapshot.targetConcepts.length === 0) {
        // Fallback for any legacy session without an embedded snapshot: strictly
        // load from the session's original generationVersion (never newer).
        const generationFilter = {
          materialId: claimed.materialId,
          userId,
          generationVersion: claimed.generationVersion,
        };

        const [topicDoc, conceptDocs] = await Promise.all([
          Topic.findOne({ ...generationFilter, _id: claimed.topicId }),
          Concept.find({
            ...generationFilter,
            _id: { $in: claimed.selectedConceptIds },
          }).sort({ order: 1 }),
        ]);

        if (!topicDoc || conceptDocs.length === 0) {
          throw new AppError(
            409,
            'The original structuring generation for this learning session is no longer available. Please start a new learning session.',
          );
        }

        snapshot = await buildEvaluationContextSnapshot({
          materialId: claimed.materialId,
          userId,
          generationVersion: claimed.generationVersion,
          scopeType: claimed.scopeType,
          topic: topicDoc,
          concepts: conceptDocs,
        });
      }

      const targetConcepts: EvaluationConceptContext[] =
        snapshot.targetConcepts.map((c) => ({
          conceptId: String(c.conceptId),
          slug: c.slug,
          title: c.title,
          explanation: c.explanation,
          keyPoints: [...(c.keyPoints ?? [])],
          keyTerms: (c.keyTerms ?? []).map((kt) => ({
            term: kt.term,
            definition: kt.definition,
          })),
          sourcePages: [...(c.sourcePages ?? [])],
          visualContext: (c.visualContext ?? []).map((vc) => ({
            title: vc.title,
            visualType: vc.visualType,
            takeaway: vc.takeaway,
            pageNumbers: [...(vc.pageNumbers ?? [])],
          })),
        }));

      const relationships: EvaluationRelationshipContext[] = (
        snapshot.relationships ?? []
      ).map((rel) => ({
        sourceConceptTitle: rel.sourceConceptTitle,
        targetConceptTitle: rel.targetConceptTitle,
        type: rel.type,
        rationale: rel.rationale ?? '',
      }));

      const visuals: EvaluationVisualContext[] = (snapshot.visuals ?? []).map(
        (v) => ({
          title: v.title,
          visualType: v.visualType,
          visibleDescription: v.visibleDescription ?? '',
          educationalTakeaway: v.educationalTakeaway ?? '',
          labelsAndComponents: [...(v.labelsAndComponents ?? [])],
          sourcePages: [...(v.sourcePages ?? [])],
        }),
      );

      const evaluated = await this.evaluator.evaluateExplanation({
        sessionId: String(claimed._id),
        userId,
        materialId: String(claimed.materialId),
        generationVersion: claimed.generationVersion,
        scopeType: claimed.scopeType,
        topicTitle: snapshot.topicTitle,
        topicSummary: snapshot.topicSummary ?? '',
        targetConcepts,
        relationships,
        visuals,
        explanationText,
      });

      const evaluatedAt = new Date();
      const completed = await LearningSession.findOneAndUpdate(
        {
          _id: claimed._id,
          userId,
          status: 'evaluating',
        },
        {
          $set: {
            status: 'completed',
            evaluatedAt,
            evaluation: {
              overallScore: evaluated.overallScore,
              scores: evaluated.scores,
              conceptAssessments: evaluated.conceptAssessments.map((a) => ({
                conceptId: new Types.ObjectId(a.conceptId),
                conceptTitle: a.conceptTitle,
                status: a.status,
                confidence: a.confidence,
                reasoning: a.reasoning,
                whatStudentGotRight: a.whatStudentGotRight,
                whatIsMissingOrIncorrect: a.whatIsMissingOrIncorrect,
                sourcePages: a.sourcePages,
              })),
              strengths: evaluated.strengths,
              knowledgeGaps: evaluated.knowledgeGaps,
              improvementSuggestions: evaluated.improvementSuggestions,
              uncertainClaims: evaluated.uncertainClaims,
              evaluatedAt,
            },
            errorCode: null,
            errorMessage: null,
          },
        },
        { new: true },
      );

      if (!completed) {
        throw new AppError(500, 'Failed to persist completed learning evaluation');
      }

      // Idempotently update persistent concept-level progress from completed evaluation
      await recordCompletedSessionProgress(completed).catch((progressError) => {
        logger.error(
          `Failed to update concept progress for session ${completed._id}`,
          progressError,
        );
      });

      return {
        session: toPublicLearningSession(completed),
        evaluationStatus: 'completed',
      };
    } catch (error) {
      const errorCode =
        error instanceof LearningEvaluationError
          ? error.code
          : error instanceof AppError && error.statusCode === 409
            ? 'GENERATION_SUPERSEDED'
            : 'EVALUATION_FAILED';
      const safeMessage =
        error instanceof LearningEvaluationError || error instanceof AppError
          ? error.message
          : 'Failed to evaluate learning explanation';

      logger.error(
        `Learning session evaluation failed (session ${claimed._id}, ${errorCode})`,
        error,
      );

      await LearningSession.updateOne(
        { _id: claimed._id, userId, status: 'evaluating' },
        {
          $set: {
            status: 'failed',
            errorCode,
            errorMessage: safeMessage.slice(0, 500),
          },
        },
      ).catch(() => {});

      if (error instanceof LearningEvaluationError || error instanceof AppError) {
        throw error;
      }
      throw new LearningEvaluationError('EVALUATION_FAILED', 500, safeMessage);
    }
  }

  async getMaterialLearningProgress(
    userId: string,
    materialId: string,
  ): Promise<MaterialLearningProgressResponse> {
    return fetchMaterialLearningProgress(userId, materialId);
  }
}

export const learningSessionService = new LearningSessionService();
