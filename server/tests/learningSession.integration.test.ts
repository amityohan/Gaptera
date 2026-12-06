import { resolve } from 'node:path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import {
  connectDatabase,
  disconnectDatabase,
  getDatabaseStatus,
} from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { AiUsageRecord } from '../src/models/aiUsageRecord.model.js';
import { Concept } from '../src/models/concept.model.js';
import { ConceptProgress } from '../src/models/conceptProgress.model.js';
import { ConceptRelationship } from '../src/models/conceptRelationship.model.js';
import { GenerationBudgetLedger } from '../src/models/generationBudgetLedger.model.js';
import { LearningSession } from '../src/models/learningSession.model.js';
import { Material } from '../src/models/material.model.js';
import { MaterialPage } from '../src/models/materialPage.model.js';
import { MaterialStructuringJob } from '../src/models/materialStructuringJob.model.js';
import { StructuringStageCache } from '../src/models/structuringStageCache.model.js';
import { Subtopic } from '../src/models/subtopic.model.js';
import { Topic } from '../src/models/topic.model.js';
import { User } from '../src/models/user.model.js';
import { VisualInterpretation } from '../src/models/visualInterpretation.model.js';
import { GeminiClient } from '../src/services/ai/geminiClient.js';
import { ModelRouter } from '../src/services/ai/modelRouter.js';
import { recordCompletedSessionProgress } from '../src/services/learning/conceptProgress.service.js';
import { GeminiLearningEvaluator } from '../src/services/learning/geminiLearningEvaluator.js';
import { LearningSessionService } from '../src/services/learning/learningSession.service.js';
import { materialStorage } from '../src/services/storage/localFileStorage.service.js';
import { ContentStructuringService } from '../src/services/structuring/contentStructuring.service.js';
import { logger } from '../src/utils/logger.js';
import { DeterministicStructuringProvider } from './helpers/deterministicStructuringProvider.js';
import { buildSimplePdf } from './helpers/pdfFixture.js';

dotenv.config({ path: resolve(process.cwd(), '.env') });

const REQUIRED_TEST_DB = 'gaptera_test';
const TEST_EMAIL_PREFIX = 'phase6a-';
const TEST_EMAIL_DOMAIN = '@gaptera-test.example';
const VALID_ORIGIN = 'http://localhost:5173';

function makeTestEmail(tag: string): string {
  return `${TEST_EMAIL_PREFIX}${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${TEST_EMAIL_DOMAIN}`;
}

function extractAuthCookiePair(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  const cookies = !raw ? [] : Array.isArray(raw) ? raw : [raw];
  const match = cookies.find((c) => c.startsWith(`${env.authCookieName}=`));
  if (!match) {
    throw new Error('Expected auth cookie');
  }
  return match.split(';')[0];
}

async function registerUser(
  app: ReturnType<typeof createApp>,
  tag: string,
): Promise<{ cookie: string; userId: string }> {
  const res = await request(app)
    .post('/api/auth/register')
    .set('Origin', VALID_ORIGIN)
    .send({
      name: 'Learning Test User',
      email: makeTestEmail(tag),
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });

  expect(res.status).toBe(201);
  return {
    cookie: extractAuthCookiePair(res),
    userId: res.body.user.id as string,
  };
}

describe('Phase 6A Learning Sessions real-MongoDB integration', () => {
  const createdStorageKeys: string[] = [];

  beforeAll(async () => {
    const uri = process.env.MONGODB_TEST_URI || process.env.MONGODB_URI;
    if (!uri) {
      throw new Error('MONGODB_TEST_URI or MONGODB_URI must be configured.');
    }

    await connectDatabase({ uri, dbName: REQUIRED_TEST_DB });
    if (
      getDatabaseStatus() !== 1 ||
      mongoose.connection.name !== REQUIRED_TEST_DB
    ) {
      await disconnectDatabase();
      throw new Error(
        `Refusing to run learning integration tests against database "${mongoose.connection.name}".`,
      );
    }

    await Promise.all([
      User.syncIndexes(),
      Material.syncIndexes(),
      MaterialPage.syncIndexes(),
      Topic.syncIndexes(),
      Subtopic.syncIndexes(),
      Concept.syncIndexes(),
      ConceptRelationship.syncIndexes(),
      VisualInterpretation.syncIndexes(),
      LearningSession.syncIndexes(),
      ConceptProgress.syncIndexes(),
      AiUsageRecord.syncIndexes(),
    ]);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const key of createdStorageKeys.splice(0)) {
      await materialStorage.delete(key).catch(() => {});
    }

    if (
      getDatabaseStatus() === 1 &&
      mongoose.connection.name === REQUIRED_TEST_DB
    ) {
      const testUsers = await User.find({
        email: { $regex: `^${TEST_EMAIL_PREFIX}.*${TEST_EMAIL_DOMAIN}$` },
      }).select('_id');
      const userIds = testUsers.map((u) => u._id);

      if (userIds.length > 0) {
        const mats = await Material.find({ userId: { $in: userIds } });
        for (const mat of mats) {
          await materialStorage.delete(mat.storageKey).catch(() => {});
        }
        await Promise.all([
          LearningSession.deleteMany({ userId: { $in: userIds } }),
          ConceptProgress.deleteMany({ userId: { $in: userIds } }),
          AiUsageRecord.deleteMany({ userId: { $in: userIds } }),
          GenerationBudgetLedger.deleteMany({ userId: { $in: userIds } }),
          MaterialStructuringJob.deleteMany({ userId: { $in: userIds } }),
          StructuringStageCache.deleteMany({ userId: { $in: userIds } }),
          VisualInterpretation.deleteMany({ userId: { $in: userIds } }),
          ConceptRelationship.deleteMany({ userId: { $in: userIds } }),
          Concept.deleteMany({ userId: { $in: userIds } }),
          Subtopic.deleteMany({ userId: { $in: userIds } }),
          Topic.deleteMany({ userId: { $in: userIds } }),
          MaterialPage.deleteMany({ userId: { $in: userIds } }),
        ]);
        await Material.deleteMany({ userId: { $in: userIds } });
        await User.deleteMany({ _id: { $in: userIds } });
      }
    }
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('runs full Feynman session workflow, validates ownership, prevents duplicates, handles failed evaluation, and enforces historical generation consistency', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});

    let shouldFailEvaluation = false;
    const evalAdapter = {
      countTokens: vi.fn().mockResolvedValue({ totalTokens: 550 }),
      generateContent: vi.fn().mockImplementation(async ({ contents }: { contents: string }) => {
        if (shouldFailEvaluation) {
          return {
            text: '{malformed evaluation json',
            usageMetadata: { promptTokenCount: 550, candidatesTokenCount: 20, totalTokenCount: 570 },
          };
        }

        // Extract target conceptIds directly from the prompt so assessments match real MongoDB IDs
        const matches = [...String(contents).matchAll(/conceptId:\s*([a-f0-9]{24})/g)].map(
          (m) => m[1],
        );
        const statuses = ['covered', 'partial', 'incorrect', 'missing'] as const;
        const assessments = matches.map((conceptId, idx) => ({
          conceptId,
          status: statuses[idx % statuses.length],
          confidence: 'high',
          reasoning: `Assessed concept ${idx + 1} as ${statuses[idx % statuses.length]}.`,
          whatStudentGotRight: idx === 0 ? 'Explained core idea accurately.' : '',
          whatIsMissingOrIncorrect: idx > 0 ? 'Missing key nuance.' : '',
          sourcePages: [1],
        }));

        return {
          text: JSON.stringify({
            scores: {
              correctness: 75,
              completeness: 60,
              clarity: 84,
              conceptualConnections: 72,
            },
            conceptAssessments: assessments,
            strengths: ['Clear structure and plain-language phrasing.'],
            knowledgeGaps: ['Missed details on secondary concepts.'],
            improvementSuggestions: ['Re-explain the spacing interval without notes.'],
            uncertainClaims: [],
          }),
          usageMetadata: {
            promptTokenCount: 550,
            candidatesTokenCount: 190,
            totalTokenCount: 740,
          },
        };
      }),
    };

    const structuringService = new ContentStructuringService(
      new DeterministicStructuringProvider(),
    );
    const evaluator = new GeminiLearningEvaluator(
      new GeminiClient({
        apiKey: 'fake-key-phase6a-int',
        maxRetries: 0,
        sdkAdapterFactory: () => evalAdapter,
      }),
      new ModelRouter({
        fastModelId: 'gemini-3.1-flash-lite',
        standardModelId: 'gemini-3.8-flash',
      }),
      () => new Date('2026-12-06T00:00:00.000Z'),
    );
    const learningService = new LearningSessionService(evaluator);
    const app = createApp({
      structuringService,
      learningSessionService: learningService,
    });

    const owner = await registerUser(app, 'owner');
    const intruder = await registerUser(app, 'intruder');

    // Upload, extract, and structure material (v1)
    const pdf = buildSimplePdf([
      'Page 1: Active recall strengthens memory retrieval pathways.',
      'Page 2: Spacing effect distributes practice across study intervals.',
      'Page 3: Feynman method uncovers knowledge gaps via plain explanations.',
    ]);
    const uploadRes = await request(app)
      .post('/api/materials')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie)
      .attach('file', pdf, {
        filename: 'feynman-study.pdf',
        contentType: 'application/pdf',
      });
    expect(uploadRes.status).toBe(201);
    const materialId = uploadRes.body.material.id as string;
    const matDoc = await Material.findById(materialId);
    createdStorageKeys.push(matDoc!.storageKey);

    const processRes = await request(app)
      .post(`/api/materials/${materialId}/process`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie);
    expect(processRes.status).toBe(200);

    await structuringService.structureMaterial(owner.userId, materialId, {
      profile: 'balanced',
    });

    const structureRes = await request(app)
      .get(`/api/materials/${materialId}/structure`)
      .set('Cookie', owner.cookie);
    expect(structureRes.status).toBe(200);
    const topic1 = structureRes.body.topics[0];
    const topic2 = structureRes.body.topics[1];
    const conceptInTopic2 =
      topic2.directConcepts[0] ?? topic2.subtopics[0]?.concepts[0];
    expect(conceptInTopic2).toBeDefined();

    // Mismatched topicId + conceptId -> 400
    const mismatchRes = await request(app)
      .post(`/api/materials/${materialId}/learning-sessions`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie)
      .send({ topicId: topic1.id, conceptId: conceptInTopic2.id });
    expect(mismatchRes.status).toBe(400);

    // Intruder cannot create session on owner's material -> 404
    const intruderCreate = await request(app)
      .post(`/api/materials/${materialId}/learning-sessions`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', intruder.cookie)
      .send({ topicId: topic1.id });
    expect(intruderCreate.status).toBe(404);

    // 1. Start topic-scoped learning session on v1
    const createRes = await request(app)
      .post(`/api/materials/${materialId}/learning-sessions`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie)
      .send({ topicId: topic1.id });
    expect(createRes.status).toBe(201);
    const sessionId = createRes.body.session.id as string;
    expect(createRes.body.session.status).toBe('in_progress');
    expect(createRes.body.session.generationVersion).toBe(1);
    expect(createRes.body.session.promptInstruction).toMatch(/own words/i);

    // 2. Submit explanation and receive evaluation
    const submitRes = await request(app)
      .post(`/api/learning-sessions/${sessionId}/submit`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie)
      .send({
        explanation:
          'Active recall means testing yourself from memory instead of rereading, and spacing study sessions over days strengthens long-term retention.',
      });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.evaluationStatus).toBe('completed');
    expect(submitRes.body.session.status).toBe('completed');
    expect(submitRes.body.session.evaluation.overallScore).toBeGreaterThan(0);
    expect(submitRes.body.session.evaluation.conceptAssessments.length).toBeGreaterThan(0);

    // Duplicate submission rejected with 409
    const dupRes = await request(app)
      .post(`/api/learning-sessions/${sessionId}/submit`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie)
      .send({
        explanation: 'Second submission attempt should be rejected with 409.',
      });
    expect(dupRes.status).toBe(409);

    // Intruder cannot read owner's session -> 404
    const intruderGet = await request(app)
      .get(`/api/learning-sessions/${sessionId}`)
      .set('Cookie', intruder.cookie);
    expect(intruderGet.status).toBe(404);

    // Owner retrieves session and lists material sessions
    const getRes = await request(app)
      .get(`/api/learning-sessions/${sessionId}`)
      .set('Cookie', owner.cookie);
    expect(getRes.status).toBe(200);
    expect(getRes.body.session.id).toBe(sessionId);

    const listRes = await request(app)
      .get(`/api/materials/${materialId}/learning-sessions`)
      .set('Cookie', owner.cookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.sessions).toHaveLength(1);

    // AiUsageRecord recorded for learning_evaluation
    const usageCount = await AiUsageRecord.countDocuments({
      materialId,
      stage: 'learning_evaluation',
      outcome: 'succeeded',
    });
    expect(usageCount).toBe(1);

    // Phase 7: Persistent concept progress, idempotency, unassessed vs missing, & ownership isolation
    const progressRes1 = await request(app)
      .get(`/api/materials/${materialId}/learning-progress`)
      .set('Cookie', owner.cookie);
    expect(progressRes1.status).toBe(200);
    expect(progressRes1.body.activeGenerationVersion).toBe(1);
    expect(progressRes1.body.summary.totalConcepts).toBeGreaterThan(
      progressRes1.body.summary.assessedCount,
    );
    expect(progressRes1.body.summary.notAssessedCount).toBe(
      progressRes1.body.summary.totalConcepts -
        progressRes1.body.summary.assessedCount,
    );
    expect(progressRes1.body.unassessedConcepts.length).toBe(
      progressRes1.body.summary.notAssessedCount,
    );

    // Duplicate progress application for the exact same completed session is strictly idempotent
    const completedSessionDoc = await LearningSession.findById(sessionId);
    await recordCompletedSessionProgress(completedSessionDoc!);
    const progressResDup = await request(app)
      .get(`/api/materials/${materialId}/learning-progress`)
      .set('Cookie', owner.cookie);
    expect(progressResDup.body.conceptProgress[0].attemptCount).toBe(1);

    // Intruder cannot read owner's learning progress -> 404
    const intruderProgress = await request(app)
      .get(`/api/materials/${materialId}/learning-progress`)
      .set('Cookie', intruder.cookie);
    expect(intruderProgress.status).toBe(404);

    // 3. Failed evaluation handling on a concept-scoped session
    shouldFailEvaluation = true;
    const failSessionCreate = await request(app)
      .post(`/api/materials/${materialId}/learning-sessions`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie)
      .send({ conceptId: conceptInTopic2.id });
    expect(failSessionCreate.status).toBe(201);
    const failSessionId = failSessionCreate.body.session.id as string;

    const failSubmit = await request(app)
      .post(`/api/learning-sessions/${failSessionId}/submit`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie)
      .send({
        explanation:
          'The Feynman technique involves explaining a concept simply to expose gaps in your understanding.',
      });
    expect(failSubmit.status).toBe(422);
    expect(failSubmit.body.code).toBe('INVALID_EVALUATION_OUTPUT');

    const failedSessionDoc = await request(app)
      .get(`/api/learning-sessions/${failSessionId}`)
      .set('Cookie', owner.cookie);
    expect(failedSessionDoc.body.session.status).toBe('failed');
    expect(failedSessionDoc.body.session.errorCode).toBe(
      'INVALID_EVALUATION_OUTPUT',
    );

    // 4. Historical generation consistency & preserved active session context:
    //    Create an unsubmitted v1 session, regenerate material to v2 (which purges v1
    //    Topic/Concept/Relationship/VisualInterpretation records), then submit to v1!
    shouldFailEvaluation = false;
    const oldV1SessionCreate = await request(app)
      .post(`/api/materials/${materialId}/learning-sessions`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie)
      .send({ conceptId: conceptInTopic2.id });
    expect(oldV1SessionCreate.status).toBe(201);
    const oldV1SessionId = oldV1SessionCreate.body.session.id as string;

    // Inspect persisted compact snapshot: strictly scoped to the selected concept,
    // containing no unrelated concepts, storage paths, or provider credentials.
    const savedV1Session = await LearningSession.findById(oldV1SessionId);
    expect(savedV1Session?.evaluationContextSnapshot).not.toBeNull();
    expect(savedV1Session!.evaluationContextSnapshot!.targetConcepts).toHaveLength(1);
    expect(
      String(savedV1Session!.evaluationContextSnapshot!.targetConcepts[0].conceptId),
    ).toBe(conceptInTopic2.id);
    const serializedSnapshot = JSON.stringify(
      savedV1Session!.evaluationContextSnapshot,
    );
    expect(serializedSnapshot).not.toContain(matDoc!.storageKey);
    expect(serializedSnapshot).not.toContain('fake-key-phase6a-int');
    expect(serializedSnapshot).not.toContain(topic1.title);

    // Regenerate material to v2 and confirm v1 structured records were purged
    await structuringService.structureMaterial(owner.userId, materialId, {
      regenerate: true,
      profile: 'balanced',
    });
    expect(
      await Concept.countDocuments({ materialId, generationVersion: 1 }),
    ).toBe(0);
    expect(
      await Topic.countDocuments({ materialId, generationVersion: 1 }),
    ).toBe(0);

    // Completed v1 session remains intact and still references generationVersion 1
    const historicalGet = await request(app)
      .get(`/api/learning-sessions/${sessionId}`)
      .set('Cookie', owner.cookie);
    expect(historicalGet.status).toBe(200);
    expect(historicalGet.body.session.generationVersion).toBe(1);
    expect(historicalGet.body.session.evaluation.overallScore).toBeGreaterThan(0);

    // Unsubmitted v1 session completes cleanly using generation 1's preserved context!
    const preservedSubmit = await request(app)
      .post(`/api/learning-sessions/${oldV1SessionId}/submit`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie)
      .send({
        explanation:
          'The Feynman method asks you to explain an idea in plain language without notes so gaps in understanding become obvious.',
      });
    expect(preservedSubmit.status).toBe(200);
    expect(preservedSubmit.body.evaluationStatus).toBe('completed');
    expect(preservedSubmit.body.session.status).toBe('completed');
    expect(preservedSubmit.body.session.generationVersion).toBe(1);
    expect(
      preservedSubmit.body.session.evaluation.conceptAssessments,
    ).toHaveLength(1);
    expect(
      preservedSubmit.body.session.evaluation.conceptAssessments[0].conceptId,
    ).toBe(conceptInTopic2.id);

    // Public session API response never exposes internal snapshot, storageKey, or credentials
    const serializedPublic = JSON.stringify(preservedSubmit.body);
    expect(serializedPublic).not.toContain('evaluationContextSnapshot');
    expect(serializedPublic).not.toContain(matDoc!.storageKey);
    expect(serializedPublic).not.toContain('fake-key-phase6a-int');

    // Generation isolation: v2 learning-progress must not merge v1 concept progress
    const v2Progress = await request(app)
      .get(`/api/materials/${materialId}/learning-progress`)
      .set('Cookie', owner.cookie);
    expect(v2Progress.status).toBe(200);
    expect(v2Progress.body.activeGenerationVersion).toBe(2);
    expect(v2Progress.body.summary.assessedCount).toBe(0);
    expect(v2Progress.body.summary.notAssessedCount).toBe(
      v2Progress.body.summary.totalConcepts,
    );
    expect(v2Progress.body.summary.hasHistoricalSessions).toBe(true);
  }, 30_000);
});
