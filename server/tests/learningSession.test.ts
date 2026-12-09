import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import * as databaseConfig from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { AiUsageRecord } from '../src/models/aiUsageRecord.model.js';
import { LearningSession } from '../src/models/learningSession.model.js';
import {
  GeminiClient,
  type GeminiSdkAdapter,
} from '../src/services/ai/geminiClient.js';
import { ModelRouter } from '../src/services/ai/modelRouter.js';
import { computeGroundedEvaluationScores } from '../src/services/learning/evaluationScoring.js';
import {
  GeminiLearningEvaluator,
  validateLearningEvaluationOutput,
} from '../src/services/learning/geminiLearningEvaluator.js';
import {
  LearningEvaluationError,
  type LearningEvaluationProvider,
} from '../src/services/learning/learningEvaluation.types.js';
import { LearningSessionService } from '../src/services/learning/learningSession.service.js';
import { signAuthToken } from '../src/utils/jwt.js';
import { logger } from '../src/utils/logger.js';

const USER_A_ID = '507f1f77bcf86cd799439011';
const USER_B_ID = '507f1f77bcf86cd799439022';
const MATERIAL_ID = '507f1f77bcf86cd799439099';
const SESSION_ID = '507f1f77bcf86cd799439888';
const CONCEPT_1_ID = '507f1f77bcf86cd799439201';
const CONCEPT_2_ID = '507f1f77bcf86cd799439202';
const CONCEPT_3_ID = '507f1f77bcf86cd799439203';
const CONCEPT_4_ID = '507f1f77bcf86cd799439204';
const VALID_ORIGIN = 'http://localhost:5173';

function makeAuthCookie(userId: string): string {
  return `${env.authCookieName}=${signAuthToken(userId)}`;
}

describe('Phase 6A Feynman Learning Engine & Evaluation (unit)', () => {
  beforeEach(() => {
    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(1);
    vi.spyOn(logger, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('computeGroundedEvaluationScores', () => {
    it('keeps missing concepts out of correctness penalties while reflecting them in completeness', () => {
      // 2 covered, 2 missing: completeness = 50, addressed correctness anchor = 100
      const result = computeGroundedEvaluationScores({
        conceptStatuses: ['covered', 'covered', 'missing', 'missing'],
        modelScores: {
          correctness: 95,
          completeness: 99, // arbitrary inflated model score must be overridden by grounded completeness (50)
          clarity: 88,
          conceptualConnections: 70,
        },
      });

      expect(result.scores.completeness).toBe(50);
      expect(result.scores.correctness).toBe(95); // within [85, 100] of anchor 100
      expect(result.scores.clarity).toBe(88);
      expect(result.scores.conceptualConnections).toBe(70);
      // 0.35*95 + 0.30*50 + 0.20*88 + 0.15*70 = 33.25 + 15 + 17.6 + 10.5 = 76.35 -> 76
      expect(result.overallScore).toBe(76);
    });

    it('bounds arbitrary model correctness scores against all four gap statuses', () => {
      // covered (1.0), partial (0.65), incorrect (0.0), missing (excluded from correctness)
      // addressed avg = (1 + 0.65 + 0) / 3 = 55; completeness = (1 + 0.5 + 0.25 + 0) / 4 = 44
      const result = computeGroundedEvaluationScores({
        conceptStatuses: ['covered', 'partial', 'incorrect', 'missing'],
        modelScores: {
          correctness: 100, // inflated -> clamped to anchor + 15 = 70
          completeness: 100, // overridden -> 44
          clarity: 80,
          conceptualConnections: 75,
        },
      });

      expect(result.scores.completeness).toBe(44);
      expect(result.scores.correctness).toBe(70);
      expect(result.overallScore).toBe(
        Math.round(0.35 * 70 + 0.3 * 44 + 0.2 * 80 + 0.15 * 75),
      );
    });

    it('scores 0 correctness and 0 connections when all concepts are missing', () => {
      const result = computeGroundedEvaluationScores({
        conceptStatuses: ['missing', 'missing'],
        modelScores: {
          correctness: 80,
          completeness: 50,
          clarity: 90,
          conceptualConnections: 60,
        },
      });

      expect(result.scores.correctness).toBe(0);
      expect(result.scores.completeness).toBe(0);
      expect(result.scores.clarity).toBe(25);
      expect(result.scores.conceptualConnections).toBe(0);
      expect(result.overallScore).toBe(5);
    });
  });

  describe('validateLearningEvaluationOutput', () => {
    const targets = [
      {
        conceptId: CONCEPT_1_ID,
        slug: 'active-recall',
        title: 'Active Recall',
        explanation: 'Retrieving from memory strengthens pathways.',
        keyPoints: [],
        keyTerms: [],
        sourcePages: [1],
        visualContext: [],
      },
      {
        conceptId: CONCEPT_2_ID,
        slug: 'spacing-effect',
        title: 'Spacing Effect',
        explanation: 'Distributing study over time improves retention.',
        keyPoints: [],
        keyTerms: [],
        sourcePages: [2],
        visualContext: [],
      },
      {
        conceptId: CONCEPT_3_ID,
        slug: 'interleaving',
        title: 'Interleaving',
        explanation: 'Mixing related problem types strengthens discrimination.',
        keyPoints: [],
        keyTerms: [],
        sourcePages: [3],
        visualContext: [],
      },
      {
        conceptId: CONCEPT_4_ID,
        slug: 'feynman-technique',
        title: 'Feynman Technique',
        explanation: 'Explaining simply exposes knowledge gaps.',
        keyPoints: [],
        keyTerms: [],
        sourcePages: [4],
        visualContext: [],
      },
    ];

    it('validates all four knowledge-gap statuses and preserves uncertainClaims', () => {
      const validated = validateLearningEvaluationOutput(
        {
          scores: {
            correctness: 60,
            completeness: 50,
            clarity: 78,
            conceptualConnections: 65,
          },
          conceptAssessments: [
            {
              conceptId: CONCEPT_1_ID,
              status: 'covered',
              confidence: 'high',
              reasoning: 'Explained accurately in their own words.',
              whatStudentGotRight: 'Described memory retrieval strengthening.',
              whatIsMissingOrIncorrect: '',
              sourcePages: [1, 999],
            },
            {
              conceptId: CONCEPT_2_ID,
              status: 'partial',
              confidence: 'medium',
              reasoning: 'Mentioned breaks but missed consolidation interval.',
              whatStudentGotRight: 'Noted avoiding cramming.',
              whatIsMissingOrIncorrect: 'Did not explain spaced intervals.',
              sourcePages: [2],
            },
            {
              conceptId: CONCEPT_3_ID,
              status: 'incorrect',
              confidence: 'high',
              reasoning: 'Confused interleaving with blocked repetition.',
              whatStudentGotRight: '',
              whatIsMissingOrIncorrect: 'Described studying one topic repeatedly.',
              sourcePages: [3],
            },
            {
              conceptId: CONCEPT_4_ID,
              status: 'missing',
              confidence: 'high',
              reasoning: 'Not addressed in the student explanation.',
              whatStudentGotRight: '',
              whatIsMissingOrIncorrect: 'Omitted Feynman technique.',
              sourcePages: [],
            },
          ],
          strengths: ['Clear explanation of active recall in plain language.'],
          knowledgeGaps: ['Confused interleaving with blocked practice.'],
          improvementSuggestions: ['Review page 3 on interleaving vs blocking.'],
          uncertainClaims: [
            'Student claimed 20-minute breaks are optimal; material does not specify an exact minute count.',
          ],
        },
        targets,
      );

      expect(validated.conceptAssessments.map((a) => a.status)).toEqual([
        'covered',
        'partial',
        'incorrect',
        'missing',
      ]);
      expect(validated.conceptAssessments[0].sourcePages).toEqual([1]);
      expect(validated.conceptAssessments[3].sourcePages).toEqual([4]);
      expect(validated.uncertainClaims).toHaveLength(1);
    });

    it('rejects responses that omit a target concept or emit an invalid status', () => {
      expect(() =>
        validateLearningEvaluationOutput(
          {
            scores: {
              correctness: 80,
              completeness: 80,
              clarity: 80,
              conceptualConnections: 80,
            },
            conceptAssessments: [
              {
                conceptId: CONCEPT_1_ID,
                status: 'covered',
                confidence: 'high',
                reasoning: 'Good.',
              },
            ],
            strengths: [],
            knowledgeGaps: [],
            improvementSuggestions: [],
          },
          targets,
        ),
      ).toThrow(/omitted assessment/i);

      expect(() =>
        validateLearningEvaluationOutput(
          {
            scores: {
              correctness: 80,
              completeness: 80,
              clarity: 80,
              conceptualConnections: 80,
            },
            conceptAssessments: [
              {
                conceptId: CONCEPT_1_ID,
                status: 'mastered',
                confidence: 'high',
                reasoning: 'Invalid status',
              },
            ],
            strengths: [],
            knowledgeGaps: [],
            improvementSuggestions: [],
          },
          [targets[0]],
        ),
      ).toThrow(/Invalid concept gap status/i);
    });
  });

  describe('GeminiLearningEvaluator', () => {
    it('evaluates via mocked Gemini SDK and records AiUsageRecord with stage learning_evaluation', async () => {
      const adapter: GeminiSdkAdapter = {
        countTokens: vi.fn().mockResolvedValue({ totalTokens: 650 }),
        generateContent: vi.fn().mockResolvedValue({
          text: JSON.stringify({
            scores: {
              correctness: 92,
              completeness: 100,
              clarity: 90,
              conceptualConnections: 85,
            },
            conceptAssessments: [
              {
                conceptId: CONCEPT_1_ID,
                status: 'covered',
                confidence: 'high',
                reasoning: 'Clear explanation using paraphrased terminology.',
                whatStudentGotRight: 'Accurate retrieval mechanism.',
                whatIsMissingOrIncorrect: '',
                sourcePages: [1],
              },
            ],
            strengths: ['Strong paraphrasing without jargon.'],
            knowledgeGaps: [],
            improvementSuggestions: ['Add a concrete study example.'],
            uncertainClaims: [],
          }),
          usageMetadata: {
            promptTokenCount: 700,
            candidatesTokenCount: 210,
            totalTokenCount: 910,
          },
        }),
      };

      const createUsageSpy = vi
        .spyOn(AiUsageRecord, 'create')
        .mockResolvedValue({} as never);

      const evaluator = new GeminiLearningEvaluator(
        new GeminiClient({
          apiKey: 'fake-key-eval',
          sdkAdapterFactory: () => adapter,
        }),
        new ModelRouter({
          fastModelId: 'gemini-3.1-flash-lite',
          standardModelId: 'gemini-3.8-flash',
        }),
        () => new Date('2026-12-06T00:00:00.000Z'),
        null,
      );

      const result = await evaluator.evaluateExplanation({
        sessionId: SESSION_ID,
        userId: USER_A_ID,
        materialId: MATERIAL_ID,
        generationVersion: 1,
        scopeType: 'concept',
        topicTitle: 'Memory Science',
        topicSummary: 'How memory forms.',
        targetConcepts: [
          {
            conceptId: CONCEPT_1_ID,
            slug: 'active-recall',
            title: 'Active Recall',
            explanation: 'Testing memory strengthens neural pathways.',
            keyPoints: ['Pulling info from memory'],
            keyTerms: [],
            sourcePages: [1],
            visualContext: [],
          },
        ],
        relationships: [],
        visuals: [],
        explanationText:
          'Active recall means trying to pull information out of your own head instead of rereading notes, which makes memory stronger.',
      });

      expect(result.overallScore).toBeGreaterThan(85);
      expect(result.conceptAssessments[0].status).toBe('covered');
      expect(createUsageSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          stage: 'learning_evaluation',
          chunkId: `session-${SESSION_ID}`,
          outcome: 'succeeded',
        }),
      );
    });
  });

  describe('HTTP routes, auth, validation & duplicate submission guards', () => {
    it('enforces authentication, payload validation, cross-user isolation, and duplicate submission 409', async () => {
      const fakeEvaluator: LearningEvaluationProvider = {
        isConfigured: true,
        evaluateExplanation: vi.fn().mockRejectedValue(
          new LearningEvaluationError('EVALUATION_FAILED', 503, 'Provider down'),
        ),
      };
      const service = new LearningSessionService(fakeEvaluator);
      const app = createApp({ learningSessionService: service });

      // Unauthenticated -> 401
      const unauthRes = await request(app).get(
        `/api/learning-sessions/${SESSION_ID}`,
      );
      expect(unauthRes.status).toBe(401);

      // Missing topicId & conceptId -> 400
      const badCreate = await request(app)
        .post(`/api/materials/${MATERIAL_ID}/learning-sessions`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID))
        .send({});
      expect(badCreate.status).toBe(400);

      // Too-short explanation -> 400
      const shortSubmit = await request(app)
        .post(`/api/learning-sessions/${SESSION_ID}/submit`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID))
        .send({ explanation: 'too short' });
      expect(shortSubmit.status).toBe(400);

      // Cross-user access -> 404
      vi.spyOn(LearningSession, 'findOne').mockResolvedValueOnce(null);
      const otherUserRes = await request(app)
        .get(`/api/learning-sessions/${SESSION_ID}`)
        .set('Cookie', makeAuthCookie(USER_B_ID));
      expect(otherUserRes.status).toBe(404);

      // Duplicate submission -> 409
      vi.spyOn(LearningSession, 'findOneAndUpdate').mockResolvedValueOnce(null);
      vi.spyOn(LearningSession, 'findOne').mockResolvedValueOnce({
        _id: new Types.ObjectId(SESSION_ID),
        userId: new Types.ObjectId(USER_A_ID),
        status: 'completed',
      } as never);
      const dupRes = await request(app)
        .post(`/api/learning-sessions/${SESSION_ID}/submit`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID))
        .send({
          explanation:
            'This is a valid-length explanation attempting a duplicate submission.',
        });
      expect(dupRes.status).toBe(409);
    });
  });
});
