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

dotenv.config({ path: resolve(process.cwd(), '.env') });

const REQUIRED_TEST_DB = 'gaptera_test';
const TEST_EMAIL_PREFIX = 'phase4a-';
const TEST_EMAIL_DOMAIN = '@gaptera-test.example';
const VALID_ORIGIN = 'http://localhost:5173';
const SAMPLE_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF\n',
);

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
  name = 'Test User',
): Promise<string> {
  const res = await request(app)
    .post('/api/auth/register')
    .set('Origin', VALID_ORIGIN)
    .send({
      name,
      email: makeTestEmail(tag),
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
  return extractAuthCookiePair(res);
}

async function uploadSampleMaterial(
  app: ReturnType<typeof createApp>,
  cookie: string,
  createdStorageKeys: string[],
  filename = 'chapter-1.pdf',
): Promise<{ materialId: string; storageKey: string }> {
  const uploadRes = await request(app)
    .post('/api/materials')
    .set('Origin', VALID_ORIGIN)
    .set('Cookie', cookie)
    .attach('file', SAMPLE_PDF, {
      filename,
      contentType: 'application/pdf',
    });

  expect(uploadRes.status).toBe(201);
  const materialId = uploadRes.body.material.id as string;
  const storedDoc = await Material.findById(materialId);
  expect(storedDoc).not.toBeNull();
  createdStorageKeys.push(storedDoc!.storageKey);
  expect(await materialStorage.exists(storedDoc!.storageKey)).toBe(true);

  return { materialId, storageKey: storedDoc!.storageKey };
}

describe('Materials real-MongoDB and local storage integration', () => {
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
        `Refusing to run material integration tests against database "${mongoose.connection.name}".`,
      );
    }

    await Promise.all([User.syncIndexes(), Material.syncIndexes()]);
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

  it('persists PDF metadata and file, enforces owner-only access, streams download, and cleans up on delete', async () => {
    const emailA = makeTestEmail('owner');
    const emailB = makeTestEmail('other');

    const regA = await request(app)
      .post('/api/auth/register')
      .set('Origin', VALID_ORIGIN)
      .send({
        name: 'Owner User',
        email: emailA,
        password: 'Password123!',
        confirmPassword: 'Password123!',
      });
    const cookieA = extractAuthCookiePair(regA);

    const regB = await request(app)
      .post('/api/auth/register')
      .set('Origin', VALID_ORIGIN)
      .send({
        name: 'Other User',
        email: emailB,
        password: 'Password123!',
        confirmPassword: 'Password123!',
      });
    const cookieB = extractAuthCookiePair(regB);

    const uploadRes = await request(app)
      .post('/api/materials')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', cookieA)
      .attach('file', SAMPLE_PDF, {
        filename: 'chapter-1.pdf',
        contentType: 'application/pdf',
      });

    expect(uploadRes.status).toBe(201);
    const materialId = uploadRes.body.material.id as string;

    const storedDoc = await Material.findById(materialId);
    expect(storedDoc).not.toBeNull();
    createdStorageKeys.push(storedDoc!.storageKey);
    expect(await materialStorage.exists(storedDoc!.storageKey)).toBe(true);

    const listRes = await request(app)
      .get('/api/materials')
      .set('Cookie', cookieA);
    expect(listRes.status).toBe(200);
    expect(listRes.body.materials).toHaveLength(1);

    const downloadRes = await request(app)
      .get(`/api/materials/${materialId}/download`)
      .set('Cookie', cookieA);
    expect(downloadRes.status).toBe(200);
    expect(Buffer.from(downloadRes.body)).toEqual(SAMPLE_PDF);

    // Other user cannot view, download, or delete
    const otherGet = await request(app)
      .get(`/api/materials/${materialId}`)
      .set('Cookie', cookieB);
    const otherDel = await request(app)
      .delete(`/api/materials/${materialId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', cookieB);
    expect(otherGet.status).toBe(404);
    expect(otherDel.status).toBe(404);

    // Owner deletes -> DB record & disk file are both removed
    const deleteRes = await request(app)
      .delete(`/api/materials/${materialId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', cookieA);
    expect(deleteRes.status).toBe(200);

    expect(await Material.findById(materialId)).toBeNull();
    expect(await materialStorage.exists(storedDoc!.storageKey)).toBe(false);
  });

  it('removes the MongoDB record when the PDF file on disk is already missing (ENOENT)', async () => {
    const cookie = await registerUserCookie(app, 'missing-file');
    const { materialId, storageKey } = await uploadSampleMaterial(
      app,
      cookie,
      createdStorageKeys,
      'missing-on-disk.pdf',
    );

    // Simulate the PDF having already disappeared from disk
    await materialStorage.delete(storageKey);
    expect(await materialStorage.exists(storageKey)).toBe(false);

    const deleteRes = await request(app)
      .delete(`/api/materials/${materialId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', cookie);

    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body).toEqual({ message: 'Material deleted' });
    expect(await Material.findById(materialId)).toBeNull();
  });

  it('preserves the MongoDB record and returns a controlled 500 error on filesystem deletion failure', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    const cookie = await registerUserCookie(app, 'fs-error');
    const { materialId, storageKey } = await uploadSampleMaterial(
      app,
      cookie,
      createdStorageKeys,
      'fs-error.pdf',
    );

    vi.spyOn(materialStorage, 'delete').mockRejectedValueOnce(
      Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' }),
    );

    const deleteRes = await request(app)
      .delete(`/api/materials/${materialId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', cookie);

    expect(deleteRes.status).toBe(500);
    expect(deleteRes.body).toEqual({ error: 'Internal server error' });
    expect(await Material.findById(materialId)).not.toBeNull();
    expect(await materialStorage.exists(storageKey)).toBe(true);
  });

  it('returns 500 if MongoDB deletion fails after disk deletion, then cleans up stale record on retry', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    const cookie = await registerUserCookie(app, 'retry-delete');
    const { materialId, storageKey } = await uploadSampleMaterial(
      app,
      cookie,
      createdStorageKeys,
      'retry-delete.pdf',
    );

    vi.spyOn(Material, 'deleteOne').mockRejectedValueOnce(
      new Error('Simulated MongoDB delete failure'),
    );

    const firstRes = await request(app)
      .delete(`/api/materials/${materialId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', cookie);

    expect(firstRes.status).toBe(500);
    expect(firstRes.body).toEqual({ error: 'Internal server error' });
    expect(await materialStorage.exists(storageKey)).toBe(false);
    expect(await Material.findById(materialId)).not.toBeNull();

    const retryRes = await request(app)
      .delete(`/api/materials/${materialId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', cookie);

    expect(retryRes.status).toBe(200);
    expect(retryRes.body).toEqual({ message: 'Material deleted' });
    expect(await Material.findById(materialId)).toBeNull();
    expect(await materialStorage.exists(storageKey)).toBe(false);
  });
});
