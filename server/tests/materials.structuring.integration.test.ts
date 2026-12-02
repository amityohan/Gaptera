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
import { Concept } from '../src/models/concept.model.js';
import { ConceptRelationship } from '../src/models/conceptRelationship.model.js';
import { Material } from '../src/models/material.model.js';
import { MaterialPage } from '../src/models/materialPage.model.js';
import { Subtopic } from '../src/models/subtopic.model.js';
import { Topic } from '../src/models/topic.model.js';
import { User } from '../src/models/user.model.js';
import { materialStorage } from '../src/services/storage/localFileStorage.service.js';
import {
  ContentStructuringService,
  StructuringConfirmationRequiredError,
  StructuringFailureOutcomeError,
} from '../src/services/structuring/contentStructuring.service.js';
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
    const owner = await registerUser(app, 'unconfigured');
    const { materialId } = await uploadAndExtractSampleMaterial(
      app,
      owner.cookie,
      createdStorageKeys,
    );

    const res = await request(app)
      .post(`/api/materials/${materialId}/structure`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie);

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: 'Content structuring provider is not configured',
      code: 'PROVIDER_NOT_CONFIGURED',
    });

    const statusRes = await request(app)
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
});
