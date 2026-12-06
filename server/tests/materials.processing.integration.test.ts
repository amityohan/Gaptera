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
import { Material } from '../src/models/material.model.js';
import { MaterialPage } from '../src/models/materialPage.model.js';
import { MaterialStructuringJob } from '../src/models/materialStructuringJob.model.js';
import { MaterialVisualAsset } from '../src/models/materialVisualAsset.model.js';
import { MaterialVisualOccurrence } from '../src/models/materialVisualOccurrence.model.js';
import { Topic } from '../src/models/topic.model.js';
import { Subtopic } from '../src/models/subtopic.model.js';
import { Concept } from '../src/models/concept.model.js';
import { ConceptRelationship } from '../src/models/conceptRelationship.model.js';
import { User } from '../src/models/user.model.js';
import { materialStorage } from '../src/services/storage/localFileStorage.service.js';
import { visualAssetStorage } from '../src/services/storage/localVisualAssetStorage.service.js';
import { logger } from '../src/utils/logger.js';
import { buildSimplePdf } from './helpers/pdfFixture.js';

dotenv.config({ path: resolve(process.cwd(), '.env') });

const REQUIRED_TEST_DB = 'gaptera_test';
const TEST_EMAIL_PREFIX = 'phase4b-';
const TEST_EMAIL_DOMAIN = '@gaptera-test.example';
const VALID_ORIGIN = 'http://localhost:5173';

function makeTestEmail(tag: string): string {
  return `${TEST_EMAIL_PREFIX}${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${TEST_EMAIL_DOMAIN}`;
}

function extractAuthCookiePair(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  const cookies = !raw ? [] : Array.isArray(raw) ? raw : [raw];
  const match = cookies.find((c) => c.startsWith(`${env.authCookieName}=`));
  if (!match) throw new Error('Expected auth cookie');
  return match.split(';')[0];
}

async function registerUserCookie(
  app: ReturnType<typeof createApp>,
  tag: string,
): Promise<string> {
  const res = await request(app)
    .post('/api/auth/register')
    .set('Origin', VALID_ORIGIN)
    .send({
      name: 'Processing Test User',
      email: makeTestEmail(tag),
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
  return extractAuthCookiePair(res);
}

async function uploadPdf(
  app: ReturnType<typeof createApp>,
  cookie: string,
  buffer: Buffer,
  filename: string,
  createdStorageKeys: string[],
): Promise<{ materialId: string; storageKey: string }> {
  const res = await request(app)
    .post('/api/materials')
    .set('Origin', VALID_ORIGIN)
    .set('Cookie', cookie)
    .attach('file', buffer, {
      filename,
      contentType: 'application/pdf',
    });

  expect(res.status).toBe(201);
  const materialId = res.body.material.id as string;
  const doc = await Material.findById(materialId);
  expect(doc).not.toBeNull();
  createdStorageKeys.push(doc!.storageKey);

  return { materialId, storageKey: doc!.storageKey };
}

describe('Materials processing & page retrieval real-MongoDB integration', () => {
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
        `Refusing to run material processing integration tests against database "${mongoose.connection.name}".`,
      );
    }

    await Promise.all([
      User.syncIndexes(),
      Material.syncIndexes(),
      MaterialPage.syncIndexes(),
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
          MaterialStructuringJob.deleteMany({ userId: { $in: userIds } }),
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

  it('extracts multi-page PDF, updates Material metadata, paginates pages cleanly, avoids duplicates, and deletes pages with material', async () => {
    const ownerCookie = await registerUserCookie(app, 'proc-owner');
    const otherCookie = await registerUserCookie(app, 'proc-other');

    const pdf = buildSimplePdf([
      'Page One: Active Recall',
      '',
      'Page Three: Memory Palace',
    ]);
    const { materialId, storageKey } = await uploadPdf(
      app,
      ownerCookie,
      pdf,
      'study-guide.pdf',
      createdStorageKeys,
    );

    // Other user cannot process or inspect pages
    const otherProc = await request(app)
      .post(`/api/materials/${materialId}/process`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', otherCookie);
    const otherPages = await request(app)
      .get(`/api/materials/${materialId}/pages`)
      .set('Cookie', otherCookie);
    expect(otherProc.status).toBe(404);
    expect(otherPages.status).toBe(404);

    // Trigger synchronous extraction
    const processRes = await request(app)
      .post(`/api/materials/${materialId}/process`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', ownerCookie);

    expect(processRes.status).toBe(200);
    expect(processRes.body.material).toMatchObject({
      id: materialId,
      status: 'ready',
      pageCount: 3,
      pagesWithText: 2,
      hasExtractableText: true,
      processingErrorCode: null,
    });
    expect(processRes.body.material.characterCount).toBeGreaterThan(0);
    expect(typeof processRes.body.material.extractedAt).toBe('string');

    // Pagination page 1 (limit 2)
    const page1Res = await request(app)
      .get(`/api/materials/${materialId}/pages?page=1&limit=2`)
      .set('Cookie', ownerCookie);
    expect(page1Res.status).toBe(200);
    expect(page1Res.body.pagination).toEqual({
      page: 1,
      limit: 2,
      totalItems: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });
    expect(page1Res.body.pages).toEqual([
      {
        pageNumber: 1,
        text: 'Page One: Active Recall',
        characterCount: 'Page One: Active Recall'.length,
      },
      {
        pageNumber: 2,
        text: '',
        characterCount: 0,
      },
    ]);

    // Pagination page 2 (limit 2)
    const page2Res = await request(app)
      .get(`/api/materials/${materialId}/pages?page=2&limit=2`)
      .set('Cookie', ownerCookie);
    expect(page2Res.status).toBe(200);
    expect(page2Res.body.pagination).toEqual({
      page: 2,
      limit: 2,
      totalItems: 3,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });
    expect(page2Res.body.pages).toEqual([
      {
        pageNumber: 3,
        text: 'Page Three: Memory Palace',
        characterCount: 'Page Three: Memory Palace'.length,
      },
    ]);

    // Repeating process on a ready material does not duplicate pages
    const repeatRes = await request(app)
      .post(`/api/materials/${materialId}/process`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', ownerCookie);
    expect(repeatRes.status).toBe(200);
    expect(await MaterialPage.countDocuments({ materialId })).toBe(3);

    // Deleting the material deletes disk file, Material, and all MaterialPage records
    const deleteRes = await request(app)
      .delete(`/api/materials/${materialId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', ownerCookie);
    expect(deleteRes.status).toBe(200);
    expect(await Material.findById(materialId)).toBeNull();
    expect(await MaterialPage.countDocuments({ materialId })).toBe(0);
    expect(await materialStorage.exists(storageKey)).toBe(false);
  });

  it('marks PDFs without extractable text as ready with hasExtractableText: false', async () => {
    const cookie = await registerUserCookie(app, 'no-text');
    const blankPdf = buildSimplePdf(['', '']);
    const { materialId } = await uploadPdf(
      app,
      cookie,
      blankPdf,
      'scanned-empty.pdf',
      createdStorageKeys,
    );

    const processRes = await request(app)
      .post(`/api/materials/${materialId}/process`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', cookie);

    expect(processRes.status).toBe(200);
    expect(processRes.body.material).toMatchObject({
      id: materialId,
      status: 'ready',
      pageCount: 2,
      pagesWithText: 0,
      characterCount: 0,
      hasExtractableText: false,
      processingErrorCode: null,
    });
    expect(await MaterialPage.countDocuments({ materialId })).toBe(2);
  });

  it('marks corrupt PDFs as failed with zero persisted pages, cleans up partial extractions, and supports retrying', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    const cookie = await registerUserCookie(app, 'fail-retry');

    // 1) Corrupt PDF (valid %PDF- header so upload accepts it, malformed body so extraction fails)
    const { materialId: corruptId } = await uploadPdf(
      app,
      cookie,
      Buffer.from('%PDF-1.4\ncorrupted-structure-no-pages'),
      'corrupt.pdf',
      createdStorageKeys,
    );

    const corruptRes = await request(app)
      .post(`/api/materials/${corruptId}/process`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', cookie);
    expect(corruptRes.status).toBe(422);
    expect(corruptRes.body).toMatchObject({
      code: 'INVALID_PDF',
      material: {
        id: corruptId,
        status: 'failed',
        processingErrorCode: 'INVALID_PDF',
      },
    });
    expect(await MaterialPage.countDocuments({ materialId: corruptId })).toBe(0);

    // 2) Valid PDF with simulated partial DB failure after MaterialPage.insertMany -> rollback + retry succeeds
    const { materialId: retryId } = await uploadPdf(
      app,
      cookie,
      buildSimplePdf(['Page 1 retry check', 'Page 2 retry check']),
      'retry.pdf',
      createdStorageKeys,
    );

    const originalFindOneAndUpdate =
      Material.findOneAndUpdate.bind(Material);
    let failOnReadyTransition = true;
    vi.spyOn(Material, 'findOneAndUpdate').mockImplementation(((
      filter: unknown,
      update: unknown,
      options: unknown,
    ) => {
      const updateObj = update as { $set?: { status?: string } };
      if (failOnReadyTransition && updateObj?.$set?.status === 'ready') {
        failOnReadyTransition = false;
        return Promise.reject(new Error('Simulated finalization error'));
      }
      return originalFindOneAndUpdate(
        filter as never,
        update as never,
        options as never,
      );
    }) as typeof Material.findOneAndUpdate);

    const firstAttempt = await request(app)
      .post(`/api/materials/${retryId}/process`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', cookie);

    expect(firstAttempt.status).toBe(500);
    expect(firstAttempt.body.material.status).toBe('failed');
    // Partial MaterialPage rows inserted before failure must have been cleaned up
    expect(await MaterialPage.countDocuments({ materialId: retryId })).toBe(0);

    // Retrying the failed material succeeds cleanly without duplicates
    const secondAttempt = await request(app)
      .post(`/api/materials/${retryId}/process`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', cookie);

    expect(secondAttempt.status).toBe(200);
    expect(secondAttempt.body.material).toMatchObject({
      id: retryId,
      status: 'ready',
      pageCount: 2,
      pagesWithText: 2,
      hasExtractableText: true,
      processingErrorCode: null,
    });
    expect(await MaterialPage.countDocuments({ materialId: retryId })).toBe(2);
  });
});
