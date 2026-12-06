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
import { resolveStructuringProfile } from '../src/config/structuringProfiles.js';
import { AiUsageRecord } from '../src/models/aiUsageRecord.model.js';
import { Concept } from '../src/models/concept.model.js';
import { ConceptRelationship } from '../src/models/conceptRelationship.model.js';
import { GenerationBudgetLedger } from '../src/models/generationBudgetLedger.model.js';
import { Material } from '../src/models/material.model.js';
import { MaterialPage } from '../src/models/materialPage.model.js';
import { MaterialStructuringJob } from '../src/models/materialStructuringJob.model.js';
import { MaterialVisualAsset } from '../src/models/materialVisualAsset.model.js';
import { MaterialVisualOccurrence } from '../src/models/materialVisualOccurrence.model.js';
import { StructuringStageCache } from '../src/models/structuringStageCache.model.js';
import { Subtopic } from '../src/models/subtopic.model.js';
import { Topic } from '../src/models/topic.model.js';
import { User } from '../src/models/user.model.js';
import { VisualInterpretation } from '../src/models/visualInterpretation.model.js';
import { DurableMaterialBudgetGuard } from '../src/services/ai/durableBudgetGuard.service.js';
import { GeminiClient } from '../src/services/ai/geminiClient.js';
import { ModelRouter } from '../src/services/ai/modelRouter.js';
import { materialStorage } from '../src/services/storage/localFileStorage.service.js';
import { visualAssetStorage } from '../src/services/storage/localVisualAssetStorage.service.js';
import {
  ContentStructuringService,
  StructuringConfirmationRequiredError,
  StructuringFailureOutcomeError,
  cleanupAbandonedGeneration,
} from '../src/services/structuring/contentStructuring.service.js';
import { GeminiStructuringProvider } from '../src/services/structuring/geminiStructuringProvider.js';
import { StageCacheService } from '../src/services/structuring/stageCache.service.js';
import { StructuringWorkerService } from '../src/services/structuring/structuringWorker.service.js';
import { UnconfiguredStructuringProvider } from '../src/services/structuring/unconfiguredStructuringProvider.js';
import { logger } from '../src/utils/logger.js';
import { DeterministicStructuringProvider } from './helpers/deterministicStructuringProvider.js';
import { buildSimplePdf } from './helpers/pdfFixture.js';

dotenv.config({ path: resolve(process.cwd(), '.env') });

const REQUIRED_TEST_DB = 'gaptera_test';
const TEST_EMAIL_PREFIX = 'phase5b-';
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
      name: 'Structuring Test User',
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

async function uploadAndExtractSampleMaterial(
  app: ReturnType<typeof createApp>,
  cookie: string,
  createdStorageKeys: string[],
): Promise<{ materialId: string; storageKey: string }> {
  const pdf = buildSimplePdf([
    'Page 1: Active recall strengthens memory retrieval pathways.',
    'Page 2: Spacing effect distributes practice across study intervals.',
    'Page 3: Feynman method uncovers knowledge gaps via plain explanations.',
  ]);

  const uploadRes = await request(app)
    .post('/api/materials')
    .set('Origin', VALID_ORIGIN)
    .set('Cookie', cookie)
    .attach('file', pdf, {
      filename: 'learning-science.pdf',
      contentType: 'application/pdf',
    });

  expect(uploadRes.status).toBe(201);
  const materialId = uploadRes.body.material.id as string;
  const doc = await Material.findById(materialId);
  expect(doc).not.toBeNull();
  createdStorageKeys.push(doc!.storageKey);

  const processRes = await request(app)
    .post(`/api/materials/${materialId}/process`)
    .set('Origin', VALID_ORIGIN)
    .set('Cookie', cookie);
  expect(processRes.status).toBe(200);
  expect(processRes.body.material.status).toBe('ready');

  return { materialId, storageKey: doc!.storageKey };
}

describe('Materials content structuring real-MongoDB integration', () => {
  const app = createApp();
  const createdStorageKeys: string[] = [];

  beforeAll(async () => {
    const testUri = process.env.MONGODB_TEST_URI;
    const uri = testUri || process.env.MONGODB_URI;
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
        `Refusing to run structuring integration tests against database "${mongoose.connection.name}".`,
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
      AiUsageRecord.syncIndexes(),
      GenerationBudgetLedger.syncIndexes(),
      MaterialStructuringJob.syncIndexes(),
      StructuringStageCache.syncIndexes(),
      VisualInterpretation.syncIndexes(),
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
        const visuals = await MaterialVisualAsset.find({
          userId: { $in: userIds },
        }).select('storageKey');
        await visualAssetStorage
          .deleteMany(visuals.map((v) => v.storageKey))
          .catch(() => {});
        await Promise.all([
          AiUsageRecord.deleteMany({ userId: { $in: userIds } }),
          GenerationBudgetLedger.deleteMany({ userId: { $in: userIds } }),
          MaterialStructuringJob.deleteMany({ userId: { $in: userIds } }),
          StructuringStageCache.deleteMany({ userId: { $in: userIds } }),
          VisualInterpretation.deleteMany({ userId: { $in: userIds } }),
          MaterialVisualOccurrence.deleteMany({ userId: { $in: userIds } }),
          MaterialVisualAsset.deleteMany({ userId: { $in: userIds } }),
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

  it('returns 503 PROVIDER_NOT_CONFIGURED on POST /structure without configured provider and leaves material idle', async () => {
    const unconfiguredApp = createApp({
      structuringService: new ContentStructuringService(
        new UnconfiguredStructuringProvider(),
      ),
    });
    const owner = await registerUser(unconfiguredApp, 'unconfigured');
    const { materialId } = await uploadAndExtractSampleMaterial(
      unconfiguredApp,
      owner.cookie,
      createdStorageKeys,
    );

    const res = await request(unconfiguredApp)
      .post(`/api/materials/${materialId}/structure`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie);

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: 'Content structuring provider is not configured',
      code: 'PROVIDER_NOT_CONFIGURED',
    });

    const statusRes = await request(unconfiguredApp)
      .get(`/api/materials/${materialId}/structure/status`)
      .set('Cookie', owner.cookie);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body).toMatchObject({
      materialId,
      structuringStatus: 'idle',
      activeStructuringVersion: 0,
      hasUserEdits: false,
    });
  });

  it('persists structured hierarchy, supports HTTP retrieval/editing/isolation, preserves old version on failed regen, and cascades DELETE', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    const owner = await registerUser(app, 'lifecycle-owner');
    const other = await registerUser(app, 'lifecycle-other');

    const { materialId, storageKey } = await uploadAndExtractSampleMaterial(
      app,
      owner.cookie,
      createdStorageKeys,
    );

    const provider = new DeterministicStructuringProvider();
    const service = new ContentStructuringService(provider);

    // 1. Initial generation (v1)
    const gen1 = await service.structureMaterial(owner.userId, materialId);
    expect(gen1.skipped).toBe(false);
    expect(gen1.summary).toEqual({
      version: 1,
      topicCount: 2,
      subtopicCount: 2,
      conceptCount: 3,
      relationshipCount: 2,
    });

    // Idempotent second call without regenerate
    const idempotent = await service.structureMaterial(owner.userId, materialId);
    expect(idempotent.skipped).toBe(true);
    expect(provider.calls).toHaveLength(1);

    // 2. HTTP GET structure & status & sub-routes
    const statusRes = await request(app)
      .get(`/api/materials/${materialId}/structure/status`)
      .set('Cookie', owner.cookie);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body).toMatchObject({
      materialId,
      structuringStatus: 'ready',
      activeStructuringVersion: 1,
      hasUserEdits: false,
      topicCount: 2,
      subtopicCount: 2,
      conceptCount: 3,
      relationshipCount: 2,
    });

    const fullRes = await request(app)
      .get(`/api/materials/${materialId}/structure`)
      .set('Cookie', owner.cookie);
    expect(fullRes.status).toBe(200);
    expect(fullRes.body.version).toBe(1);
    expect(fullRes.body.topics).toHaveLength(2);
    expect(fullRes.body.topics[0].directConcepts).toHaveLength(1);
    expect(fullRes.body.topics[0].subtopics[0].concepts).toHaveLength(1);
    expect(fullRes.body.relationships).toHaveLength(2);
    // Ensure internal/private keys never leak in public payloads
    expect(fullRes.body.topics[0].userId).toBeUndefined();
    expect(fullRes.body.topics[0].__v).toBeUndefined();

    const noRelRes = await request(app)
      .get(`/api/materials/${materialId}/structure?includeRelationships=false`)
      .set('Cookie', owner.cookie);
    expect(noRelRes.status).toBe(200);
    expect(noRelRes.body.relationships).toEqual([]);

    const firstTopicId = fullRes.body.topics[0].id as string;
    const firstConceptId = fullRes.body.topics[0].subtopics[0].concepts[0]
      .id as string;

    const topicRes = await request(app)
      .get(`/api/materials/${materialId}/topics/${firstTopicId}`)
      .set('Cookie', owner.cookie);
    expect(topicRes.status).toBe(200);
    expect(topicRes.body.topic.id).toBe(firstTopicId);
    expect(topicRes.body.concepts).toHaveLength(2);

    const conceptRes = await request(app)
      .get(`/api/materials/${materialId}/concepts/${firstConceptId}`)
      .set('Cookie', owner.cookie);
    expect(conceptRes.status).toBe(200);
    expect(conceptRes.body.concept.id).toBe(firstConceptId);
    expect(
      conceptRes.body.relationships.outgoing.length +
        conceptRes.body.relationships.incoming.length,
    ).toBeGreaterThanOrEqual(2);

    // 3. Cross-owner isolation (HTTP 404 across all structuring endpoints)
    const otherStatus = await request(app)
      .get(`/api/materials/${materialId}/structure/status`)
      .set('Cookie', other.cookie);
    const otherStruct = await request(app)
      .get(`/api/materials/${materialId}/structure`)
      .set('Cookie', other.cookie);
    const otherTopic = await request(app)
      .get(`/api/materials/${materialId}/topics/${firstTopicId}`)
      .set('Cookie', other.cookie);
    const otherPatch = await request(app)
      .patch(`/api/materials/${materialId}/concepts/${firstConceptId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', other.cookie)
      .send({ title: 'Hijacked' });
    expect(otherStatus.status).toBe(404);
    expect(otherStruct.status).toBe(404);
    expect(otherTopic.status).toBe(404);
    expect(otherPatch.status).toBe(404);

    // 4. Owner PATCH topic & concept + hasUserEdits + confirmation guard
    const patchTopicRes = await request(app)
      .patch(`/api/materials/${materialId}/topics/${firstTopicId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie)
      .send({ title: 'Edited Memory Foundations' });
    expect(patchTopicRes.status).toBe(200);
    expect(patchTopicRes.body.topic.title).toBe('Edited Memory Foundations');
    expect(patchTopicRes.body.topic.isUserEdited).toBe(true);

    const patchConceptRes = await request(app)
      .patch(`/api/materials/${materialId}/concepts/${firstConceptId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie)
      .send({
        keyPoints: ['Updated retrieval cue'],
        attributionStatus: 'uncertain',
      });
    expect(patchConceptRes.status).toBe(200);
    expect(patchConceptRes.body.concept.isUserEdited).toBe(true);
    expect(patchConceptRes.body.concept.attributionStatus).toBe('uncertain');

    const statusEdited = await request(app)
      .get(`/api/materials/${materialId}/structure/status`)
      .set('Cookie', owner.cookie);
    expect(statusEdited.body.hasUserEdits).toBe(true);

    // Regenerate without confirmation is rejected
    await expect(
      service.structureMaterial(owner.userId, materialId, { regenerate: true }),
    ).rejects.toBeInstanceOf(StructuringConfirmationRequiredError);

    // 5. Failed regeneration with confirmOverwriteUserEdits preserves v1 and cleans partial v2
    provider.setBehavior({
      kind: 'override',
      draft: {
        topics: [
          {
            slug: 'bad-topic',
            title: 'Invalid Draft',
            sourcePages: [{ pageNumber: 999 }], // invalid page -> validation fails
          },
        ],
        concepts: [
          {
            topicSlug: 'bad-topic',
            slug: 'bad-concept',
            title: 'Bad Concept',
            explanation: 'Never stored',
          },
        ],
      },
    });

    await expect(
      service.structureMaterial(owner.userId, materialId, {
        regenerate: true,
        confirmOverwriteUserEdits: true,
      }),
    ).rejects.toBeInstanceOf(StructuringFailureOutcomeError);

    // Verify activeStructuringVersion is still 1 and edited topic is intact!
    const afterFailStructure = await request(app)
      .get(`/api/materials/${materialId}/structure`)
      .set('Cookie', owner.cookie);
    expect(afterFailStructure.status).toBe(200);
    expect(afterFailStructure.body.version).toBe(1);
    expect(afterFailStructure.body.structuringStatus).toBe('failed');
    expect(afterFailStructure.body.topics[0].title).toBe(
      'Edited Memory Foundations',
    );
    expect(await Topic.countDocuments({ materialId, generationVersion: 2 })).toBe(
      0,
    );

    // 6. Successful regeneration after failed v2 allocates monotonic v3 and removes superseded v1 docs
    provider.setBehavior({ kind: 'valid' });
    const gen3 = await service.structureMaterial(owner.userId, materialId, {
      regenerate: true,
      confirmOverwriteUserEdits: true,
    });
    expect(gen3.summary.version).toBe(3);
    expect(await Topic.countDocuments({ materialId, generationVersion: 1 })).toBe(
      0,
    );
    expect(await Topic.countDocuments({ materialId, generationVersion: 3 })).toBe(
      2,
    );

    // 7. DELETE cascades across all 5 child collections + Material + stored PDF
    const delRes = await request(app)
      .delete(`/api/materials/${materialId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie);
    expect(delRes.status).toBe(200);
    expect(await Material.findById(materialId)).toBeNull();
    expect(await MaterialPage.countDocuments({ materialId })).toBe(0);
    expect(await Topic.countDocuments({ materialId })).toBe(0);
    expect(await Subtopic.countDocuments({ materialId })).toBe(0);
    expect(await Concept.countDocuments({ materialId })).toBe(0);
    expect(await ConceptRelationship.countDocuments({ materialId })).toBe(0);
    expect(await materialStorage.exists(storageKey)).toBe(false);
  });

  it('enforces MongoDB unique indexes and guards against stale lease takeover + late worker overwrite', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    const owner = await registerUser(app, 'concurrency');
    const { materialId } = await uploadAndExtractSampleMaterial(
      app,
      owner.cookie,
      createdStorageKeys,
    );

    let workerAFired: (() => void) | undefined;
    let releaseWorkerA: (() => void) | undefined;
    const workerAAtBarrier = new Promise<void>((resolveBarrier) => {
      workerAFired = resolveBarrier;
    });
    const workerACanFinish = new Promise<void>((resolveRelease) => {
      releaseWorkerA = resolveRelease;
    });

    const slowProvider = new DeterministicStructuringProvider(
      { kind: 'valid' },
      async () => {
        workerAFired?.();
        await workerACanFinish;
      },
    );
    const workerAService = new ContentStructuringService(slowProvider, () => ({
      maxPages: 200,
      maxChars: 500_000,
      timeoutMs: 30_000,
      leaseMs: 5, // short lease so we can expire/takeover deterministically
    }));

    const workerBProvider = new DeterministicStructuringProvider();
    const workerBService = new ContentStructuringService(workerBProvider);

    // Start Worker A and wait until it is inside provider execution
    const workerAPromise = workerAService.structureMaterial(
      owner.userId,
      materialId,
    );
    await workerAAtBarrier;

    // Backdate Worker A's lease so Worker B can legally reclaim the stale lock
    await Material.updateOne(
      { _id: materialId },
      { $set: { structuringLeaseExpiresAt: new Date(Date.now() - 10_000) } },
    );

    const workerBResult = await workerBService.structureMaterial(
      owner.userId,
      materialId,
    );
    expect(workerBResult.summary.version).toBe(2);
    expect(workerBResult.material.structuringStatus).toBe('ready');

    // Release slow Worker A — must abort cleanly with 409 without overwriting Worker B's v2!
    releaseWorkerA?.();
    await expect(workerAPromise).rejects.toMatchObject({ statusCode: 409 });

    const finalMaterial = await Material.findById(materialId);
    expect(finalMaterial?.structuringStatus).toBe('ready');
    expect(finalMaterial?.activeStructuringVersion).toBe(2);
    expect(await Topic.countDocuments({ materialId, generationVersion: 2 })).toBe(
      2,
    );

    // Real MongoDB unique constraint rejects duplicate topic slug within same (materialId, generationVersion)
    await expect(
      Topic.create({
        materialId: new mongoose.Types.ObjectId(materialId),
        userId: owner.userId,
        generationVersion: 2,
        slug: 'foundations-of-memory',
        title: 'Duplicate Slug Violating Unique Index',
        order: 99,
      }),
    ).rejects.toThrow(/duplicate key|E11000/i);
  });

  it('supports createApp() provider DI over HTTP with 202 Accepted async worker, stage cache hits/invalidation, AiUsageRecord persistence, and cascade cleanup', async () => {
    const generateSpy = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        topics: [
          {
            slug: 'spaced-practice',
            title: 'Spaced Practice',
            summary: 'Distributing retrieval practice improves memory durability.',
            sourcePages: [{ pageNumber: 2, confidence: 'high' }],
          },
        ],
        subtopics: [],
        concepts: [
          {
            topicSlug: 'spaced-practice',
            subtopicSlug: null,
            slug: 'retrieval-spacing',
            title: 'Retrieval Spacing',
            explanation: 'Reviewing concepts after partial forgetting strengthens retention.',
            keyPoints: ['Boosts consolidation'],
            keyTerms: [{ term: 'Spacing Effect', definition: 'Distributed study improves recall.' }],
            sourcePages: [{ pageNumber: 2, confidence: 'high' }],
          },
        ],
        relationships: [],
        visualReferences: [
          {
            pageNumber: 2,
            label: 'Figure 1: Forgetting Curve',
            kind: 'chart',
            description: 'Candidate reference from text mentioning forgetting intervals.',
            conceptSlugs: ['retrieval-spacing'],
          },
        ],
      }),
      usageMetadata: {
        promptTokenCount: 950,
        candidatesTokenCount: 220,
        thoughtsTokenCount: 30,
        cachedContentTokenCount: 0,
        totalTokenCount: 1200,
      },
    });

    const mockGeminiClient = new GeminiClient({
      apiKey: 'fake-integration-key-never-called-live',
      sdkAdapterFactory: () => ({
        countTokens: vi.fn().mockResolvedValue({ totalTokens: 700 }),
        generateContent: generateSpy,
      }),
    });

    const geminiProvider = new GeminiStructuringProvider(
      mockGeminiClient,
      new ModelRouter({
        fastModelId: 'gemini-3.1-flash-lite',
        standardModelId: 'gemini-3.8-flash',
      }),
    );
    const diService = new ContentStructuringService(geminiProvider);
    const worker = new StructuringWorkerService(diService, {
      concurrency: 2,
      pollIntervalMs: 50,
      leaseMs: 30_000,
    });
    const diApp = createApp({
      structuringService: diService,
    });

    const pollUntilSettled = async (cookie: string, matId: string) => {
      for (let i = 0; i < 60; i++) {
        const res = await request(diApp)
          .get(`/api/materials/${matId}/structure/status`)
          .set('Cookie', cookie);
        expect(res.status).toBe(200);
        if (
          (res.body.structuringStatus === 'ready' &&
            res.body.latestJob?.status === 'completed') ||
          (res.body.structuringStatus === 'failed' &&
            res.body.latestJob?.status === 'failed')
        ) {
          return res.body;
        }
        await new Promise((r) => setTimeout(r, 75));
      }
      throw new Error('Timed out waiting for async structuring job to settle');
    };

    try {
      const owner = await registerUser(diApp, 'gemini-di');
      const other = await registerUser(diApp, 'gemini-di-other');
      const { materialId } = await uploadAndExtractSampleMaterial(
        diApp,
        owner.cookie,
        createdStorageKeys,
      );

      // Reject reserved visual_rich profile (403) and invalid profile (400) over HTTP
      const reservedRes = await request(diApp)
        .post(`/api/materials/${materialId}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', owner.cookie)
        .send({ profile: 'visual_rich' });
      expect(reservedRes.status).toBe(403);
      expect(reservedRes.body.code).toBe('PROFILE_NOT_AVAILABLE');

      const badProfileRes = await request(diApp)
        .post(`/api/materials/${materialId}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', owner.cookie)
        .send({ profile: 'invalid_tier' });
      expect(badProfileRes.status).toBe(400);

      // Enqueue v1 -> HTTP 202 Accepted immediately; duplicate concurrent request -> 409 Conflict
      const acceptedRes = await request(diApp)
        .post(`/api/materials/${materialId}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', owner.cookie)
        .send({ profile: 'economy' });
      expect(acceptedRes.status).toBe(202);
      expect(acceptedRes.body.accepted).toBe(true);
      expect(acceptedRes.body.generationVersion).toBe(1);
      expect(acceptedRes.body.job.status).toBe('queued');

      const duplicateRes = await request(diApp)
        .post(`/api/materials/${materialId}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', owner.cookie)
        .send({ profile: 'economy' });
      expect(duplicateRes.status).toBe(409);

      // Start worker -> processes queued v1 job asynchronously
      worker.start();
      const v1Status = await pollUntilSettled(owner.cookie, materialId);
      expect(v1Status.structuringStatus).toBe('ready');
      expect(v1Status.activeStructuringVersion).toBe(1);
      expect(v1Status.topicCount).toBe(1);
      expect(v1Status.conceptCount).toBe(1);
      expect(v1Status.latestJob.cacheMisses).toBe(1);
      expect(v1Status.latestJob.cacheHits).toBe(0);
      expect(v1Status.latestJob.visualReferenceCount).toBe(1);
      expect(generateSpy).toHaveBeenCalledTimes(1);

      // Regenerate (v2) with IDENTICAL profile -> stage cache HIT, 0 additional Gemini calls, 0 billed tokens!
      const cachedRegenRes = await request(diApp)
        .post(`/api/materials/${materialId}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', owner.cookie)
        .send({ regenerate: true, profile: 'economy' });
      expect(cachedRegenRes.status).toBe(202);
      expect(cachedRegenRes.body.generationVersion).toBe(2);

      const v2Status = await pollUntilSettled(owner.cookie, materialId);
      expect(v2Status.structuringStatus).toBe('ready');
      expect(v2Status.activeStructuringVersion).toBe(2);
      expect(v2Status.latestJob.cacheHits).toBe(1);
      expect(v2Status.latestJob.cacheMisses).toBe(0);
      expect(generateSpy).toHaveBeenCalledTimes(1); // Still 1: served from stage cache!

      // User-initiated balanced profile is blocked with 403 PROFILE_NOT_AVAILABLE in V1
      const balancedBlockedRes = await request(diApp)
        .post(`/api/materials/${materialId}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', owner.cookie)
        .send({ regenerate: true, profile: 'balanced' });
      expect(balancedBlockedRes.status).toBe(403);
      expect(balancedBlockedRes.body.code).toBe('PROFILE_NOT_AVAILABLE');

      // Invalidate stage cache -> Regenerate (v3) with economy calls Gemini once more
      await StructuringStageCache.deleteMany({ userId: owner.userId });
      const uncachedRegenRes = await request(diApp)
        .post(`/api/materials/${materialId}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', owner.cookie)
        .send({ regenerate: true, profile: 'economy' });
      expect(uncachedRegenRes.status).toBe(202);

      const v3Status = await pollUntilSettled(owner.cookie, materialId);
      expect(v3Status.structuringStatus).toBe('ready');
      expect(v3Status.activeStructuringVersion).toBe(3);
      expect(generateSpy).toHaveBeenCalledTimes(2);

      const usageDocs = await AiUsageRecord.find({ materialId }).sort({
        generationVersion: 1,
      });
      expect(usageDocs).toHaveLength(3);
      expect(usageDocs[0].outcome).toBe('succeeded');
      expect(usageDocs[0].cacheStatus).toBe('miss');
      expect(usageDocs[0].inputTokens).toBe(950);
      expect(usageDocs[1].outcome).toBe('cache_hit');
      expect(usageDocs[1].cacheStatus).toBe('hit');
      expect(usageDocs[1].inputTokens).toBe(0);
      expect(usageDocs[1].estimatedCostUsd).toBe(0);
      expect(usageDocs[2].outcome).toBe('succeeded');
      expect(usageDocs[2].profile).toBe('economy');

      // Ownership boundary & cross-user cache isolation
      const otherStructRes = await request(diApp)
        .post(`/api/materials/${materialId}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', other.cookie)
        .send({ regenerate: true });
      const otherDelRes = await request(diApp)
        .delete(`/api/materials/${materialId}`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', other.cookie);
      expect(otherStructRes.status).toBe(404);
      expect(otherDelRes.status).toBe(404);

      // Owner DELETE cascades AiUsageRecord and MaterialStructuringJob documents
      const delRes = await request(diApp)
        .delete(`/api/materials/${materialId}`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', owner.cookie);
      expect(delRes.status).toBe(200);
      expect(await AiUsageRecord.countDocuments({ materialId })).toBe(0);
      expect(await MaterialStructuringJob.countDocuments({ materialId })).toBe(0);
    } finally {
      await worker.stop(5_000);
    }
  }, 45_000);

  it('recovers interrupted expired-lease structuring jobs cleanly on worker restart', async () => {
    const owner = await registerUser(app, 'restart-recovery');
    const { materialId } = await uploadAndExtractSampleMaterial(
      app,
      owner.cookie,
      createdStorageKeys,
    );

    const provider = new DeterministicStructuringProvider();
    const service = new ContentStructuringService(provider);
    const enqueued = await service.enqueueStructuring(owner.userId, materialId, {
      profile: 'economy',
    });
    expect(enqueued.accepted).toBe(true);
    if (!enqueued.accepted) {
      throw new Error('Expected accepted job');
    }

    // Simulate a server crash mid-execution: job is running with an expired lease and attemptCount=1
    const expired = new Date(Date.now() - 60_000);
    await MaterialStructuringJob.updateOne(
      { jobId: enqueued.jobId },
      {
        $set: {
          status: 'running',
          stage: 'text_analysis',
          attemptCount: 1,
          maxAttempts: 2,
          leaseExpiresAt: expired,
        },
      },
    );
    await Material.updateOne(
      { _id: materialId },
      { $set: { structuringLeaseExpiresAt: expired } },
    );

    const recoveredWorker = new StructuringWorkerService(service, {
      concurrency: 1,
      pollIntervalMs: 50,
      leaseMs: 30_000,
    });
    try {
      recoveredWorker.start();
      for (let i = 0; i < 40; i++) {
        const [mat, job] = await Promise.all([
          Material.findById(materialId),
          MaterialStructuringJob.findOne({ jobId: enqueued.jobId }),
        ]);
        if (mat?.structuringStatus === 'ready' && job?.status === 'completed') {
          break;
        }
        await new Promise((r) => setTimeout(r, 75));
      }

      const finalMat = await Material.findById(materialId);
      const finalJob = await MaterialStructuringJob.findOne({
        jobId: enqueued.jobId,
      });
      expect(finalMat?.structuringStatus).toBe('ready');
      expect(finalMat?.activeStructuringVersion).toBe(1);
      expect(finalJob?.status).toBe('completed');
      expect(finalJob?.attemptCount).toBe(2);
    } finally {
      await recoveredWorker.stop(5_000);
    }
  }, 30_000);

  it('prevents duplicate claims across two workers and fences stale claimTokenA after claimTokenB reclaims the same job', async () => {
    const owner = await registerUser(app, 'fencing-owner');
    const { materialId } = await uploadAndExtractSampleMaterial(
      app,
      owner.cookie,
      createdStorageKeys,
    );

    // 1) Two independent workers race to claim the exact same queued job -> only one wins
    let releaseAttempt1!: () => void;
    let attempt1Started!: () => void;
    let attempt1ProgressError: unknown = null;
    let attempt1Rejected!: () => void;
    const attempt1StartedPromise = new Promise<void>((r) => {
      attempt1Started = r;
    });
    const attempt1Gate = new Promise<void>((r) => {
      releaseAttempt1 = r;
    });
    const attempt1RejectedPromise = new Promise<void>((r) => {
      attempt1Rejected = r;
    });

    const deterministic = new DeterministicStructuringProvider();
    let callNum = 0;
    const fencingProvider = {
      isConfigured: true,
      async structurePages(input: Parameters<DeterministicStructuringProvider['structurePages']>[0]) {
        callNum += 1;
        if (callNum === 1) {
          attempt1Started();
          await attempt1Gate;
          // Stale attempt 1 now tries to emit progress (must be rejected with 409 by claimToken fencing)
          try {
            await input.onProgress?.({ stage: 'text_analysis', completedChunks: 1 });
          } catch (err) {
            attempt1ProgressError = err;
            attempt1Rejected();
            throw err;
          }
          return deterministic.structurePages(input);
        }
        return deterministic.structurePages(input);
      },
    };

    const serviceA = new ContentStructuringService(fencingProvider);
    const serviceB = new ContentStructuringService(fencingProvider);
    const workerA = new StructuringWorkerService(serviceA, {
      concurrency: 1,
      pollIntervalMs: 60_000,
      leaseMs: 30_000,
    });
    const workerB = new StructuringWorkerService(serviceB, {
      concurrency: 1,
      pollIntervalMs: 60_000,
      leaseMs: 30_000,
    });

    const enqueued = await serviceA.enqueueStructuring(owner.userId, materialId, {
      profile: 'economy',
    });
    expect(enqueued.accepted).toBe(true);
    if (!enqueued.accepted) throw new Error('Expected accepted job');

    try {
      const [claimedA, claimedB] = await Promise.all([
        workerA.pollOnce(),
        workerB.pollOnce(),
      ]);
      expect(claimedA + claimedB).toBe(1);

      const firstWorker = claimedA === 1 ? workerA : workerB;
      const reclaimerWorker = claimedA === 1 ? workerB : workerA;

      await attempt1StartedPromise;
      const attempt1Job = await MaterialStructuringJob.findOne({
        jobId: enqueued.jobId,
      });
      expect(attempt1Job?.claimToken).toBeTruthy();
      const claimTokenA = attempt1Job!.claimToken!;

      // Expire lease so the other worker reclaims the SAME jobId with a new claimTokenB
      const expired = new Date(Date.now() - 60_000);
      await MaterialStructuringJob.updateOne(
        { jobId: enqueued.jobId },
        { $set: { leaseExpiresAt: expired } },
      );
      await Material.updateOne(
        { _id: materialId },
        { $set: { structuringLeaseExpiresAt: expired } },
      );

      const reclaimedCount = await reclaimerWorker.pollOnce();
      expect(reclaimedCount).toBe(1);

      // Wait for reclaimerWorker (claimTokenB) to complete and activate v1
      for (let i = 0; i < 40; i++) {
        const job = await MaterialStructuringJob.findOne({
          jobId: enqueued.jobId,
        });
        if (job?.status === 'completed') break;
        await new Promise((r) => setTimeout(r, 75));
      }

      const afterB = await MaterialStructuringJob.findOne({
        jobId: enqueued.jobId,
      });
      expect(afterB?.status).toBe('completed');
      expect(afterB?.attemptCount).toBe(2);
      expect(afterB?.claimToken).toBeNull();
      expect(claimTokenA).toBeTruthy();

      // Now release stale firstWorker (claimTokenA): stale progress MUST be rejected with 409
      // and stale failClaimedJob MUST NOT clobber status or delete v1 docs!
      releaseAttempt1();
      await attempt1RejectedPromise;
      expect(attempt1ProgressError).toMatchObject({ statusCode: 409 });
      await new Promise((r) => setTimeout(r, 150));
      await firstWorker.stop(5_000);

      const finalMat = await Material.findById(materialId);
      const finalJob = await MaterialStructuringJob.findOne({
        jobId: enqueued.jobId,
      });
      expect(finalMat?.structuringStatus).toBe('ready');
      expect(finalMat?.activeStructuringVersion).toBe(1);
      expect(finalJob?.status).toBe('completed');
      expect(await Topic.countDocuments({ materialId, generationVersion: 1 })).toBe(2);
      expect(await Concept.countDocuments({ materialId, generationVersion: 1 })).toBe(3);
    } finally {
      await workerA.stop(2_000);
      await workerB.stop(2_000);
    }
  }, 30_000);

  it('cleans up abandoned partial generation documents on exhausted jobs without touching active generation and supports safe retry', async () => {
    const owner = await registerUser(app, 'abandoned-cleanup');
    const { materialId } = await uploadAndExtractSampleMaterial(
      app,
      owner.cookie,
      createdStorageKeys,
    );

    const provider = new DeterministicStructuringProvider();
    const service = new ContentStructuringService(provider);

    // Create active v1 generation first
    const v1 = await service.structureMaterial(owner.userId, materialId, {
      profile: 'economy',
    });
    expect(v1.summary.version).toBe(1);

    // Enqueue v2 regeneration and simulate an exhausted crashed attempt with partial v2 Topic docs
    const v2Enqueued = await service.enqueueStructuring(owner.userId, materialId, {
      regenerate: true,
      profile: 'economy',
    });
    expect(v2Enqueued.accepted).toBe(true);
    if (!v2Enqueued.accepted) throw new Error('Expected accepted v2 job');

    await Topic.create({
      materialId: new mongoose.Types.ObjectId(materialId),
      userId: owner.userId,
      generationVersion: 2,
      slug: 'orphaned-partial-v2-topic',
      title: 'Orphaned Partial Topic',
      order: 0,
    });
    const expired = new Date(Date.now() - 60_000);
    await MaterialStructuringJob.updateOne(
      { jobId: v2Enqueued.jobId },
      {
        $set: {
          status: 'running',
          claimToken: 'exhausted-claim-token',
          attemptCount: 2,
          maxAttempts: 2,
          leaseExpiresAt: expired,
        },
      },
    );
    await Material.updateOne(
      { _id: materialId },
      {
        $set: {
          structuringClaimToken: 'exhausted-claim-token',
          structuringLeaseExpiresAt: expired,
        },
      },
    );

    const worker = new StructuringWorkerService(service, { concurrency: 1 });
    const failedCount = await worker.failExhaustedExpiredJobs();
    expect(failedCount).toBe(1);

    // Abandoned v2 partial docs removed, Material lock released, active v1 completely untouched!
    expect(await Topic.countDocuments({ materialId, generationVersion: 2 })).toBe(0);
    expect(await Topic.countDocuments({ materialId, generationVersion: 1 })).toBe(2);
    const matAfter = await Material.findById(materialId);
    expect(matAfter?.activeStructuringVersion).toBe(1);
    expect(matAfter?.structuringJobId).toBeNull();
    expect(matAfter?.structuringClaimToken).toBeNull();

    // Cleanup is idempotent and refuses to delete active v1
    expect(
      await cleanupAbandonedGeneration(
        new mongoose.Types.ObjectId(materialId),
        owner.userId,
        2,
      ),
    ).toBe(true);
    expect(
      await cleanupAbandonedGeneration(
        new mongoose.Types.ObjectId(materialId),
        owner.userId,
        1,
      ),
    ).toBe(false);
    expect(await Topic.countDocuments({ materialId, generationVersion: 1 })).toBe(2);
  }, 30_000);

  it('converges cross-instance StageCacheService E11000 races on the winning valid payload in real MongoDB', async () => {
    const owner = await registerUser(app, 'cache-race');
    const cacheA = new StageCacheService({ ttlDays: 7, maxEntries: 100 });
    const cacheB = new StageCacheService({ ttlDays: 7, maxEntries: 100 });

    const params = {
      userId: owner.userId,
      inputContentHash: 'd'.repeat(64),
      stage: 'text_chunk_analysis',
      promptVersion: 'text-chunk-v1',
      schemaVersion: 'text-chunk-schema-v1',
      modelId: 'gemini-3.1-flash-lite',
      profile: 'balanced' as const,
      configAffectingOutput: { thinkingLevel: 'low', conciseMode: false },
    };
    const validator = (raw: unknown) => {
      if (!raw || typeof raw !== 'object' || typeof (raw as { winner?: unknown }).winner !== 'string') {
        throw new Error('invalid cache payload');
      }
      return raw as { winner: string };
    };

    const resA = await cacheA.set(params, { winner: 'instance-A' }, validator);
    expect(resA.wonWrite).toBe(true);
    expect(resA.value).toEqual({ winner: 'instance-A' });

    // Second independent instance collides on real MongoDB unique index -> returns instance-A's payload!
    const resB = await cacheB.set(params, { winner: 'instance-B' }, validator);
    expect(resB.wonWrite).toBe(false);
    expect(resB.value).toEqual({ winner: 'instance-A' });

    const stored = await StructuringStageCache.find({ userId: owner.userId });
    expect(stored).toHaveLength(1);
    expect((stored[0].payload as { winner: string }).winner).toBe('instance-A');
  }, 30_000);

  it('cancels in-flight jobs via AbortSignal on graceful shutdown and leaves interrupted jobs reclaimable', async () => {
    const owner = await registerUser(app, 'shutdown-cancel');
    const { materialId } = await uploadAndExtractSampleMaterial(
      app,
      owner.cookie,
      createdStorageKeys,
    );

    let started!: () => void;
    const startedPromise = new Promise<void>((r) => {
      started = r;
    });
    let sawAbort = false;

    const abortableProvider = {
      isConfigured: true,
      structurePages(input: Parameters<DeterministicStructuringProvider['structurePages']>[0]) {
        started();
        return new Promise<never>((_resolve, reject) => {
          input.signal?.addEventListener(
            'abort',
            () => {
              sawAbort = true;
              reject(new Error('Aborted for shutdown'));
            },
            { once: true },
          );
        });
      },
    };

    const service1 = new ContentStructuringService(abortableProvider);
    const worker1 = new StructuringWorkerService(service1, {
      concurrency: 1,
      pollIntervalMs: 60_000,
      leaseMs: 30_000,
    });

    const enqueued = await service1.enqueueStructuring(owner.userId, materialId, {
      profile: 'economy',
    });
    expect(enqueued.accepted).toBe(true);
    if (!enqueued.accepted) throw new Error('Expected accepted job');

    await worker1.pollOnce();
    await startedPromise;

    const stopResult = await worker1.stop(5_000);
    expect(sawAbort).toBe(true);
    expect(stopResult).toEqual({ drained: true, remainingActiveJobs: 0 });

    // Job must NOT be marked completed or failed; Material active version stays 0
    const interruptedJob = await MaterialStructuringJob.findOne({
      jobId: enqueued.jobId,
    });
    const interruptedMat = await Material.findById(materialId);
    expect(interruptedJob?.status).toBe('running');
    expect(interruptedMat?.activeStructuringVersion).toBe(0);

    // Expire lease -> a fresh worker reclaims and completes cleanly
    await MaterialStructuringJob.updateOne(
      { jobId: enqueued.jobId },
      { $set: { leaseExpiresAt: new Date(Date.now() - 10_000) } },
    );
    const service2 = new ContentStructuringService(
      new DeterministicStructuringProvider(),
    );
    const worker2 = new StructuringWorkerService(service2, {
      concurrency: 1,
      pollIntervalMs: 50,
      leaseMs: 30_000,
    });
    try {
      worker2.start();
      for (let i = 0; i < 40; i++) {
        const job = await MaterialStructuringJob.findOne({
          jobId: enqueued.jobId,
        });
        if (job?.status === 'completed') break;
        await new Promise((r) => setTimeout(r, 75));
      }
      const recoveredMat = await Material.findById(materialId);
      expect(recoveredMat?.structuringStatus).toBe('ready');
      expect(recoveredMat?.activeStructuringVersion).toBe(1);
    } finally {
      await worker2.stop(5_000);
    }
  }, 30_000);

  it('enforces cumulative durable generation budget across worker retries and prevents spending past the ceiling', async () => {
    const owner = await registerUser(app, 'durable-retry-budget');
    const { materialId } = await uploadAndExtractSampleMaterial(
      app,
      owner.cookie,
      createdStorageKeys,
    );

    // Budget allows 1st chunk call (~$0.0085 reserved, ~$0.0070 actual) and 2nd chunk call (~$0.0085),
    // but NOT a 3rd call when attempt 2 restarts without cache hits (cumulative > $0.018).
    const tightProfile = {
      ...resolveStructuringProfile('economy'),
      maxCostUsd: 0.018,
      maxOutputTokensPerCall: 4000,
    };

    let attempt1Calls = 0;
    let attempt1Chunk2Blocked!: () => void;
    const chunk2Started = new Promise<void>((r) => {
      attempt1Chunk2Blocked = r;
    });

    const countPerPage = async ({ contents }: { contents: string }) => {
      const pageMarkers = (String(contents).match(/\[Page \d+\]/g) ?? []).length;
      return { totalTokens: Math.max(1, pageMarkers) * 10_000 };
    };

    const adapter1 = {
      countTokens: vi.fn().mockImplementation(countPerPage),
      generateContent: vi.fn().mockImplementation(async () => {
        attempt1Calls += 1;
        if (attempt1Calls === 1) {
          return {
            text: JSON.stringify({
              topics: [
                {
                  slug: 'retrieval-practice',
                  title: 'Retrieval Practice',
                  summary: 'Active recall strengthens memory.',
                  sourcePages: [{ pageNumber: 1, confidence: 'high' }],
                },
              ],
              subtopics: [],
              concepts: [
                {
                  topicSlug: 'retrieval-practice',
                  subtopicSlug: null,
                  slug: 'active-recall',
                  title: 'Active Recall',
                  explanation: 'Retrieving memories strengthens pathways.',
                  keyPoints: ['Strengthens recall'],
                  keyTerms: [],
                  sourcePages: [{ pageNumber: 1, confidence: 'high' }],
                },
              ],
              relationships: [],
              visualReferences: [],
            }),
            usageMetadata: {
              promptTokenCount: 10_000,
              candidatesTokenCount: 3_000,
              thoughtsTokenCount: 0,
              cachedContentTokenCount: 0,
              totalTokenCount: 13_000,
            },
          };
        }
        // Chunk 2 times out after dispatch (uncertain cost recorded durably!)
        attempt1Chunk2Blocked();
        throw Object.assign(new Error('Simulated network hang timeout'), {
          name: 'AbortError',
        });
      }),
    };

    const client1 = new GeminiClient({
      apiKey: 'fake-key-retry-1',
      maxRetries: 0,
      sdkAdapterFactory: () => adapter1,
    });
    const router = new ModelRouter({
      fastModelId: 'gemini-3.1-flash-lite',
      standardModelId: 'gemini-3.8-flash',
    });

    // Force 1 page per chunk (maxChunkTokens small) and no stage cache so Attempt 2 must re-reserve
    const provider1 = new GeminiStructuringProvider(
      client1,
      router,
      () => new Date('2026-12-06T00:00:00.000Z'),
      null,
      { maxChunkTokens: 11_000, overlapTokens: 0, maxChunks: 5, promptSchemaOverheadTokens: 0 },
    );

    const pages = await MaterialPage.find({ materialId }).sort({ pageNumber: 1 });
    await expect(
      provider1.structurePages({
        materialId,
        userId: owner.userId,
        generationVersion: 1,
        originalFileName: 'learning-science.pdf',
        pageCount: pages.length,
        pages: pages.map((p) => ({ pageNumber: p.pageNumber, text: p.text })),
        profile: tightProfile,
      }),
    ).rejects.toThrow();
    await chunk2Started;

    // Inspect durable ledger after Attempt 1:
    // Chunk 1 spent: 10k*0.25/1e6 ($0.0025) + 3k*1.5/1e6 ($0.0045) = $0.0070
    // Chunk 2 uncertain timeout (50% output): $0.0025 + $0.0030 = $0.0055
    // Total committed = $0.0125, activeReservedUsd = 0 (no double-counting!)
    const ledgerAfterAttempt1 = await GenerationBudgetLedger.findOne({
      materialId,
      generationVersion: 1,
    });
    expect(ledgerAfterAttempt1).not.toBeNull();
    expect(ledgerAfterAttempt1!.spentEstimatedUsd).toBeCloseTo(0.007, 6);
    expect(ledgerAfterAttempt1!.uncertainCostUsd).toBeCloseTo(0.0055, 6);
    expect(ledgerAfterAttempt1!.activeReservedUsd).toBe(0);
    expect(ledgerAfterAttempt1!.activeReservations).toHaveLength(0);
    expect(ledgerAfterAttempt1!.requestsMade).toBe(2);

    // Attempt 2: brand-new provider instance (simulating worker retry / server restart)
    // Remaining budget is $0.018 - $0.0125 = $0.0055 < $0.0085 required for next reservation -> BLOCKED!
    const adapter2 = {
      countTokens: vi.fn().mockImplementation(countPerPage),
      generateContent: vi.fn(),
    };
    const client2 = new GeminiClient({
      apiKey: 'fake-key-retry-2',
      maxRetries: 0,
      sdkAdapterFactory: () => adapter2,
    });
    const provider2 = new GeminiStructuringProvider(
      client2,
      router,
      () => new Date('2026-12-06T00:00:00.000Z'),
      null,
      { maxChunkTokens: 11_000, overlapTokens: 0, maxChunks: 5, promptSchemaOverheadTokens: 0 },
    );

    await expect(
      provider2.structurePages({
        materialId,
        userId: owner.userId,
        generationVersion: 1,
        originalFileName: 'learning-science.pdf',
        pageCount: pages.length,
        pages: pages.map((p) => ({ pageNumber: p.pageNumber, text: p.text })),
        profile: tightProfile,
      }),
    ).rejects.toMatchObject({
      code: 'BUDGET_EXCEEDED',
      statusCode: 422,
    });

    // Attempt 2 must NOT have dispatched any Gemini generateContent call
    expect(adapter2.generateContent).not.toHaveBeenCalled();
  }, 30_000);

  it('handles pre-dispatch release, idempotent settlement, uncertain timeout retention, and zero-cost cache hits durably', async () => {
    const owner = await registerUser(app, 'durable-lifecycle');
    const { materialId } = await uploadAndExtractSampleMaterial(
      app,
      owner.cookie,
      createdStorageKeys,
    );

    const profile = {
      ...resolveStructuringProfile('economy'),
      maxCostUsd: 0.05,
      maxOutputTokensPerCall: 4000,
    };
    const asOf = new Date('2026-12-06T00:00:00.000Z');
    const guard1 = new DurableMaterialBudgetGuard({
      materialId,
      userId: owner.userId,
      generationVersion: 1,
      profile,
      asOf,
    });

    // 1. Pre-dispatch release does not consume budget or requests
    const preDispatchRes = await guard1.reserveAtomically({
      stage: 'text_chunk_analysis',
      modelId: 'gemini-3.1-flash-lite',
      countInputTokens: async () => 10_000,
      maxOutputTokens: 4000,
      schemaOverheadTokens: 0,
    });
    await guard1.releasePreDispatch(preDispatchRes);
    // Releasing twice is idempotent
    await guard1.releasePreDispatch(preDispatchRes);

    const afterRelease = await guard1.getSnapshot();
    expect(afterRelease.requestsMade).toBe(0);
    expect(afterRelease.activeReservedUsd).toBe(0);
    expect(afterRelease.spentEstimatedUsd).toBe(0);
    expect(afterRelease.remainingBudgetUsd).toBeCloseTo(0.05, 6);

    // 2. Settlement does not double-count reserved + actual cost and rejects duplicate settlement
    const settledRes = await guard1.reserveAtomically({
      stage: 'text_chunk_analysis',
      modelId: 'gemini-3.1-flash-lite',
      countInputTokens: async () => 10_000,
      maxOutputTokens: 4000,
      schemaOverheadTokens: 0,
    });
    const reconciled = await guard1.reconcile(settledRes, {
      promptTokenCount: 10_000,
      candidatesTokenCount: 2_000,
      thoughtsTokenCount: 0,
      totalTokenCount: 12_000,
    });
    // 10k*0.25/1e6 ($0.0025) + 2k*1.5/1e6 ($0.0030) = $0.0055
    expect(reconciled.estimatedCostUsd).toBeCloseTo(0.0055, 6);

    // Simulate duplicate DB-level settlement attempt (e.g. stale copy with settled=false)
    const duplicateCopy = { ...settledRes, settled: false };
    await expect(
      guard1.reconcile(duplicateCopy, {
        promptTokenCount: 10_000,
        candidatesTokenCount: 2_000,
        totalTokenCount: 12_000,
      }),
    ).rejects.toThrow(/already settled/i);

    // 3. Uncertain timeout cost remains accounted for after restart (new guard instance)
    const timeoutRes = await guard1.reserveAtomically({
      stage: 'text_chunk_analysis',
      modelId: 'gemini-3.1-flash-lite',
      countInputTokens: async () => 10_000,
      maxOutputTokens: 4000,
      schemaOverheadTokens: 0,
    });
    await guard1.recordUncertainTimeout(timeoutRes, 0.5);

    const guardAfterRestart = new DurableMaterialBudgetGuard({
      materialId,
      userId: owner.userId,
      generationVersion: 1,
      profile,
      asOf,
    });
    const restartedSnap = await guardAfterRestart.getSnapshot();
    expect(restartedSnap.requestsMade).toBe(2);
    expect(restartedSnap.spentEstimatedUsd).toBeCloseTo(0.0055, 6);
    expect(restartedSnap.uncertainCostUsd).toBeCloseTo(0.0055, 6);
    expect(restartedSnap.activeReservedUsd).toBe(0);
    expect(restartedSnap.remainingBudgetUsd).toBeCloseTo(0.039, 6);

    // 4. Cache hits consume zero budget on the durable ledger
    const cache = new StageCacheService({ ttlDays: 7, maxEntries: 100 });
    const pages = [{ pageNumber: 1, text: 'Active recall strengthens memory retrieval pathways.' }];
    const adapterForCache = {
      countTokens: vi.fn().mockResolvedValue({ totalTokens: 1000 }),
      generateContent: vi.fn().mockResolvedValue({
        text: JSON.stringify({
          topics: [
            {
              slug: 'active-recall',
              title: 'Active Recall',
              summary: 'Memory retrieval.',
              sourcePages: [{ pageNumber: 1, confidence: 'high' }],
            },
          ],
          subtopics: [],
          concepts: [
            {
              topicSlug: 'active-recall',
              subtopicSlug: null,
              slug: 'retrieval-practice',
              title: 'Retrieval Practice',
              explanation: 'Testing memory improves retention.',
              keyPoints: ['Improves retention'],
              keyTerms: [],
              sourcePages: [{ pageNumber: 1, confidence: 'high' }],
            },
          ],
          relationships: [],
          visualReferences: [],
        }),
        usageMetadata: {
          promptTokenCount: 1000,
          candidatesTokenCount: 200,
          totalTokenCount: 1200,
        },
      }),
    };
    const cacheProvider = new GeminiStructuringProvider(
      new GeminiClient({
        apiKey: 'fake-key-cache',
        sdkAdapterFactory: () => adapterForCache,
      }),
      new ModelRouter({
        fastModelId: 'gemini-3.1-flash-lite',
        standardModelId: 'gemini-3.8-flash',
      }),
      () => asOf,
      cache,
    );

    // First run populates cache (gen v2)
    await cacheProvider.structurePages({
      materialId,
      userId: owner.userId,
      generationVersion: 2,
      originalFileName: 'learning-science.pdf',
      pageCount: 1,
      pages,
      profile,
    });
    const ledgerV2BeforeHit = await GenerationBudgetLedger.findOne({
      materialId,
      generationVersion: 2,
    });
    expect(ledgerV2BeforeHit?.requestsMade).toBe(1);

    // Second run hits cache on gen v3 -> zero Gemini calls, zero budget ledger spend!
    const cachedDraft = await cacheProvider.structurePages({
      materialId,
      userId: owner.userId,
      generationVersion: 3,
      originalFileName: 'learning-science.pdf',
      pageCount: 1,
      pages,
      profile,
    });
    expect(cachedDraft.pipelineMeta?.cacheHits).toBe(1);
    expect(adapterForCache.generateContent).toHaveBeenCalledTimes(1);
    const ledgerV3 = await GenerationBudgetLedger.findOne({
      materialId,
      generationVersion: 3,
    });
    expect(ledgerV3).toBeNull();
  }, 30_000);

  it('prevents two independent instances from exceeding the configured ceiling under concurrent reservations', async () => {
    const owner = await registerUser(app, 'concurrent-budget');
    const { materialId } = await uploadAndExtractSampleMaterial(
      app,
      owner.cookie,
      createdStorageKeys,
    );

    // Each reservation costs $0.0085 (10k input + 4k max output on gemini-3.1-flash-lite).
    // Ceiling of $0.02 allows AT MOST 2 reservations ($0.0170 <= $0.02; 3rd would be $0.0255 > $0.02).
    const sharedProfile = {
      ...resolveStructuringProfile('economy'),
      maxCostUsd: 0.02,
      maxRequests: 10,
      maxOutputTokensPerCall: 4000,
    };
    const asOf = new Date('2026-12-06T00:00:00.000Z');

    const guardInstanceA = new DurableMaterialBudgetGuard({
      materialId,
      userId: owner.userId,
      generationVersion: 1,
      profile: sharedProfile,
      asOf,
    });
    const guardInstanceB = new DurableMaterialBudgetGuard({
      materialId,
      userId: owner.userId,
      generationVersion: 1,
      profile: sharedProfile,
      asOf,
    });

    const reserveParams = {
      stage: 'text_chunk_analysis',
      modelId: 'gemini-3.1-flash-lite',
      countInputTokens: async () => 10_000,
      maxOutputTokens: 4000,
      schemaOverheadTokens: 0,
    };

    const results = await Promise.allSettled([
      guardInstanceA.reserveAtomically(reserveParams),
      guardInstanceB.reserveAtomically(reserveParams),
      guardInstanceA.reserveAtomically(reserveParams),
      guardInstanceB.reserveAtomically(reserveParams),
      guardInstanceA.reserveAtomically(reserveParams),
      guardInstanceB.reserveAtomically(reserveParams),
    ]);

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(succeeded).toHaveLength(2);
    expect(rejected).toHaveLength(4);
    for (const r of rejected) {
      if (r.status === 'rejected') {
        expect(r.reason).toMatchObject({ code: 'BUDGET_EXCEEDED', statusCode: 422 });
      }
    }

    const ledger = await GenerationBudgetLedger.findOne({
      materialId,
      generationVersion: 1,
    });
    expect(ledger).not.toBeNull();
    expect(ledger!.requestsMade).toBe(2);
    expect(ledger!.activeReservedUsd).toBeCloseTo(0.017, 6);
    expect(ledger!.activeReservedUsd).toBeLessThanOrEqual(sharedProfile.maxCostUsd);
    expect(ledger!.activeReservations).toHaveLength(2);
  }, 30_000);

  it('recovers cleanly from a crash between Material activation and MaterialStructuringJob completion', async () => {
    const owner = await registerUser(app, 'activation-crash-window');
    const { materialId } = await uploadAndExtractSampleMaterial(
      app,
      owner.cookie,
      createdStorageKeys,
    );

    // 1. Run a normal structuring pass so v1 generation is persisted and activated
    const provider1 = new DeterministicStructuringProvider();
    const service1 = new ContentStructuringService(provider1);
    const worker1 = new StructuringWorkerService(service1, {
      concurrency: 1,
      pollIntervalMs: 50,
      leaseMs: 30_000,
    });

    const enqueued = await service1.enqueueStructuring(owner.userId, materialId, {
      profile: 'economy',
    });
    expect(enqueued.accepted).toBe(true);
    if (!enqueued.accepted) throw new Error('Expected accepted job');

    try {
      worker1.start();
      for (let i = 0; i < 40; i++) {
        const job = await MaterialStructuringJob.findOne({ jobId: enqueued.jobId });
        if (job?.status === 'completed') break;
        await new Promise((r) => setTimeout(r, 50));
      }
    } finally {
      await worker1.stop(5_000);
    }

    // Snapshot active v1 entities before simulating the crash window
    const topicsBefore = await Topic.find({ materialId, generationVersion: 1 }).sort({
      order: 1,
    });
    const conceptsBefore = await Concept.find({
      materialId,
      generationVersion: 1,
    }).sort({ order: 1 });
    expect(topicsBefore.length).toBeGreaterThan(0);
    expect(conceptsBefore.length).toBeGreaterThan(0);

    const matBefore = await Material.findById(materialId);
    expect(matBefore?.structuringStatus).toBe('ready');
    expect(matBefore?.activeStructuringVersion).toBe(1);

    // 2. Simulate the exact crash window: Material activation succeeded (ready, v1),
    //    but the process crashed BEFORE MaterialStructuringJob was updated to 'completed'.
    await MaterialStructuringJob.updateOne(
      { jobId: enqueued.jobId },
      {
        $set: {
          status: 'running',
          stage: 'persisting',
          completedAt: null,
          claimToken: 'crashed-worker-token',
          leaseExpiresAt: new Date(Date.now() - 10_000),
        },
      },
    );

    // 3. A second worker recovers the expired running job
    const provider2 = new DeterministicStructuringProvider();
    const service2 = new ContentStructuringService(provider2);
    const worker2 = new StructuringWorkerService(service2, {
      concurrency: 1,
      pollIntervalMs: 50,
      leaseMs: 30_000,
    });

    try {
      worker2.start();
      for (let i = 0; i < 40; i++) {
        const job = await MaterialStructuringJob.findOne({ jobId: enqueued.jobId });
        if (job?.status === 'completed' || job?.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 50));
      }
    } finally {
      await worker2.stop(5_000);
    }

    // 4. Verify job transitioned cleanly to 'completed' without re-running the provider
    const recoveredJob = await MaterialStructuringJob.findOne({
      jobId: enqueued.jobId,
    });
    expect(recoveredJob?.status).toBe('completed');
    expect(recoveredJob?.stage).toBe('completed');
    expect(recoveredJob?.claimToken).toBeNull();
    expect(recoveredJob?.errorCode).toBeNull();
    expect(provider2.calls).toHaveLength(0);

    // 5. Active v1 Material and persisted graph remain completely intact
    const matAfter = await Material.findById(materialId);
    expect(matAfter?.structuringStatus).toBe('ready');
    expect(matAfter?.activeStructuringVersion).toBe(1);

    const topicsAfter = await Topic.find({ materialId, generationVersion: 1 }).sort({
      order: 1,
    });
    const conceptsAfter = await Concept.find({
      materialId,
      generationVersion: 1,
    }).sort({ order: 1 });
    expect(topicsAfter.map((t) => String(t._id))).toEqual(
      topicsBefore.map((t) => String(t._id)),
    );
    expect(conceptsAfter.map((c) => String(c._id))).toEqual(
      conceptsBefore.map((c) => String(c._id)),
    );
  }, 30_000);

  it('runs multimodal visual analysis, reconciles with concepts, exposes DTOs safely, and preserves previous active generation if visual analysis fails', async () => {
    const owner = await registerUser(app, 'multimodal-e2e');
    const { materialId } = await uploadAndExtractSampleMaterial(
      app,
      owner.cookie,
      createdStorageKeys,
    );

    const pages = await MaterialPage.find({ materialId }).sort({ pageNumber: 1 });
    const page1 = pages[0];

    // Seed a real stored visual asset + occurrence on page 1
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
      'base64',
    );
    const visualStorageKey = `${materialId}_11111111-2222-4333-8444-555555555555.png`;
    await visualAssetStorage.saveBuffer(tinyPng, visualStorageKey, 'image/png');

    const assetDoc = await MaterialVisualAsset.create({
      materialId,
      userId: owner.userId,
      contentHash: 'e'.repeat(64),
      storageKey: visualStorageKey,
      mimeType: 'image/png',
      width: 900,
      height: 600,
      sizeBytes: tinyPng.length,
      extractionStatus: 'ready',
      extractedAt: new Date(),
    });
    const occDoc = await MaterialVisualOccurrence.create({
      materialVisualAssetId: assetDoc._id,
      materialId,
      userId: owner.userId,
      pageNumber: 1,
      materialPageId: page1._id,
      assetType: 'vector_region',
      bbox: { x: 0.1, y: 0.1, width: 0.8, height: 0.6 },
      bboxKey: '0.100,0.100,0.800,0.600',
      extractionMethod: 'pdf_vector_cluster_crop',
      extractionMethods: ['pdf_vector_cluster_crop'],
      nearbyCaption: 'Figure 1: Active Recall Loop Diagram',
    });

    // 1. Successful multimodal structuring (v1)
    let failVisualCall = false;
    const multimodalAdapter = {
      countTokens: vi.fn().mockResolvedValue({ totalTokens: 700 }),
      generateContent: vi.fn().mockImplementation(async ({ contents }: { contents: unknown }) => {
        const isMultimodal = Array.isArray(contents);
        if (isMultimodal) {
          if (failVisualCall) {
            return {
              text: '{broken visual json',
              usageMetadata: { promptTokenCount: 700, candidatesTokenCount: 20, totalTokenCount: 720 },
            };
          }
          return {
            text: JSON.stringify({
              title: 'Active Recall Loop Diagram',
              visualType: 'diagram',
              visibleDescription: 'Loop with arrows connecting Cue, Retrieval, and Reinforcement.',
              inferredMeaning: 'Shows how active retrieval strengthens memory pathways.',
              undeterminedAspects: ['Exact time intervals between reviews are not labeled.'],
              labelsAndComponents: ['Cue', 'Retrieval', 'Reinforcement'],
              componentRelationships: [
                { from: 'Cue', to: 'Retrieval', relation: 'triggers' },
                { from: 'Retrieval', to: 'Reinforcement', relation: 'strengthens' },
              ],
              educationalTakeaway: 'Actively retrieving an answer reinforces long-term memory.',
              relatedTopicSlugs: ['memory-retrieval'],
              relatedConceptSlugs: ['active-recall'],
              confidence: 'high',
              sourcePageNumbers: [1],
              classification: 'essential',
            }),
            usageMetadata: {
              promptTokenCount: 700,
              candidatesTokenCount: 180,
              totalTokenCount: 880,
              promptTokensDetails: [
                { modality: 'TEXT', tokenCount: 250 },
                { modality: 'IMAGE', tokenCount: 450 },
              ],
            },
          };
        }

        // Text chunk analysis response
        return {
          text: JSON.stringify({
            topics: [
              {
                slug: 'memory-retrieval',
                title: 'Memory Retrieval',
                summary: 'Mechanisms that strengthen recall.',
                sourcePages: [{ pageNumber: 1, confidence: 'high' }],
              },
            ],
            subtopics: [],
            concepts: [
              {
                topicSlug: 'memory-retrieval',
                subtopicSlug: null,
                slug: 'active-recall',
                title: 'Active Recall',
                explanation: 'Actively retrieving knowledge strengthens memory pathways.',
                keyPoints: ['Retrieval beats passive rereading'],
                keyTerms: [{ term: 'Active Recall', definition: 'Testing memory from scratch' }],
                sourcePages: [{ pageNumber: 1, confidence: 'high' }],
              },
            ],
            relationships: [],
            visualReferences: [
              {
                pageNumber: 1,
                label: 'Figure 1: Active Recall Loop Diagram',
                kind: 'diagram',
                description: 'Illustrates active recall loop.',
                conceptSlugs: ['active-recall'],
              },
            ],
          }),
          usageMetadata: {
            promptTokenCount: 600,
            candidatesTokenCount: 220,
            totalTokenCount: 820,
          },
        };
      }),
    };

    const provider = new GeminiStructuringProvider(
      new GeminiClient({
        apiKey: 'fake-key-multimodal-int',
        maxRetries: 0,
        sdkAdapterFactory: () => multimodalAdapter,
      }),
      new ModelRouter({
        fastModelId: 'gemini-3.1-flash-lite',
        standardModelId: 'gemini-3.8-flash',
      }),
      () => new Date('2026-12-06T00:00:00.000Z'),
      null, // disable cache so v2 exercises visual failure directly
    );
    const service = new ContentStructuringService(provider);
    const customApp = createApp({ structuringService: service });
    const worker = new StructuringWorkerService(service, {
      concurrency: 1,
      pollIntervalMs: 40,
      leaseMs: 30_000,
    });

    try {
      worker.start();

      const enqueueV1 = await request(customApp)
        .post(`/api/materials/${materialId}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', owner.cookie)
        .send({ profile: 'economy' });
      expect(enqueueV1.status).toBe(202);

      for (let i = 0; i < 60; i++) {
        const statusRes = await request(customApp)
          .get(`/api/materials/${materialId}/structure/status`)
          .set('Cookie', owner.cookie);
        if (statusRes.body.latestJob?.status === 'completed') break;
        await new Promise((r) => setTimeout(r, 50));
      }

      const structureV1 = await request(customApp)
        .get(`/api/materials/${materialId}/structure`)
        .set('Cookie', owner.cookie);
      expect(structureV1.status).toBe(200);
      expect(structureV1.body.version).toBe(1);
      expect(structureV1.body.visuals).toHaveLength(1);
      expect(structureV1.body.visuals[0]).toMatchObject({
        materialVisualAssetId: String(assetDoc._id),
        primaryOccurrenceId: String(occDoc._id),
        analysisStatus: 'analyzed',
        classification: 'essential',
        title: 'Active Recall Loop Diagram',
        visualType: 'diagram',
      });
      // Never leak internal storageKey or file paths
      expect(JSON.stringify(structureV1.body)).not.toContain(visualStorageKey);

      const conceptId = structureV1.body.topics[0].directConcepts[0].id as string;
      expect(structureV1.body.topics[0].directConcepts[0].visualContext).toHaveLength(1);

      const conceptDetail = await request(customApp)
        .get(`/api/materials/${materialId}/concepts/${conceptId}`)
        .set('Cookie', owner.cookie);
      expect(conceptDetail.status).toBe(200);
      expect(conceptDetail.body.visuals).toHaveLength(1);
      expect(conceptDetail.body.visuals[0].title).toBe('Active Recall Loop Diagram');

      // 2. Trigger v2 regeneration where visual analysis fails -> v1 active generation MUST remain intact!
      failVisualCall = true;
      const enqueueV2 = await request(customApp)
        .post(`/api/materials/${materialId}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', owner.cookie)
        .send({ regenerate: true, profile: 'economy' });
      expect(enqueueV2.status).toBe(202);

      for (let i = 0; i < 60; i++) {
        const statusRes = await request(customApp)
          .get(`/api/materials/${materialId}/structure/status`)
          .set('Cookie', owner.cookie);
        if (
          statusRes.body.latestJob?.generationVersion === 2 &&
          statusRes.body.latestJob?.status === 'failed'
        ) {
          break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }

      const matAfterFailedV2 = await Material.findById(materialId);
      expect(matAfterFailedV2?.activeStructuringVersion).toBe(1);
      expect(
        await VisualInterpretation.countDocuments({ materialId, generationVersion: 2 }),
      ).toBe(0);

      // GET /structure still serves active v1 cleanly
      const structureAfterFail = await request(customApp)
        .get(`/api/materials/${materialId}/structure`)
        .set('Cookie', owner.cookie);
      expect(structureAfterFail.status).toBe(200);
      expect(structureAfterFail.body.version).toBe(1);
      expect(structureAfterFail.body.visuals).toHaveLength(1);
    } finally {
      await worker.stop(5_000);
    }
  }, 30_000);
});
