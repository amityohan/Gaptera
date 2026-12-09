import { Readable } from 'node:stream';
import type { HydratedDocument } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import * as databaseConfig from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { AiUsageRecord } from '../src/models/aiUsageRecord.model.js';
import { Concept } from '../src/models/concept.model.js';
import { ConceptProgress } from '../src/models/conceptProgress.model.js';
import { ConceptRelationship } from '../src/models/conceptRelationship.model.js';
import { GenerationBudgetLedger } from '../src/models/generationBudgetLedger.model.js';
import { LearningSession } from '../src/models/learningSession.model.js';
import { Material, type IMaterial } from '../src/models/material.model.js';
import { MaterialPage } from '../src/models/materialPage.model.js';
import { MaterialStructuringJob } from '../src/models/materialStructuringJob.model.js';
import { MaterialVisualAsset } from '../src/models/materialVisualAsset.model.js';
import { MaterialVisualOccurrence } from '../src/models/materialVisualOccurrence.model.js';
import { PalaceAssignment } from '../src/models/palaceAssignment.model.js';
import { PalaceRoomPreference } from '../src/models/palaceRoomPreference.model.js';
import { StructuringStageCache } from '../src/models/structuringStageCache.model.js';
import { Subtopic } from '../src/models/subtopic.model.js';
import { Topic } from '../src/models/topic.model.js';
import { VisualInterpretation } from '../src/models/visualInterpretation.model.js';
import { PdfExtractionError } from '../src/services/extraction/extraction.types.js';
import { pdfExtractionService } from '../src/services/extraction/pdfExtraction.service.js';
import {
  LocalFileStorageService,
  materialStorage,
} from '../src/services/storage/localFileStorage.service.js';
import { visualAssetStorage } from '../src/services/storage/localVisualAssetStorage.service.js';
import { AppError } from '../src/utils/appError.js';
import { signAuthToken } from '../src/utils/jwt.js';
import { logger } from '../src/utils/logger.js';

const USER_A_ID = '507f1f77bcf86cd799439011';
const USER_B_ID = '507f1f77bcf86cd799439022';
const MATERIAL_ID = '507f1f77bcf86cd799439099';
const VALID_ORIGIN = 'http://localhost:5173';
const SAMPLE_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

function makeAuthCookie(userId: string): string {
  return `${env.authCookieName}=${signAuthToken(userId)}`;
}

function makeMockMaterial(
  overrides: Partial<IMaterial> & { _id?: string } = {},
) {
  const now = new Date('2026-11-30T00:00:00.000Z');
  return {
    _id: overrides._id ?? MATERIAL_ID,
    userId: overrides.userId ?? USER_A_ID,
    originalFileName: overrides.originalFileName ?? 'lecture-notes.pdf',
    storageKey: overrides.storageKey ?? 'generated-key.pdf',
    mimeType: overrides.mimeType ?? 'application/pdf',
    sizeBytes: overrides.sizeBytes ?? SAMPLE_PDF.length,
    status: overrides.status ?? 'uploaded',
    pageCount: overrides.pageCount ?? null,
    pagesWithText: overrides.pagesWithText ?? null,
    characterCount: overrides.characterCount ?? null,
    hasExtractableText: overrides.hasExtractableText ?? null,
    extractedAt: overrides.extractedAt ?? null,
    processingErrorCode: overrides.processingErrorCode ?? null,
    structuringStatus: overrides.structuringStatus ?? 'idle',
    activeStructuringVersion: overrides.activeStructuringVersion ?? 0,
    nextStructuringVersion: overrides.nextStructuringVersion ?? 0,
    structuringErrorCode: overrides.structuringErrorCode ?? null,
    structuredAt: overrides.structuredAt ?? null,
    structuringStartedAt: overrides.structuringStartedAt ?? null,
    structuringLeaseExpiresAt: overrides.structuringLeaseExpiresAt ?? null,
    structuringJobId: overrides.structuringJobId ?? null,
    topicCount: overrides.topicCount ?? null,
    subtopicCount: overrides.subtopicCount ?? null,
    conceptCount: overrides.conceptCount ?? null,
    relationshipCount: overrides.relationshipCount ?? null,
    visualExtractionStatus: overrides.visualExtractionStatus ?? 'idle',
    visualAssetCount: overrides.visualAssetCount ?? null,
    visualExtractedAt: overrides.visualExtractedAt ?? null,
    visualExtractionErrorCode: overrides.visualExtractionErrorCode ?? null,
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
  } as unknown as HydratedDocument<IMaterial>;
}

function mockChildCollectionDeletes() {
  return {
    findVisualsSpy: vi.spyOn(MaterialVisualAsset, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([]),
    } as never),
    deleteVisualStorageSpy: vi
      .spyOn(visualAssetStorage, 'deleteMany')
      .mockResolvedValue(undefined),
    deleteVisualInterpretationsSpy: vi
      .spyOn(VisualInterpretation, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 } as never),
    deleteVisualOccurrencesSpy: vi
      .spyOn(MaterialVisualOccurrence, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 } as never),
    deleteVisualsSpy: vi
      .spyOn(MaterialVisualAsset, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 } as never),
    deleteUsageSpy: vi
      .spyOn(AiUsageRecord, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 } as never),
    deleteBudgetLedgersSpy: vi
      .spyOn(GenerationBudgetLedger, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 } as never),
    deleteLearningSessionsSpy: vi
      .spyOn(LearningSession, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 } as never),
    deleteConceptProgressSpy: vi
      .spyOn(ConceptProgress, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 } as never),
    deletePalaceAssignmentsSpy: vi
      .spyOn(PalaceAssignment, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 } as never),
    deletePalaceRoomPrefsSpy: vi
      .spyOn(PalaceRoomPreference, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 } as never),
    deleteStageCacheSpy: vi
      .spyOn(StructuringStageCache, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 } as never),
    deleteStructuringJobsSpy: vi
      .spyOn(MaterialStructuringJob, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 } as never),
    deleteRelationshipsSpy: vi
      .spyOn(ConceptRelationship, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 }),
    deleteConceptsSpy: vi
      .spyOn(Concept, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 }),
    deleteSubtopicsSpy: vi
      .spyOn(Subtopic, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 }),
    deleteTopicsSpy: vi
      .spyOn(Topic, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 }),
    deletePagesSpy: vi
      .spyOn(MaterialPage, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 2 }),
  };
}

describe('Material API (/api/materials)', () => {
  const app = createApp();
  const originalMaxSize = env.maxMaterialSizeBytes;

  beforeEach(() => {
    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(1);
    env.maxMaterialSizeBytes = originalMaxSize;
  });

  afterEach(() => {
    env.maxMaterialSizeBytes = originalMaxSize;
    vi.restoreAllMocks();
  });

  describe('Upload validation (POST /api/materials)', () => {
    it('uploads a valid PDF, uses server storageKey, and omits private fields from response', async () => {
      const saveSpy = vi
        .spyOn(materialStorage, 'saveFromTempFile')
        .mockResolvedValue(undefined);
      const createSpy = vi
        .spyOn(Material, 'create')
        .mockImplementation(async (doc: unknown) => {
          const input = doc as Record<string, unknown>;
          return makeMockMaterial({
            originalFileName: String(input.originalFileName),
            storageKey: String(input.storageKey),
            sizeBytes: Number(input.sizeBytes),
          }) as unknown as ReturnType<typeof Material.create>;
        });

      const response = await request(app)
        .post('/api/materials')
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID))
        .attach('file', SAMPLE_PDF, {
          filename: '../secret/notes.pdf',
          contentType: 'application/pdf',
        });

      expect(response.status).toBe(201);
      expect(saveSpy).toHaveBeenCalledOnce();
      const [, storageKeyArg] = saveSpy.mock.calls[0];
      expect(storageKeyArg).toMatch(/^[0-9a-f-]+\.pdf$/i);
      expect(storageKeyArg).not.toContain('notes');

      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER_A_ID,
          originalFileName: 'notes.pdf',
          mimeType: 'application/pdf',
          status: 'uploaded',
        }),
      );
      expect(response.body.material).toEqual({
        id: MATERIAL_ID,
        subjectId: null,
        representativePalaceTopicId: null,
        originalFileName: 'notes.pdf',
        mimeType: 'application/pdf',
        sizeBytes: SAMPLE_PDF.length,
        contentSha256: null,
        status: 'uploaded',
        pageCount: null,
        pagesWithText: null,
        characterCount: null,
        hasExtractableText: null,
        extractedAt: null,
        processingErrorCode: null,
        structuringStatus: 'idle',
        activeStructuringVersion: 0,
        structuringErrorCode: null,
        structuredAt: null,
        topicCount: null,
        subtopicCount: null,
        conceptCount: null,
        relationshipCount: null,
        visualExtractionStatus: 'idle',
        visualAssetCount: null,
        visualExtractedAt: null,
        visualExtractionErrorCode: null,
        createdAt: '2026-11-30T00:00:00.000Z',
        updatedAt: '2026-11-30T00:00:00.000Z',
      });
      expect(response.body.material.userId).toBeUndefined();
      expect(response.body.material.storageKey).toBeUndefined();
    });

    it('rejects missing file and wrong multipart field names', async () => {
      const missingRes = await request(app)
        .post('/api/materials')
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));

      expect(missingRes.status).toBe(400);
      expect(missingRes.body).toEqual({ error: 'A PDF file is required' });

      const wrongFieldRes = await request(app)
        .post('/api/materials')
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID))
        .attach('document', SAMPLE_PDF, {
          filename: 'notes.pdf',
          contentType: 'application/pdf',
        });

      expect(wrongFieldRes.status).toBe(400);
      expect(wrongFieldRes.body).toEqual({
        error: 'Upload a single PDF in the "file" field',
      });
    });

    it('rejects wrong extension, unsupported MIME type, and invalid PDF signature', async () => {
      const wrongExtRes = await request(app)
        .post('/api/materials')
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID))
        .attach('file', SAMPLE_PDF, {
          filename: 'notes.txt',
          contentType: 'application/pdf',
        });
      expect(wrongExtRes.status).toBe(400);

      const wrongMimeRes = await request(app)
        .post('/api/materials')
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID))
        .attach('file', SAMPLE_PDF, {
          filename: 'notes.pdf',
          contentType: 'text/plain',
        });
      expect(wrongMimeRes.status).toBe(400);

      const badSignatureRes = await request(app)
        .post('/api/materials')
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID))
        .attach('file', Buffer.from('NOT-A-PDF-FILE'), {
          filename: 'fake.pdf',
          contentType: 'application/pdf',
        });
      expect(badSignatureRes.status).toBe(400);
      expect(badSignatureRes.body).toEqual({
        error: 'File does not have a valid PDF signature',
      });
    });

    it('rejects files exceeding MAX_MATERIAL_SIZE_BYTES with HTTP 413', async () => {
      env.maxMaterialSizeBytes = 10;

      const response = await request(app)
        .post('/api/materials')
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID))
        .attach('file', SAMPLE_PDF, {
          filename: 'large.pdf',
          contentType: 'application/pdf',
        });

      expect(response.status).toBe(413);
      expect(response.body).toEqual({
        error: 'Uploaded file exceeds the maximum allowed size',
      });
    });
  });

  describe('Ownership, CRUD, and download', () => {
    it('lists materials scoped to the authenticated user sorted newest first', async () => {
      const sortMock = vi.fn().mockResolvedValue([makeMockMaterial()]);
      const findSpy = vi
        .spyOn(Material, 'find')
        .mockReturnValue({ sort: sortMock } as unknown as ReturnType<
          typeof Material.find
        >);

      const response = await request(app)
        .get('/api/materials')
        .set('Cookie', makeAuthCookie(USER_A_ID));

      expect(response.status).toBe(200);
      expect(findSpy).toHaveBeenCalledWith({ userId: USER_A_ID });
      expect(sortMock).toHaveBeenCalledWith({ createdAt: -1 });
      expect(response.body.materials).toHaveLength(1);
      expect(response.body.materials[0].storageKey).toBeUndefined();
    });

    it('allows owner to retrieve, download, and delete their material', async () => {
      const mockMat = makeMockMaterial();
      vi.spyOn(Material, 'findOne').mockResolvedValue(mockMat);
      vi.spyOn(materialStorage, 'openReadStream').mockResolvedValue(
        Readable.from(SAMPLE_PDF),
      );
      const deleteFileSpy = vi
        .spyOn(materialStorage, 'delete')
        .mockResolvedValue(undefined);
      const {
        deleteStructuringJobsSpy,
        deleteVisualOccurrencesSpy,
        deleteVisualsSpy,
        deleteRelationshipsSpy,
        deleteConceptsSpy,
        deleteSubtopicsSpy,
        deleteTopicsSpy,
        deletePagesSpy,
      } = mockChildCollectionDeletes();
      const deleteDbSpy = vi
        .spyOn(Material, 'deleteOne')
        .mockResolvedValue({ acknowledged: true, deletedCount: 1 });

      const getRes = await request(app)
        .get(`/api/materials/${MATERIAL_ID}`)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(getRes.status).toBe(200);
      expect(getRes.body.material.id).toBe(MATERIAL_ID);

      const dlRes = await request(app)
        .get(`/api/materials/${MATERIAL_ID}/download`)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(dlRes.status).toBe(200);
      expect(dlRes.headers['content-type']).toContain('application/pdf');
      expect(dlRes.headers['x-content-type-options']).toBe('nosniff');
      expect(dlRes.headers['content-disposition']).toContain(
        'filename="lecture-notes.pdf"',
      );
      expect(Buffer.from(dlRes.body)).toEqual(SAMPLE_PDF);

      const delRes = await request(app)
        .delete(`/api/materials/${MATERIAL_ID}`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(delRes.status).toBe(200);
      expect(deleteFileSpy).toHaveBeenCalledWith('generated-key.pdf');
      const scopeFilter = {
        materialId: MATERIAL_ID,
        userId: USER_A_ID,
      };
      expect(deleteStructuringJobsSpy).toHaveBeenCalledWith(scopeFilter);
      expect(deleteVisualOccurrencesSpy).toHaveBeenCalledWith(scopeFilter);
      expect(deleteVisualsSpy).toHaveBeenCalledWith(scopeFilter);
      expect(deleteRelationshipsSpy).toHaveBeenCalledWith(scopeFilter);
      expect(deleteConceptsSpy).toHaveBeenCalledWith(scopeFilter);
      expect(deleteSubtopicsSpy).toHaveBeenCalledWith(scopeFilter);
      expect(deleteTopicsSpy).toHaveBeenCalledWith(scopeFilter);
      expect(deletePagesSpy).toHaveBeenCalledWith(scopeFilter);
      expect(deleteDbSpy).toHaveBeenCalledWith({
        _id: MATERIAL_ID,
        userId: USER_A_ID,
      });
    });

    it('returns HTTP 404 when another user attempts to retrieve, download, or delete a material', async () => {
      const findOneSpy = vi
        .spyOn(Material, 'findOne')
        .mockResolvedValue(null);

      const getRes = await request(app)
        .get(`/api/materials/${MATERIAL_ID}`)
        .set('Cookie', makeAuthCookie(USER_B_ID));
      const dlRes = await request(app)
        .get(`/api/materials/${MATERIAL_ID}/download`)
        .set('Cookie', makeAuthCookie(USER_B_ID));
      const delRes = await request(app)
        .delete(`/api/materials/${MATERIAL_ID}`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_B_ID));

      expect(findOneSpy).toHaveBeenCalledWith({
        _id: MATERIAL_ID,
        userId: USER_B_ID,
      });
      expect(getRes.status).toBe(404);
      expect(dlRes.status).toBe(404);
      expect(delRes.status).toBe(404);
    });

    it('rejects unauthenticated requests with 401 and invalid origins with 403', async () => {
      const unauthList = await request(app).get('/api/materials');
      const unauthUpload = await request(app)
        .post('/api/materials')
        .set('Origin', VALID_ORIGIN);
      const badOriginDelete = await request(app)
        .delete(`/api/materials/${MATERIAL_ID}`)
        .set('Origin', 'http://evil.example.com')
        .set('Cookie', makeAuthCookie(USER_A_ID));

      expect(unauthList.status).toBe(401);
      expect(unauthUpload.status).toBe(401);
      expect(badOriginDelete.status).toBe(403);
    });
  });

  describe('Storage cleanup, error handling, and DB resilience', () => {
    it('rolls back stored file when database persistence fails', async () => {
      vi.spyOn(materialStorage, 'saveFromTempFile').mockResolvedValue(
        undefined,
      );
      const deleteSpy = vi
        .spyOn(materialStorage, 'delete')
        .mockResolvedValue(undefined);
      vi.spyOn(Material, 'create').mockRejectedValue(new Error('DB write error'));

      const response = await request(app)
        .post('/api/materials')
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID))
        .attach('file', SAMPLE_PDF, {
          filename: 'rollback.pdf',
          contentType: 'application/pdf',
        });

      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: 'Internal server error' });
      expect(deleteSpy).toHaveBeenCalledOnce();
    });

    it('handles storage failures and missing stored files gracefully', async () => {
      vi.spyOn(materialStorage, 'saveFromTempFile').mockRejectedValue(
        new Error('Disk full'),
      );

      const saveFailRes = await request(app)
        .post('/api/materials')
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID))
        .attach('file', SAMPLE_PDF, {
          filename: 'notes.pdf',
          contentType: 'application/pdf',
        });
      expect(saveFailRes.status).toBe(500);
      expect(saveFailRes.body).toEqual({ error: 'Internal server error' });

      vi.spyOn(Material, 'findOne').mockResolvedValue(makeMockMaterial());
      vi.spyOn(materialStorage, 'openReadStream').mockRejectedValue(
        new AppError(404, 'Material file not found'),
      );

      const missingFileRes = await request(app)
        .get(`/api/materials/${MATERIAL_ID}/download`)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(missingFileRes.status).toBe(404);
      expect(missingFileRes.body).toEqual({ error: 'Material file not found' });
    });

    it('rejects invalid material IDs with 400 and returns 503 when DB is down', async () => {
      const invalidIdRes = await request(app)
        .get('/api/materials/not-an-object-id')
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(invalidIdRes.status).toBe(400);
      expect(invalidIdRes.body).toEqual({ error: 'Invalid material ID' });

      vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(0);
      const dbDownRes = await request(app)
        .get('/api/materials')
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(dbDownRes.status).toBe(503);
      expect(dbDownRes.body).toEqual({ error: 'Database service unavailable' });
    });

    it('blocks path traversal attempts in LocalFileStorageService', async () => {
      const storage = new LocalFileStorageService(env.materialsStorageDir);
      await expect(
        storage.openReadStream('../../etc/passwd'),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid storage key',
      });
    });
  });

  describe('Deletion reliability', () => {
    it('deletes the MongoDB record when the stored PDF is already missing (ENOENT)', async () => {
      const missingKey = '00000000-0000-4000-8000-000000000000.pdf';
      vi.spyOn(Material, 'findOne').mockResolvedValue(
        makeMockMaterial({ storageKey: missingKey }),
      );
      mockChildCollectionDeletes();
      const deleteDbSpy = vi
        .spyOn(Material, 'deleteOne')
        .mockResolvedValue({ acknowledged: true, deletedCount: 1 });

      const response = await request(app)
        .delete(`/api/materials/${MATERIAL_ID}`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ message: 'Material deleted' });
      expect(deleteDbSpy).toHaveBeenCalledWith({
        _id: MATERIAL_ID,
        userId: USER_A_ID,
      });
    });

    it('preserves the MongoDB record and returns a controlled 500 error on filesystem permission/I/O error', async () => {
      vi.spyOn(logger, 'error').mockImplementation(() => {});
      vi.spyOn(Material, 'findOne').mockResolvedValue(makeMockMaterial());
      vi.spyOn(MaterialVisualAsset, 'find').mockReturnValue({
        select: vi.fn().mockResolvedValue([]),
      } as never);
      const ioError = Object.assign(
        new Error('EACCES: permission denied, unlink /private/secret/key.pdf'),
        { code: 'EACCES' },
      );
      vi.spyOn(materialStorage, 'delete').mockRejectedValue(ioError);
      const deletePagesSpy = vi.spyOn(MaterialPage, 'deleteMany');
      const deleteDbSpy = vi.spyOn(Material, 'deleteOne');

      const response = await request(app)
        .delete(`/api/materials/${MATERIAL_ID}`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));

      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: 'Internal server error' });
      expect(deletePagesSpy).not.toHaveBeenCalled();
      expect(deleteDbSpy).not.toHaveBeenCalled();
    });

    it('returns 500 when MongoDB deletion fails after storage deletion, and succeeds on retry', async () => {
      vi.spyOn(logger, 'error').mockImplementation(() => {});
      const storageKey = '00000000-0000-4000-8000-000000000001.pdf';
      vi.spyOn(Material, 'findOne').mockResolvedValue(
        makeMockMaterial({ storageKey }),
      );
      const deleteFileSpy = vi
        .spyOn(materialStorage, 'delete')
        .mockResolvedValue(undefined);
      const { deletePagesSpy } = mockChildCollectionDeletes();
      const deleteDbSpy = vi
        .spyOn(Material, 'deleteOne')
        .mockRejectedValueOnce(new Error('Simulated MongoDB delete failure'))
        .mockResolvedValueOnce({ acknowledged: true, deletedCount: 1 });

      const firstRes = await request(app)
        .delete(`/api/materials/${MATERIAL_ID}`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));

      expect(firstRes.status).toBe(500);
      expect(firstRes.body).toEqual({ error: 'Internal server error' });
      expect(deleteFileSpy).toHaveBeenCalledTimes(1);
      expect(deletePagesSpy).toHaveBeenCalledTimes(1);
      expect(deleteDbSpy).toHaveBeenCalledTimes(1);

      const retryRes = await request(app)
        .delete(`/api/materials/${MATERIAL_ID}`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));

      expect(retryRes.status).toBe(200);
      expect(retryRes.body).toEqual({ message: 'Material deleted' });
      expect(deleteFileSpy).toHaveBeenCalledTimes(2);
      expect(deletePagesSpy).toHaveBeenCalledTimes(2);
      expect(deleteDbSpy).toHaveBeenCalledTimes(2);
    });

    it('preserves the Material record if page deletion fails so retry can finish cleanly', async () => {
      vi.spyOn(logger, 'error').mockImplementation(() => {});
      vi.spyOn(Material, 'findOne').mockResolvedValue(makeMockMaterial());
      vi.spyOn(materialStorage, 'delete').mockResolvedValue(undefined);
      mockChildCollectionDeletes();
      const deletePagesSpy = vi
        .spyOn(MaterialPage, 'deleteMany')
        .mockRejectedValueOnce(new Error('Page cleanup failure'))
        .mockResolvedValueOnce({ acknowledged: true, deletedCount: 3 });
      const deleteDbSpy = vi
        .spyOn(Material, 'deleteOne')
        .mockResolvedValue({ acknowledged: true, deletedCount: 1 });

      const firstRes = await request(app)
        .delete(`/api/materials/${MATERIAL_ID}`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(firstRes.status).toBe(500);
      expect(deleteDbSpy).not.toHaveBeenCalled();

      const retryRes = await request(app)
        .delete(`/api/materials/${MATERIAL_ID}`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(retryRes.status).toBe(200);
      expect(deletePagesSpy).toHaveBeenCalledTimes(2);
      expect(deleteDbSpy).toHaveBeenCalledTimes(1);
    });

    it('cascades cleanup across structuring collections in order and preserves Material if a child deletion fails', async () => {
      vi.spyOn(logger, 'error').mockImplementation(() => {});
      const callOrder: string[] = [];
      vi.spyOn(Material, 'findOne').mockResolvedValue(makeMockMaterial());
      vi.spyOn(MaterialVisualAsset, 'find').mockReturnValue({
        select: vi
          .fn()
          .mockResolvedValue([
            { storageKey: '507f1f77bcf86cd799439099_11111111-1111-4111-8111-111111111111.png' },
          ]),
      } as never);
      vi.spyOn(materialStorage, 'delete').mockImplementation(async () => {
        callOrder.push('storage');
      });
      vi.spyOn(visualAssetStorage, 'deleteMany').mockImplementation(async () => {
        callOrder.push('visual-storage');
      });
      vi.spyOn(AiUsageRecord, 'deleteMany').mockImplementation((async () => {
        callOrder.push('usage');
        return { acknowledged: true, deletedCount: 1 };
      }) as never);
      vi.spyOn(StructuringStageCache, 'deleteMany').mockResolvedValue({
        acknowledged: true,
        deletedCount: 0,
      } as never);
      vi.spyOn(GenerationBudgetLedger, 'deleteMany').mockImplementation((async () => {
        callOrder.push('budget-ledgers');
        return { acknowledged: true, deletedCount: 1 };
      }) as never);
      vi.spyOn(LearningSession, 'deleteMany').mockImplementation((async () => {
        callOrder.push('learning-sessions');
        return { acknowledged: true, deletedCount: 1 };
      }) as never);
      vi.spyOn(ConceptProgress, 'deleteMany').mockImplementation((async () => {
        callOrder.push('concept-progress');
        return { acknowledged: true, deletedCount: 1 };
      }) as never);
      vi.spyOn(PalaceAssignment, 'deleteMany').mockImplementation((async () => {
        callOrder.push('palace-assignments');
        return { acknowledged: true, deletedCount: 1 };
      }) as never);
      vi.spyOn(PalaceRoomPreference, 'deleteMany').mockImplementation((async () => {
        callOrder.push('palace-room-preferences');
        return { acknowledged: true, deletedCount: 1 };
      }) as never);
      vi.spyOn(MaterialStructuringJob, 'deleteMany').mockImplementation((async () => {
        callOrder.push('structuring-jobs');
        return { acknowledged: true, deletedCount: 1 };
      }) as never);
      vi.spyOn(VisualInterpretation, 'deleteMany').mockImplementation((async () => {
        callOrder.push('visual-interpretations');
        return { acknowledged: true, deletedCount: 1 };
      }) as never);
      vi.spyOn(MaterialVisualOccurrence, 'deleteMany').mockImplementation((async () => {
        callOrder.push('visual-occurrences');
        return { acknowledged: true, deletedCount: 2 };
      }) as never);
      vi.spyOn(MaterialVisualAsset, 'deleteMany').mockImplementation((async () => {
        callOrder.push('visuals');
        return { acknowledged: true, deletedCount: 1 };
      }) as never);
      vi.spyOn(ConceptRelationship, 'deleteMany').mockImplementation((async () => {
        callOrder.push('relationships');
        return { acknowledged: true, deletedCount: 2 };
      }) as never);
      const conceptSpy = vi
        .spyOn(Concept, 'deleteMany')
        .mockImplementationOnce((async () => {
          callOrder.push('concepts-fail');
          throw new Error('Concept cleanup failure');
        }) as never)
        .mockImplementationOnce((async () => {
          callOrder.push('concepts');
          return { acknowledged: true, deletedCount: 4 };
        }) as never);
      vi.spyOn(Subtopic, 'deleteMany').mockImplementation((async () => {
        callOrder.push('subtopics');
        return { acknowledged: true, deletedCount: 2 };
      }) as never);
      vi.spyOn(Topic, 'deleteMany').mockImplementation((async () => {
        callOrder.push('topics');
        return { acknowledged: true, deletedCount: 1 };
      }) as never);
      vi.spyOn(MaterialPage, 'deleteMany').mockImplementation((async () => {
        callOrder.push('pages');
        return { acknowledged: true, deletedCount: 3 };
      }) as never);
      const deleteDbSpy = vi
        .spyOn(Material, 'deleteOne')
        .mockImplementation((async () => {
          callOrder.push('material');
          return { acknowledged: true, deletedCount: 1 };
        }) as never);

      const failRes = await request(app)
        .delete(`/api/materials/${MATERIAL_ID}`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(failRes.status).toBe(500);
      expect(deleteDbSpy).not.toHaveBeenCalled();

      callOrder.length = 0;
      const retryRes = await request(app)
        .delete(`/api/materials/${MATERIAL_ID}`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(retryRes.status).toBe(200);
      expect(conceptSpy).toHaveBeenCalledTimes(2);
      expect(callOrder).toEqual([
        'storage',
        'visual-storage',
        'usage',
        'budget-ledgers',
        'learning-sessions',
        'concept-progress',
        'palace-assignments',
        'palace-room-preferences',
        'structuring-jobs',
        'visual-interpretations',
        'visual-occurrences',
        'visuals',
        'relationships',
        'concepts',
        'subtopics',
        'topics',
        'pages',
        'material',
      ]);
    });
  });

  describe('Processing and extracted pages API', () => {
    it('processes a material, stores pages, and returns updated metadata', async () => {
      const processingDoc = makeMockMaterial({ status: 'processing' });
      const readyDoc = makeMockMaterial({
        status: 'ready',
        pageCount: 2,
        pagesWithText: 1,
        characterCount: 11,
        hasExtractableText: true,
        extractedAt: new Date('2026-12-01T00:00:00.000Z'),
      });
      vi.spyOn(Material, 'findOneAndUpdate')
        .mockResolvedValueOnce(processingDoc)
        .mockResolvedValueOnce(readyDoc);
      const deletePagesSpy = vi
        .spyOn(MaterialPage, 'deleteMany')
        .mockResolvedValue({ acknowledged: true, deletedCount: 0 });
      vi.spyOn(pdfExtractionService, 'extractFromStorage').mockResolvedValue({
        pages: [
          { pageNumber: 1, text: 'Hello world', characterCount: 11 },
          { pageNumber: 2, text: '', characterCount: 0 },
        ],
        pageCount: 2,
        pagesWithText: 1,
        characterCount: 11,
        hasExtractableText: true,
      });
      const insertPagesSpy = vi
        .spyOn(MaterialPage, 'insertMany')
        .mockResolvedValue([] as never);

      const res = await request(app)
        .post(`/api/materials/${MATERIAL_ID}/process`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));

      expect(res.status).toBe(200);
      expect(deletePagesSpy).toHaveBeenCalledWith({
        materialId: MATERIAL_ID,
        userId: USER_A_ID,
      });
      expect(insertPagesSpy).toHaveBeenCalledOnce();
      expect(res.body.material).toMatchObject({
        id: MATERIAL_ID,
        status: 'ready',
        pageCount: 2,
        pagesWithText: 1,
        characterCount: 11,
        hasExtractableText: true,
        extractedAt: '2026-12-01T00:00:00.000Z',
        processingErrorCode: null,
      });
    });

    it('returns existing metadata for ready materials and 409 when already processing', async () => {
      const readyDoc = makeMockMaterial({
        status: 'ready',
        pageCount: 1,
        pagesWithText: 1,
        characterCount: 5,
        hasExtractableText: true,
      });
      vi.spyOn(Material, 'findOneAndUpdate').mockResolvedValue(null);
      const findOneSpy = vi
        .spyOn(Material, 'findOne')
        .mockResolvedValueOnce(readyDoc)
        .mockResolvedValueOnce(makeMockMaterial({ status: 'processing' }));
      const extractSpy = vi.spyOn(pdfExtractionService, 'extractFromStorage');

      const readyRes = await request(app)
        .post(`/api/materials/${MATERIAL_ID}/process`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(readyRes.status).toBe(200);
      expect(readyRes.body.material.status).toBe('ready');
      expect(extractSpy).not.toHaveBeenCalled();

      const busyRes = await request(app)
        .post(`/api/materials/${MATERIAL_ID}/process`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(busyRes.status).toBe(409);
      expect(busyRes.body).toEqual({
        error: 'Material is already being processed',
      });
      expect(findOneSpy).toHaveBeenCalledTimes(2);
    });

    it('marks material failed with safe error code and cleans up partial pages on extraction error', async () => {
      vi.spyOn(logger, 'error').mockImplementation(() => {});
      const processingDoc = makeMockMaterial({ status: 'processing' });
      const failedDoc = makeMockMaterial({
        status: 'failed',
        processingErrorCode: 'CORRUPT' as never,
      });
      failedDoc.processingErrorCode = 'INVALID_PDF';

      vi.spyOn(Material, 'findOneAndUpdate')
        .mockResolvedValueOnce(processingDoc)
        .mockResolvedValueOnce(failedDoc);
      const deletePagesSpy = vi
        .spyOn(MaterialPage, 'deleteMany')
        .mockResolvedValue({ acknowledged: true, deletedCount: 0 });
      vi.spyOn(pdfExtractionService, 'extractFromStorage').mockRejectedValue(
        new PdfExtractionError(
          'INVALID_PDF',
          422,
          'PDF file is corrupt or malformed',
        ),
      );

      const res = await request(app)
        .post(`/api/materials/${MATERIAL_ID}/process`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));

      expect(res.status).toBe(422);
      expect(res.body).toMatchObject({
        error: 'PDF file is corrupt or malformed',
        code: 'INVALID_PDF',
        material: {
          id: MATERIAL_ID,
          status: 'failed',
          processingErrorCode: 'INVALID_PDF',
        },
      });
      expect(deletePagesSpy).toHaveBeenCalledTimes(2);
    });

    it('returns paginated sorted pages for owner and validates query params', async () => {
      vi.spyOn(Material, 'findOne').mockResolvedValue(
        makeMockMaterial({ status: 'ready', pageCount: 3 }),
      );
      const limitMock = vi.fn().mockResolvedValue([
        { pageNumber: 2, text: 'Page two', characterCount: 8 },
      ]);
      const skipMock = vi.fn().mockReturnValue({ limit: limitMock });
      const sortMock = vi.fn().mockReturnValue({ skip: skipMock });
      vi.spyOn(MaterialPage, 'find').mockReturnValue({
        sort: sortMock,
      } as unknown as ReturnType<typeof MaterialPage.find>);
      vi.spyOn(MaterialPage, 'countDocuments').mockResolvedValue(3);

      const res = await request(app)
        .get(`/api/materials/${MATERIAL_ID}/pages?page=2&limit=1`)
        .set('Cookie', makeAuthCookie(USER_A_ID));

      expect(res.status).toBe(200);
      expect(sortMock).toHaveBeenCalledWith({ pageNumber: 1 });
      expect(skipMock).toHaveBeenCalledWith(1);
      expect(limitMock).toHaveBeenCalledWith(1);
      expect(res.body).toEqual({
        materialId: MATERIAL_ID,
        status: 'ready',
        pages: [{ pageNumber: 2, text: 'Page two', characterCount: 8 }],
        pagination: {
          page: 2,
          limit: 1,
          totalItems: 3,
          totalPages: 3,
          hasNextPage: true,
          hasPreviousPage: true,
        },
      });

      const badQueryRes = await request(app)
        .get(`/api/materials/${MATERIAL_ID}/pages?page=0`)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(badQueryRes.status).toBe(400);
    });

    it('returns 404 when another user attempts to process or read pages', async () => {
      vi.spyOn(Material, 'findOneAndUpdate').mockResolvedValue(null);
      vi.spyOn(Material, 'findOne').mockResolvedValue(null);

      const processRes = await request(app)
        .post(`/api/materials/${MATERIAL_ID}/process`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_B_ID));
      const pagesRes = await request(app)
        .get(`/api/materials/${MATERIAL_ID}/pages`)
        .set('Cookie', makeAuthCookie(USER_B_ID));

      expect(processRes.status).toBe(404);
      expect(pagesRes.status).toBe(404);
    });
  });
});
