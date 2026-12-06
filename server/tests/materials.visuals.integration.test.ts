import { resolve } from 'node:path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import sharp from 'sharp';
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
import { ConceptRelationship } from '../src/models/conceptRelationship.model.js';
import { Material } from '../src/models/material.model.js';
import { MaterialPage } from '../src/models/materialPage.model.js';
import { MaterialStructuringJob } from '../src/models/materialStructuringJob.model.js';
import { MaterialVisualAsset } from '../src/models/materialVisualAsset.model.js';
import {
  MaterialVisualOccurrence,
  buildOccurrenceBboxKey,
} from '../src/models/materialVisualOccurrence.model.js';
import { Subtopic } from '../src/models/subtopic.model.js';
import { Topic } from '../src/models/topic.model.js';
import { User } from '../src/models/user.model.js';
import {
  migrateVisualOccurrenceIdentity,
  runVisualOccurrenceMigrationCli,
} from '../src/migrations/migrateVisualOccurrenceIdentity.js';
import {
  PdfVisualExtractionService,
  pdfVisualExtractionService,
} from '../src/services/extraction/pdfVisualExtraction.service.js';
import type { PdfVisualDetectorInterface } from '../src/services/extraction/visualExtraction.types.js';
import { materialStorage } from '../src/services/storage/localFileStorage.service.js';
import { visualAssetStorage } from '../src/services/storage/localVisualAssetStorage.service.js';
import { buildSyntheticVisualPdf } from './helpers/visualPdfFixture.js';

dotenv.config({ path: resolve(process.cwd(), '.env') });

const REQUIRED_TEST_DB = 'gaptera_test';
const TEST_EMAIL_PREFIX = 'phase5c2-';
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

async function registerUser(
  app: ReturnType<typeof createApp>,
  tag: string,
): Promise<{ cookie: string; userId: string }> {
  const res = await request(app)
    .post('/api/auth/register')
    .set('Origin', VALID_ORIGIN)
    .send({
      name: 'Visual Test User',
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

async function uploadAndProcessVisualPdf(
  app: ReturnType<typeof createApp>,
  cookie: string,
  pdfBuffer: Buffer,
  filename: string,
  createdPdfKeys: string[],
): Promise<{ materialId: string; pdfStorageKey: string }> {
  const uploadRes = await request(app)
    .post('/api/materials')
    .set('Origin', VALID_ORIGIN)
    .set('Cookie', cookie)
    .attach('file', pdfBuffer, {
      filename,
      contentType: 'application/pdf',
    });

  expect(uploadRes.status).toBe(201);
  const materialId = uploadRes.body.material.id as string;
  const mat = await Material.findById(materialId);
  expect(mat).not.toBeNull();
  createdPdfKeys.push(mat!.storageKey);

  const procRes = await request(app)
    .post(`/api/materials/${materialId}/process`)
    .set('Origin', VALID_ORIGIN)
    .set('Cookie', cookie);
  expect(procRes.status).toBe(200);
  expect(procRes.body.material.status).toBe('ready');

  return { materialId, pdfStorageKey: mat!.storageKey };
}

describe('Materials visual extraction & storage real-MongoDB integration', () => {
  const app = createApp();
  const createdPdfKeys: string[] = [];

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
        `Refusing to run visual integration tests against database "${mongoose.connection.name}".`,
      );
    }

    await Promise.all([
      User.syncIndexes(),
      Material.syncIndexes(),
      MaterialPage.syncIndexes(),
      MaterialVisualAsset.syncIndexes(),
      MaterialVisualOccurrence.syncIndexes(),
    ]);
  });

  afterEach(async () => {
    vi.restoreAllMocks();

    for (const key of createdPdfKeys.splice(0)) {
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

  it('stores deduplicated visual assets once, preserves distinct multi-page occurrences, enforces owner-only HTTP reads, is idempotent, and isolates DELETE cleanup', async () => {
    const owner = await registerUser(app, 'owner');
    const other = await registerUser(app, 'other');

    const pdfA = buildSyntheticVisualPdf([
      {
        kind: 'embedded_image',
        caption: 'Figure 1: Synaptic Plasticity',
        imgWidth: 80,
        imgHeight: 60,
        rgbFill: [30, 90, 200],
        drawBox: [80, 460, 200, 140],
      },
      {
        kind: 'vector_diagram',
        caption: 'Diagram 2: Retrieval Loop',
        bodyText: 'Vector flow diagram',
      },
      {
        kind: 'embedded_image',
        caption: 'Figure 3: Synaptic Plasticity Revisited',
        imgWidth: 80,
        imgHeight: 60,
        rgbFill: [30, 90, 200],
        drawBox: [260, 220, 200, 140],
      },
      {
        kind: 'text_only',
        lines: ['Pure prose explanation page.'],
      },
    ]);

    const pdfB = buildSyntheticVisualPdf([
      {
        kind: 'embedded_image',
        caption: 'Figure 1: Unrelated Other PDF Visual',
        imgWidth: 72,
        imgHeight: 48,
        rgbFill: [180, 50, 40],
      },
    ]);

    const matA = await uploadAndProcessVisualPdf(
      app,
      owner.cookie,
      pdfA,
      'owner-visuals.pdf',
      createdPdfKeys,
    );
    const matB = await uploadAndProcessVisualPdf(
      app,
      other.cookie,
      pdfB,
      'other-visuals.pdf',
      createdPdfKeys,
    );

    // Extract visuals for both materials cleanly
    const reportA1 = await pdfVisualExtractionService.extractMaterialVisuals(
      owner.userId,
      matA.materialId,
    );
    expect(reportA1.status).toBe('ready');
    expect(reportA1.reusedExisting).toBe(false);
    expect(reportA1.assetsCreated).toBe(2);
    expect(reportA1.filesDeduplicated).toBe(1);
    expect(reportA1.occurrencesCreated).toBe(3);

    const reportB = await pdfVisualExtractionService.extractMaterialVisuals(
      other.userId,
      matB.materialId,
    );
    expect(reportB.assetsCreated).toBeGreaterThanOrEqual(1);
    expect(reportB.occurrencesCreated).toBeGreaterThanOrEqual(1);

    // Idempotent fast-path second extraction for A reuses existing DB docs & files
    const reportA2 = await pdfVisualExtractionService.extractMaterialVisuals(
      owner.userId,
      matA.materialId,
    );
    expect(reportA2.reusedExisting).toBe(true);
    expect(reportA2.assetsCreated).toBe(0);
    expect(reportA2.assetsReused).toBe(reportA1.assetsCreated);
    expect(reportA2.occurrencesCreated).toBe(0);
    expect(reportA2.occurrencesReused).toBe(reportA1.occurrencesCreated);

    // Idempotent non-fast-path rerun (simulating partial state recovery) creates 0 duplicates
    await Material.updateOne(
      { _id: matA.materialId },
      { $set: { visualExtractionStatus: 'partial' } },
    );
    const reportA3 = await pdfVisualExtractionService.extractMaterialVisuals(
      owner.userId,
      matA.materialId,
    );
    expect(reportA3.reusedExisting).toBe(false);
    expect(reportA3.assetsCreated).toBe(0);
    expect(reportA3.assetsReused).toBe(reportA1.assetsCreated);
    expect(reportA3.filesDeduplicated).toBe(1);
    expect(reportA3.occurrencesCreated).toBe(0);
    expect(reportA3.occurrencesReused).toBe(reportA1.occurrencesCreated);

    // Verify DB linkage, deduplication, and disk files
    const dbAssetsA = await MaterialVisualAsset.find({
      materialId: matA.materialId,
    }).sort({ createdAt: 1 });
    const dbOccurrencesA = await MaterialVisualOccurrence.find({
      materialId: matA.materialId,
    }).sort({ pageNumber: 1, createdAt: 1 });

    expect(dbAssetsA).toHaveLength(2);
    expect(dbOccurrencesA).toHaveLength(3);

    for (const asset of dbAssetsA) {
      expect(String(asset.userId)).toBe(owner.userId);
      expect(await visualAssetStorage.exists(asset.storageKey)).toBe(true);
    }

    const assetIdsA = new Set(dbAssetsA.map((a) => String(a._id)));
    for (const occ of dbOccurrencesA) {
      expect(String(occ.userId)).toBe(owner.userId);
      expect(assetIdsA.has(String(occ.materialVisualAssetId))).toBe(true);
      expect(occ.materialPageId).not.toBeNull();
      const linkedPage = await MaterialPage.findById(occ.materialPageId);
      expect(linkedPage).not.toBeNull();
      expect(linkedPage!.pageNumber).toBe(occ.pageNumber);
    }

    // Shared embedded raster image (pages 1 & 3) has 1 physical asset and 2 distinct occurrences
    const occsByAssetId = new Map<string, typeof dbOccurrencesA>();
    for (const occ of dbOccurrencesA) {
      const key = String(occ.materialVisualAssetId);
      const group = occsByAssetId.get(key) ?? [];
      group.push(occ);
      occsByAssetId.set(key, group);
    }
    const repeatedGroup = [...occsByAssetId.values()].find(
      (group) => group.length === 2,
    );
    expect(repeatedGroup).toBeDefined();
    expect(repeatedGroup![0].pageNumber).toBe(1);
    expect(repeatedGroup![1].pageNumber).toBe(3);
    expect(String(repeatedGroup![0].materialPageId)).not.toBe(
      String(repeatedGroup![1].materialPageId),
    );
    expect(repeatedGroup![0].bbox).not.toBeNull();
    expect(repeatedGroup![1].bbox).not.toBeNull();
    expect(repeatedGroup![0].bbox!.x).not.toBe(repeatedGroup![1].bbox!.x);
    expect(repeatedGroup![0].bbox!.y).not.toBe(repeatedGroup![1].bbox!.y);
    expect(repeatedGroup![0].nearbyCaption).toContain('Synaptic Plasticity');
    expect(repeatedGroup![1].nearbyCaption).toContain('Revisited');

    // Live HTTP GET /api/materials/:id/visuals (owner passes, omits private keys)
    const listRes = await request(app)
      .get(`/api/materials/${matA.materialId}/visuals`)
      .set('Cookie', owner.cookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.visualExtractionStatus).toBe('ready');
    expect(listRes.body.visualAssetCount).toBe(2);
    expect(listRes.body.occurrenceCount).toBe(3);
    expect(listRes.body.assets).toHaveLength(2);
    expect(listRes.body.occurrences).toHaveLength(3);

    expect(listRes.body.assets[0].storageKey).toBeUndefined();
    expect(listRes.body.assets[0].userId).toBeUndefined();
    expect(listRes.body.assets[0].__v).toBeUndefined();
    expect(listRes.body.assets[0].occurrences).toHaveLength(2);
    expect(listRes.body.assets[0].occurrences[0].extractionMethods).toEqual([
      'unpdf_extract_images',
    ]);
    expect(listRes.body.assets[0].occurrences[0].userId).toBeUndefined();
    expect(listRes.body.assets[0].occurrences[0].bboxKey).toBeUndefined();
    expect(listRes.body.assets[0].occurrences[0].__v).toBeUndefined();
    expect(listRes.body.occurrences.map((o: { pageNumber: number }) => o.pageNumber)).toEqual([
      1, 2, 3,
    ]);

    // Live HTTP GET /api/materials/:id/visuals/:visualId/image streams PNG securely
    const firstVisualId = listRes.body.assets[0].id as string;
    const imgRes = await request(app)
      .get(`/api/materials/${matA.materialId}/visuals/${firstVisualId}/image`)
      .set('Cookie', owner.cookie);
    expect(imgRes.status).toBe(200);
    expect(imgRes.headers['content-type']).toContain('image/png');
    expect(imgRes.headers['x-content-type-options']).toBe('nosniff');
    expect(imgRes.headers['cache-control']).toContain('private');

    // Cross-owner isolation (other user gets 404 on listing and image)
    const otherListRes = await request(app)
      .get(`/api/materials/${matA.materialId}/visuals`)
      .set('Cookie', other.cookie);
    const otherImgRes = await request(app)
      .get(`/api/materials/${matA.materialId}/visuals/${firstVisualId}/image`)
      .set('Cookie', other.cookie);
    expect(otherListRes.status).toBe(404);
    expect(otherImgRes.status).toBe(404);

    // Delete material A -> deletes A's occurrences, asset docs & files, leaves B's visuals intact
    const dbAssetsB = await MaterialVisualAsset.find({
      materialId: matB.materialId,
    });
    const dbOccurrencesB = await MaterialVisualOccurrence.find({
      materialId: matB.materialId,
    });
    const delARes = await request(app)
      .delete(`/api/materials/${matA.materialId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie);
    expect(delARes.status).toBe(200);

    expect(
      await MaterialVisualAsset.countDocuments({ materialId: matA.materialId }),
    ).toBe(0);
    expect(
      await MaterialVisualOccurrence.countDocuments({
        materialId: matA.materialId,
      }),
    ).toBe(0);
    for (const deletedAsset of dbAssetsA) {
      expect(await visualAssetStorage.exists(deletedAsset.storageKey)).toBe(false);
    }

    // Material B's visual docs, occurrences & disk files must remain completely untouched
    expect(
      await MaterialVisualAsset.countDocuments({ materialId: matB.materialId }),
    ).toBe(dbAssetsB.length);
    expect(
      await MaterialVisualOccurrence.countDocuments({
        materialId: matB.materialId,
      }),
    ).toBe(dbOccurrencesB.length);
    for (const intactAsset of dbAssetsB) {
      expect(await visualAssetStorage.exists(intactAsset.storageKey)).toBe(true);
    }
  }, 45_000);

  it('deduplicates cross-method same-page detections into one occurrence with provenance while preserving distinct same-page bounding boxes and DB unique index constraints', async () => {
    const owner = await registerUser(app, 'crossmethod');
    const pdf = buildSyntheticVisualPdf([
      { kind: 'text_only', lines: ['Synthetic PDF for cross-method visual check'] },
    ]);
    const mat = await uploadAndProcessVisualPdf(
      app,
      owner.cookie,
      pdf,
      'cross-method.pdf',
      createdPdfKeys,
    );

    const pngBuffer = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 25, g: 130, b: 90 } },
    })
      .png()
      .toBuffer();
    const contentHash = 'f'.repeat(64);

    const crossMethodDetector: PdfVisualDetectorInterface = {
      detectFromPdfBytes: async () => ({
        totalPdfPages: 1,
        inspectedPages: 1,
        failedPages: [],
        limitReached: false,
        warnings: [],
        pageResults: [
          {
            pageNumber: 1,
            skippedDueToLimit: 0,
            warnings: [],
            candidates: [
              {
                assetType: 'vector_region',
                extractionMethod: 'pdf_vector_cluster_crop',
                mimeType: 'image/png',
                buffer: pngBuffer,
                width: 64,
                height: 64,
                sizeBytes: pngBuffer.length,
                contentHash,
                bbox: { x: 0.1, y: 0.2, width: 0.3, height: 0.25 },
                nearbyCaption: null,
              },
              {
                assetType: 'embedded_image',
                extractionMethod: 'unpdf_extract_images',
                mimeType: 'image/png',
                buffer: pngBuffer,
                width: 64,
                height: 64,
                sizeBytes: pngBuffer.length,
                contentHash,
                bbox: { x: 0.1004, y: 0.1997, width: 0.3002, height: 0.2498 },
                nearbyCaption: 'Figure 1: Cross-Method Region',
              },
              {
                assetType: 'embedded_image',
                extractionMethod: 'unpdf_extract_images',
                mimeType: 'image/png',
                buffer: pngBuffer,
                width: 64,
                height: 64,
                sizeBytes: pngBuffer.length,
                contentHash,
                bbox: { x: 0.55, y: 0.2, width: 0.3, height: 0.25 },
                nearbyCaption: 'Figure 2: Separate Box Same Page',
              },
            ],
          },
        ],
      }),
    };

    const customService = new PdfVisualExtractionService(
      materialStorage,
      visualAssetStorage,
      crossMethodDetector,
    );

    const firstReport = await customService.extractMaterialVisuals(
      owner.userId,
      mat.materialId,
    );
    expect(firstReport.assetsCreated).toBe(1);
    expect(firstReport.filesDeduplicated).toBe(2);
    expect(firstReport.occurrencesCreated).toBe(2);
    expect(firstReport.occurrencesDeduplicated).toBe(1);

    const dbAssets = await MaterialVisualAsset.find({ materialId: mat.materialId });
    const dbOccurrences = await MaterialVisualOccurrence.find({
      materialId: mat.materialId,
    }).sort({ createdAt: 1 });
    expect(dbAssets).toHaveLength(1);
    expect(dbOccurrences).toHaveLength(2);
    expect(await visualAssetStorage.exists(dbAssets[0].storageKey)).toBe(true);

    const mergedOcc = dbOccurrences.find(
      (o) => o.nearbyCaption === 'Figure 1: Cross-Method Region',
    )!;
    const secondOcc = dbOccurrences.find(
      (o) => o.nearbyCaption === 'Figure 2: Separate Box Same Page',
    )!;
    expect(mergedOcc).toBeDefined();
    expect(secondOcc).toBeDefined();
    expect(mergedOcc.extractionMethod).toBe('unpdf_extract_images');
    expect(mergedOcc.extractionMethods).toEqual([
      'unpdf_extract_images',
      'pdf_vector_cluster_crop',
    ]);
    expect(secondOcc.extractionMethods).toEqual(['unpdf_extract_images']);

    // Verify MongoDB unique index itself blocks duplicate occurrence with different extractionMethod
    await expect(
      MaterialVisualOccurrence.create({
        materialVisualAssetId: mergedOcc.materialVisualAssetId,
        materialId: mergedOcc.materialId,
        userId: mergedOcc.userId,
        pageNumber: mergedOcc.pageNumber,
        materialPageId: mergedOcc.materialPageId,
        assetType: 'rendered_region',
        bbox: mergedOcc.bbox,
        bboxKey: buildOccurrenceBboxKey(mergedOcc.bbox),
        extractionMethod: 'pdf_page_region_render',
        extractionMethods: ['pdf_page_region_render'],
        nearbyCaption: null,
      }),
    ).rejects.toMatchObject({ code: 11000 });

    // Idempotent partial-state rerun creates 0 new assets or occurrences
    await Material.updateOne(
      { _id: mat.materialId },
      { $set: { visualExtractionStatus: 'partial' } },
    );
    const rerunReport = await customService.extractMaterialVisuals(
      owner.userId,
      mat.materialId,
    );
    expect(rerunReport.assetsCreated).toBe(0);
    expect(rerunReport.occurrencesCreated).toBe(0);
    expect(rerunReport.occurrencesReused).toBe(2);
    expect(rerunReport.occurrencesDeduplicated).toBe(1);
    expect(
      await MaterialVisualOccurrence.countDocuments({ materialId: mat.materialId }),
    ).toBe(2);

    // Public API reflects merged provenance without leaking private fields
    const listRes = await request(app)
      .get(`/api/materials/${mat.materialId}/visuals`)
      .set('Cookie', owner.cookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.visualAssetCount).toBe(1);
    expect(listRes.body.occurrenceCount).toBe(2);
    expect(listRes.body.occurrences[0].extractionMethods).toEqual([
      'unpdf_extract_images',
      'pdf_vector_cluster_crop',
    ]);
    expect(listRes.body.occurrences[0].bboxKey).toBeUndefined();
    expect(listRes.body.occurrences[0].userId).toBeUndefined();

    // Delete material removes assets, occurrences, and files
    const delRes = await request(app)
      .delete(`/api/materials/${mat.materialId}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', owner.cookie);
    expect(delRes.status).toBe(200);
    expect(
      await MaterialVisualOccurrence.countDocuments({ materialId: mat.materialId }),
    ).toBe(0);
    expect(
      await MaterialVisualAsset.countDocuments({ materialId: mat.materialId }),
    ).toBe(0);
    expect(await visualAssetStorage.exists(dbAssets[0].storageKey)).toBe(false);
  }, 30_000);

  it('migrates legacy 5-key occurrence index and cross-method duplicates safely, preserves captions/provenance and physical assets, and is idempotent on rerun', async () => {
    const owner = await registerUser(app, 'migrate');
    const pdf = buildSyntheticVisualPdf([
      {
        kind: 'embedded_image',
        caption: 'Figure 1: Legacy Asset',
        imgWidth: 80,
        imgHeight: 60,
        rgbFill: [45, 95, 185],
      },
    ]);
    const mat = await uploadAndProcessVisualPdf(
      app,
      owner.cookie,
      pdf,
      'legacy-migration.pdf',
      createdPdfKeys,
    );

    const initialReport = await pdfVisualExtractionService.extractMaterialVisuals(
      owner.userId,
      mat.materialId,
    );
    expect(initialReport.assetsCreated).toBe(1);

    const asset = await MaterialVisualAsset.findOne({ materialId: mat.materialId });
    const page = await MaterialPage.findOne({
      materialId: mat.materialId,
      pageNumber: 1,
    });
    expect(asset).not.toBeNull();
    expect(page).not.toBeNull();
    expect(await visualAssetStorage.exists(asset!.storageKey)).toBe(true);

    // Simulate pre-migration DB state: legacy 5-key unique index + cross-method 4-decimal docs
    const rawCollection = mongoose.connection.db!.collection(
      'material_visual_occurrences',
    );
    await rawCollection.deleteMany({ materialId: asset!.materialId });

    const currentIndexes = await rawCollection.indexes();
    for (const idx of currentIndexes) {
      if (
        idx.name &&
        idx.name !== '_id_' &&
        idx.key &&
        'bboxKey' in idx.key &&
        !('extractionMethod' in idx.key)
      ) {
        await rawCollection.dropIndex(idx.name);
      }
    }

    await rawCollection.createIndex(
      {
        materialId: 1,
        materialVisualAssetId: 1,
        pageNumber: 1,
        bboxKey: 1,
        extractionMethod: 1,
      },
      { unique: true },
    );

    const now = new Date();
    await rawCollection.insertMany([
      {
        materialVisualAssetId: asset!._id,
        materialId: asset!.materialId,
        userId: asset!.userId,
        pageNumber: 1,
        materialPageId: page!._id,
        assetType: 'vector_region',
        bbox: { x: 0.1004, y: 0.2003, width: 0.3002, height: 0.2498 },
        bboxKey: '0.1004,0.2003,0.3002,0.2498',
        extractionMethod: 'pdf_vector_cluster_crop',
        nearbyCaption: 'Preserved legacy caption',
        createdAt: now,
        updatedAt: now,
      },
      {
        materialVisualAssetId: asset!._id,
        materialId: asset!.materialId,
        userId: asset!.userId,
        pageNumber: 1,
        materialPageId: page!._id,
        assetType: 'embedded_image',
        bbox: { x: 0.1, y: 0.2, width: 0.3, height: 0.25 },
        bboxKey: '0.1000,0.2000,0.3000,0.2500',
        extractionMethod: 'unpdf_extract_images',
        nearbyCaption: null,
        createdAt: new Date(now.getTime() + 10),
        updatedAt: new Date(now.getTime() + 10),
      },
      {
        materialVisualAssetId: asset!._id,
        materialId: asset!.materialId,
        userId: asset!.userId,
        pageNumber: 1,
        materialPageId: page!._id,
        assetType: 'embedded_image',
        bbox: { x: 0.55, y: 0.2, width: 0.3, height: 0.25 },
        bboxKey: '0.5500,0.2000,0.3000,0.2500',
        extractionMethod: 'unpdf_extract_images',
        nearbyCaption: 'Second region',
        createdAt: new Date(now.getTime() + 20),
        updatedAt: new Date(now.getTime() + 20),
      },
    ]);

    // Simulate a crash right before duplicate deletion: survivor MUST already hold merged provenance & caption
    const deleteManySpy = vi
      .spyOn(Object.getPrototypeOf(rawCollection), 'deleteMany')
      .mockRejectedValueOnce(new Error('Simulated crash before deleteMany'));

    await expect(migrateVisualOccurrenceIdentity()).rejects.toThrow(
      'Simulated crash before deleteMany',
    );
    deleteManySpy.mockRestore();

    const docsAfterCrash = await rawCollection
      .find({ materialId: asset!.materialId })
      .sort({ createdAt: 1 })
      .toArray();
    expect(docsAfterCrash).toHaveLength(3);
    expect(docsAfterCrash[0].extractionMethod).toBe('unpdf_extract_images');
    expect(docsAfterCrash[0].assetType).toBe('embedded_image');
    expect(docsAfterCrash[0].extractionMethods).toEqual([
      'unpdf_extract_images',
      'pdf_vector_cluster_crop',
    ]);
    expect(docsAfterCrash[0].nearbyCaption).toBe('Preserved legacy caption');

    // Rerunning migration after crash finishes consolidation & index sync cleanly with zero data loss
    const recoveryMigration = await migrateVisualOccurrenceIdentity();
    expect(recoveryMigration.collectionExisted).toBe(true);
    expect(recoveryMigration.droppedIndexes).toEqual([]);
    expect(recoveryMigration.groupsConsolidated).toBe(1);
    expect(recoveryMigration.duplicateDocsRemoved).toBe(1);
    expect(recoveryMigration.docsNormalized).toBe(1);

    const postIndexes = await rawCollection.indexes();
    const hasLegacyIndex = postIndexes.some(
      (idx) =>
        idx.key &&
        'bboxKey' in idx.key &&
        'extractionMethod' in idx.key,
    );
    const hasNewUniqueIndex = postIndexes.some(
      (idx) =>
        idx.unique === true &&
        idx.key &&
        idx.key.materialId === 1 &&
        idx.key.materialVisualAssetId === 1 &&
        idx.key.pageNumber === 1 &&
        idx.key.bboxKey === 1 &&
        !('extractionMethod' in idx.key),
    );
    expect(hasLegacyIndex).toBe(false);
    expect(hasNewUniqueIndex).toBe(true);

    const migratedDocs = await MaterialVisualOccurrence.find({
      materialId: mat.materialId,
    }).sort({ createdAt: 1 });
    expect(migratedDocs).toHaveLength(2);
    expect(migratedDocs[0].extractionMethod).toBe('unpdf_extract_images');
    expect(migratedDocs[0].assetType).toBe('embedded_image');
    expect(migratedDocs[0].extractionMethods).toEqual([
      'unpdf_extract_images',
      'pdf_vector_cluster_crop',
    ]);
    expect(migratedDocs[0].nearbyCaption).toBe('Preserved legacy caption');
    expect(migratedDocs[0].bboxKey).toBe('0.100,0.200,0.300,0.250');

    expect(migratedDocs[1].bboxKey).toBe('0.550,0.200,0.300,0.250');
    expect(migratedDocs[1].extractionMethods).toEqual(['unpdf_extract_images']);
    expect(migratedDocs[1].nearbyCaption).toBe('Second region');

    // Physical asset record & file on disk must remain untouched
    expect(
      await MaterialVisualAsset.countDocuments({ materialId: mat.materialId }),
    ).toBe(1);
    expect(await visualAssetStorage.exists(asset!.storageKey)).toBe(true);

    // Rerunning migration is a strict no-op
    const secondMigration = await migrateVisualOccurrenceIdentity();
    expect(secondMigration.droppedIndexes).toEqual([]);
    expect(secondMigration.groupsConsolidated).toBe(0);
    expect(secondMigration.duplicateDocsRemoved).toBe(0);
    expect(secondMigration.docsNormalized).toBe(0);
  }, 30_000);

  it('connects with autoIndex disabled in the CLI runner so legacy exact-bboxKey duplicates do not trigger early E11000 index errors', async () => {
    const owner = await registerUser(app, 'cli-autoindex');
    const pdf = buildSyntheticVisualPdf([
      {
        kind: 'embedded_image',
        caption: 'Figure 1: CLI AutoIndex Check',
        imgWidth: 80,
        imgHeight: 60,
        rgbFill: [60, 120, 210],
      },
    ]);
    const mat = await uploadAndProcessVisualPdf(
      app,
      owner.cookie,
      pdf,
      'cli-autoindex.pdf',
      createdPdfKeys,
    );

    await pdfVisualExtractionService.extractMaterialVisuals(
      owner.userId,
      mat.materialId,
    );
    const asset = await MaterialVisualAsset.findOne({ materialId: mat.materialId });
    const page = await MaterialPage.findOne({
      materialId: mat.materialId,
      pageNumber: 1,
    });
    expect(asset).not.toBeNull();
    expect(page).not.toBeNull();

    // Put DB into legacy state with two cross-method docs sharing the EXACT same 3-decimal bboxKey
    const rawCollection = mongoose.connection.db!.collection(
      'material_visual_occurrences',
    );
    await rawCollection.deleteMany({ materialId: asset!.materialId });
    const currentIndexes = await rawCollection.indexes();
    for (const idx of currentIndexes) {
      if (
        idx.name &&
        idx.name !== '_id_' &&
        idx.key &&
        'bboxKey' in idx.key &&
        !('extractionMethod' in idx.key)
      ) {
        await rawCollection.dropIndex(idx.name);
      }
    }
    await rawCollection.createIndex(
      {
        materialId: 1,
        materialVisualAssetId: 1,
        pageNumber: 1,
        bboxKey: 1,
        extractionMethod: 1,
      },
      { unique: true },
    );

    const now = new Date();
    await rawCollection.insertMany([
      {
        materialVisualAssetId: asset!._id,
        materialId: asset!.materialId,
        userId: asset!.userId,
        pageNumber: 1,
        materialPageId: page!._id,
        assetType: 'vector_region',
        bbox: { x: 0.1, y: 0.2, width: 0.3, height: 0.25 },
        bboxKey: '0.100,0.200,0.300,0.250',
        extractionMethod: 'pdf_vector_cluster_crop',
        nearbyCaption: 'Preserved across CLI connect',
        createdAt: now,
        updatedAt: now,
      },
      {
        materialVisualAssetId: asset!._id,
        materialId: asset!.materialId,
        userId: asset!.userId,
        pageNumber: 1,
        materialPageId: page!._id,
        assetType: 'embedded_image',
        bbox: { x: 0.1, y: 0.2, width: 0.3, height: 0.25 },
        bboxKey: '0.100,0.200,0.300,0.250',
        extractionMethod: 'unpdf_extract_images',
        nearbyCaption: null,
        createdAt: new Date(now.getTime() + 10),
        updatedAt: new Date(now.getTime() + 10),
      },
    ]);

    const uri = (process.env.MONGODB_TEST_URI || process.env.MONGODB_URI)!;
    const indexErrors: unknown[] = [];
    const onIndexEvent = (err?: unknown) => {
      if (err) {
        indexErrors.push(err);
      }
    };
    MaterialVisualOccurrence.on('index', onIndexEvent);

    try {
      await disconnectDatabase();
      const cliReport = await runVisualOccurrenceMigrationCli({
        uri,
        dbName: REQUIRED_TEST_DB,
      });

      expect(indexErrors).toEqual([]);
      expect(cliReport.droppedIndexes).toHaveLength(1);
      expect(cliReport.groupsConsolidated).toBe(1);
      expect(cliReport.duplicateDocsRemoved).toBe(1);
    } finally {
      MaterialVisualOccurrence.off('index', onIndexEvent);
      await connectDatabase({ uri, dbName: REQUIRED_TEST_DB });
    }

    const surviving = await MaterialVisualOccurrence.find({
      materialId: mat.materialId,
    });
    expect(surviving).toHaveLength(1);
    expect(surviving[0].extractionMethod).toBe('unpdf_extract_images');
    expect(surviving[0].extractionMethods).toEqual([
      'unpdf_extract_images',
      'pdf_vector_cluster_crop',
    ]);
    expect(surviving[0].nearbyCaption).toBe('Preserved across CLI connect');
    expect(await visualAssetStorage.exists(asset!.storageKey)).toBe(true);
  }, 45_000);
});
