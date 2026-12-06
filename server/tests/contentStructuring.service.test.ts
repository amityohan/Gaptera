import { Types, type HydratedDocument } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import * as databaseConfig from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { Concept, type IConcept } from '../src/models/concept.model.js';
import {
  ConceptRelationship,
  type IConceptRelationship,
} from '../src/models/conceptRelationship.model.js';
import { Material, type IMaterial } from '../src/models/material.model.js';
import { MaterialPage } from '../src/models/materialPage.model.js';
import { MaterialVisualAsset } from '../src/models/materialVisualAsset.model.js';
import { Subtopic, type ISubtopic } from '../src/models/subtopic.model.js';
import { Topic, type ITopic } from '../src/models/topic.model.js';
import { VisualInterpretation } from '../src/models/visualInterpretation.model.js';
import {
  ContentStructuringService,
  StructuringConfirmationRequiredError,
  StructuringFailureOutcomeError,
  contentStructuringService,
} from '../src/services/structuring/contentStructuring.service.js';
import { ContentStructuringError } from '../src/services/structuring/structuring.types.js';
import { AppError } from '../src/utils/appError.js';
import { signAuthToken } from '../src/utils/jwt.js';
import { logger } from '../src/utils/logger.js';
import { DeterministicStructuringProvider } from './helpers/deterministicStructuringProvider.js';

const USER_A_ID = '507f1f77bcf86cd799439011';
const USER_B_ID = '507f1f77bcf86cd799439022';
const MATERIAL_ID = '507f1f77bcf86cd799439099';
const TOPIC_ID = '507f1f77bcf86cd799439111';
const CONCEPT_ID = '507f1f77bcf86cd799439222';
const PAGE_1_ID = new Types.ObjectId('507f1f77bcf86cd799439301');
const PAGE_2_ID = new Types.ObjectId('507f1f77bcf86cd799439302');
const VALID_ORIGIN = 'http://localhost:5173';

function makeAuthCookie(userId: string): string {
  return `${env.authCookieName}=${signAuthToken(userId)}`;
}

function makeMaterialDoc(
  overrides: Partial<IMaterial> & { _id?: Types.ObjectId | string } = {},
) {
  const now = new Date('2026-12-01T00:00:00.000Z');
  return {
    _id: new Types.ObjectId(overrides._id ?? MATERIAL_ID),
    userId: overrides.userId ?? USER_A_ID,
    originalFileName: overrides.originalFileName ?? 'cognitive-science.pdf',
    storageKey: overrides.storageKey ?? 'stored-key.pdf',
    mimeType: overrides.mimeType ?? 'application/pdf',
    sizeBytes: overrides.sizeBytes ?? 1024,
    status: overrides.status ?? 'ready',
    pageCount: overrides.pageCount ?? 2,
    pagesWithText: overrides.pagesWithText ?? 2,
    characterCount: overrides.characterCount ?? 120,
    hasExtractableText: overrides.hasExtractableText ?? true,
    extractedAt: overrides.extractedAt ?? now,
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
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
  } as unknown as HydratedDocument<IMaterial>;
}

function makeSamplePages() {
  return [
    {
      _id: PAGE_1_ID,
      materialId: new Types.ObjectId(MATERIAL_ID),
      userId: USER_A_ID,
      pageNumber: 1,
      text: 'Active recall strengthens memory retrieval.',
      characterCount: 41,
    },
    {
      _id: PAGE_2_ID,
      materialId: new Types.ObjectId(MATERIAL_ID),
      userId: USER_A_ID,
      pageNumber: 2,
      text: 'Spacing effect and Feynman elaboration reveal knowledge gaps.',
      characterCount: 61,
    },
  ];
}

function mockPagesQuery(pages = makeSamplePages()) {
  const sortMock = vi.fn().mockResolvedValue(pages);
  vi.spyOn(MaterialPage, 'find').mockReturnValue({
    sort: sortMock,
  } as unknown as ReturnType<typeof MaterialPage.find>);
  return sortMock;
}

describe('ContentStructuringService & structuring routes', () => {
  beforeEach(() => {
    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(1);
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    vi.spyOn(MaterialVisualAsset, 'find').mockResolvedValue([] as never);
    vi.spyOn(VisualInterpretation, 'find').mockReturnValue({
      sort: vi.fn().mockResolvedValue([]),
    } as never);
    vi.spyOn(VisualInterpretation, 'deleteMany').mockResolvedValue({
      acknowledged: true,
      deletedCount: 0,
    } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('preconditions & guards', () => {
    it('rejects extraction-incomplete, empty-text, oversized, and unconfigured materials cleanly', async () => {
      const provider = new DeterministicStructuringProvider();
      const service = new ContentStructuringService(provider, () => ({
        maxPages: 2,
        maxChars: 500,
        timeoutMs: 5000,
        leaseMs: 10_000,
      }));

      // Not extracted yet
      vi.spyOn(Material, 'findOne').mockResolvedValueOnce(
        makeMaterialDoc({ status: 'uploaded' }),
      );
      await expect(
        service.structureMaterial(USER_A_ID, MATERIAL_ID),
      ).rejects.toMatchObject({ code: 'EXTRACTION_REQUIRED', statusCode: 422 });

      // No extractable text
      vi.spyOn(Material, 'findOne').mockResolvedValueOnce(
        makeMaterialDoc({ hasExtractableText: false, pagesWithText: 0 }),
      );
      await expect(
        service.structureMaterial(USER_A_ID, MATERIAL_ID),
      ).rejects.toMatchObject({ code: 'NO_EXTRACTABLE_TEXT', statusCode: 422 });

      // Unconfigured provider
      const defaultService = new ContentStructuringService();
      vi.spyOn(Material, 'findOne').mockResolvedValueOnce(makeMaterialDoc());
      await expect(
        defaultService.structureMaterial(USER_A_ID, MATERIAL_ID),
      ).rejects.toMatchObject({
        code: 'PROVIDER_NOT_CONFIGURED',
        statusCode: 503,
      });

      // Exceeds maxPages
      vi.spyOn(Material, 'findOne').mockResolvedValueOnce(makeMaterialDoc());
      mockPagesQuery([
        ...makeSamplePages(),
        {
          _id: new Types.ObjectId(),
          materialId: new Types.ObjectId(MATERIAL_ID),
          userId: USER_A_ID,
          pageNumber: 3,
          text: 'Page 3',
          characterCount: 6,
        },
      ]);
      await expect(
        service.structureMaterial(USER_A_ID, MATERIAL_ID),
      ).rejects.toMatchObject({ code: 'CONTENT_TOO_LARGE', statusCode: 422 });

      // Exceeds maxChars
      const charLimitedService = new ContentStructuringService(provider, () => ({
        maxPages: 10,
        maxChars: 50,
        timeoutMs: 5000,
        leaseMs: 10_000,
      }));
      vi.spyOn(Material, 'findOne').mockResolvedValueOnce(makeMaterialDoc());
      mockPagesQuery(makeSamplePages());
      await expect(
        charLimitedService.structureMaterial(USER_A_ID, MATERIAL_ID),
      ).rejects.toMatchObject({ code: 'CONTENT_TOO_LARGE', statusCode: 422 });
      expect(provider.calls).toHaveLength(0);
    });

    it('is idempotent when structuringStatus is ready and regenerate is false', async () => {
      const provider = new DeterministicStructuringProvider();
      const service = new ContentStructuringService(provider);

      vi.spyOn(Material, 'findOne').mockResolvedValueOnce(
        makeMaterialDoc({
          structuringStatus: 'ready',
          activeStructuringVersion: 2,
          topicCount: 3,
          subtopicCount: 4,
          conceptCount: 9,
          relationshipCount: 6,
        }),
      );

      const res = await service.structureMaterial(USER_A_ID, MATERIAL_ID);
      expect(res.skipped).toBe(true);
      expect(res.summary).toEqual({
        version: 2,
        topicCount: 3,
        subtopicCount: 4,
        conceptCount: 9,
        relationshipCount: 6,
      });
      expect(provider.calls).toHaveLength(0);
    });

    it('returns 409 when atomic job claim loses to an active structuring lease', async () => {
      const provider = new DeterministicStructuringProvider();
      const service = new ContentStructuringService(provider);

      vi.spyOn(Material, 'findOne')
        .mockResolvedValueOnce(makeMaterialDoc({ structuringStatus: 'idle' }))
        .mockResolvedValueOnce(
          makeMaterialDoc({ structuringStatus: 'structuring' }),
        );
      mockPagesQuery();
      vi.spyOn(Material, 'findOneAndUpdate').mockResolvedValueOnce(null);

      await expect(
        service.structureMaterial(USER_A_ID, MATERIAL_ID),
      ).rejects.toMatchObject({
        statusCode: 409,
        message: 'Material content structuring is already in progress',
      });
    });
  });

  describe('generation, regeneration, failure isolation, and lease protection', () => {
    it('structures pages, persists hierarchy cleanly, activates version, and cleans up superseded versions', async () => {
      const provider = new DeterministicStructuringProvider();
      const service = new ContentStructuringService(provider);

      const claimedDoc = makeMaterialDoc({
        structuringStatus: 'structuring',
        nextStructuringVersion: 1,
        structuringJobId: 'job-1',
      });
      const readyDoc = makeMaterialDoc({
        structuringStatus: 'ready',
        activeStructuringVersion: 1,
        nextStructuringVersion: 1,
        structuredAt: new Date('2026-12-01T00:10:00.000Z'),
        topicCount: 2,
        subtopicCount: 2,
        conceptCount: 3,
        relationshipCount: 2,
      });

      vi.spyOn(Material, 'findOne').mockResolvedValueOnce(makeMaterialDoc());
      mockPagesQuery();
      vi.spyOn(Material, 'findOneAndUpdate')
        .mockResolvedValueOnce(claimedDoc) // claim
        .mockResolvedValueOnce(claimedDoc) // renewLeaseOrThrow
        .mockResolvedValueOnce(readyDoc); // activate

      vi.spyOn(Topic, 'insertMany').mockImplementation((async (docs: unknown[]) =>
        docs.map((d) => ({ ...(d as object), _id: new Types.ObjectId() }))) as never);
      vi.spyOn(Subtopic, 'insertMany').mockImplementation((async (docs: unknown[]) =>
        docs.map((d) => ({ ...(d as object), _id: new Types.ObjectId() }))) as never);
      vi.spyOn(Concept, 'insertMany').mockImplementation((async (docs: unknown[]) =>
        docs.map((d) => ({ ...(d as object), _id: new Types.ObjectId() }))) as never);
      const insertRelSpy = vi
        .spyOn(ConceptRelationship, 'insertMany')
        .mockImplementation((async (docs: unknown[]) =>
          docs.map((d) => ({ ...(d as object), _id: new Types.ObjectId() }))) as never);

      const delRelSpy = vi
        .spyOn(ConceptRelationship, 'deleteMany')
        .mockResolvedValue({ acknowledged: true, deletedCount: 0 });
      const delConceptSpy = vi
        .spyOn(Concept, 'deleteMany')
        .mockResolvedValue({ acknowledged: true, deletedCount: 0 });
      const delSubSpy = vi
        .spyOn(Subtopic, 'deleteMany')
        .mockResolvedValue({ acknowledged: true, deletedCount: 0 });
      const delTopicSpy = vi
        .spyOn(Topic, 'deleteMany')
        .mockResolvedValue({ acknowledged: true, deletedCount: 0 });

      const result = await service.structureMaterial(USER_A_ID, MATERIAL_ID);
      expect(result.skipped).toBe(false);
      expect(result.summary).toEqual({
        version: 1,
        topicCount: 2,
        subtopicCount: 2,
        conceptCount: 3,
        relationshipCount: 2,
      });
      expect(result.material.structuringStatus).toBe('ready');
      expect(result.material.activeStructuringVersion).toBe(1);
      expect(insertRelSpy).toHaveBeenCalledOnce();
      expect(delRelSpy).toHaveBeenCalledWith({
        materialId: claimedDoc._id,
        userId: USER_A_ID,
        generationVersion: { $lt: 1 },
      });
      expect(delConceptSpy).toHaveBeenCalledOnce();
      expect(delSubSpy).toHaveBeenCalledOnce();
      expect(delTopicSpy).toHaveBeenCalledOnce();
    });

    it('stops late worker via lease renewal jobId check without clobbering active state', async () => {
      const provider = new DeterministicStructuringProvider();
      const service = new ContentStructuringService(provider);

      const claimedDoc = makeMaterialDoc({
        structuringStatus: 'structuring',
        nextStructuringVersion: 2,
      });

      vi.spyOn(Material, 'findOne').mockResolvedValueOnce(makeMaterialDoc());
      mockPagesQuery();
      const findAndUpdateSpy = vi
        .spyOn(Material, 'findOneAndUpdate')
        .mockResolvedValueOnce(claimedDoc) // claim
        .mockResolvedValueOnce(null); // renewLeaseOrThrow fails (superseded jobId)

      const topicInsertSpy = vi.spyOn(Topic, 'insertMany');
      vi.spyOn(ConceptRelationship, 'deleteMany').mockResolvedValue({
        acknowledged: true,
        deletedCount: 0,
      });
      vi.spyOn(Concept, 'deleteMany').mockResolvedValue({
        acknowledged: true,
        deletedCount: 0,
      });
      vi.spyOn(Subtopic, 'deleteMany').mockResolvedValue({
        acknowledged: true,
        deletedCount: 0,
      });
      const rollbackTopicSpy = vi
        .spyOn(Topic, 'deleteMany')
        .mockResolvedValue({ acknowledged: true, deletedCount: 0 });

      await expect(
        service.structureMaterial(USER_A_ID, MATERIAL_ID),
      ).rejects.toMatchObject({
        statusCode: 409,
        message: 'Structuring job is no longer active',
      });

      expect(topicInsertSpy).not.toHaveBeenCalled();
      // Only claim + renewLeaseOrThrow called; late worker must NOT overwrite status to failed!
      expect(findAndUpdateSpy).toHaveBeenCalledTimes(2);
      expect(rollbackTopicSpy).toHaveBeenCalledWith({
        materialId: claimedDoc._id,
        userId: USER_A_ID,
        generationVersion: 2,
      });
    });

    it('rolls back partial writes and preserves prior activeStructuringVersion when regeneration fails', async () => {
      const provider = new DeterministicStructuringProvider();
      const service = new ContentStructuringService(provider);

      const existingReady = makeMaterialDoc({
        structuringStatus: 'ready',
        activeStructuringVersion: 1,
        nextStructuringVersion: 1,
      });
      const claimedV2 = makeMaterialDoc({
        structuringStatus: 'structuring',
        activeStructuringVersion: 1,
        nextStructuringVersion: 2,
      });
      const failedV2 = makeMaterialDoc({
        structuringStatus: 'failed',
        activeStructuringVersion: 1,
        nextStructuringVersion: 2,
        structuringErrorCode: 'STRUCTURING_FAILED',
      });

      vi.spyOn(Material, 'findOne').mockResolvedValueOnce(existingReady);
      vi.spyOn(Topic, 'countDocuments').mockResolvedValue(0);
      vi.spyOn(Subtopic, 'countDocuments').mockResolvedValue(0);
      vi.spyOn(Concept, 'countDocuments').mockResolvedValue(0);
      vi.spyOn(ConceptRelationship, 'countDocuments').mockResolvedValue(0);
      mockPagesQuery();

      vi.spyOn(Material, 'findOneAndUpdate')
        .mockResolvedValueOnce(claimedV2) // claim
        .mockResolvedValueOnce(claimedV2) // renewLease
        .mockResolvedValueOnce(failedV2); // mark failed

      vi.spyOn(Topic, 'insertMany').mockImplementation((async (docs: unknown[]) =>
        docs.map((d) => ({ ...(d as object), _id: new Types.ObjectId() }))) as never);
      vi.spyOn(Subtopic, 'insertMany').mockRejectedValueOnce(
        new Error('Simulated DB insert failure'),
      );

      const delRelSpy = vi
        .spyOn(ConceptRelationship, 'deleteMany')
        .mockResolvedValue({ acknowledged: true, deletedCount: 0 });
      const delConceptSpy = vi
        .spyOn(Concept, 'deleteMany')
        .mockResolvedValue({ acknowledged: true, deletedCount: 0 });
      const delSubSpy = vi
        .spyOn(Subtopic, 'deleteMany')
        .mockResolvedValue({ acknowledged: true, deletedCount: 0 });
      const delTopicSpy = vi
        .spyOn(Topic, 'deleteMany')
        .mockResolvedValue({ acknowledged: true, deletedCount: 2 });

      await expect(
        service.structureMaterial(USER_A_ID, MATERIAL_ID, { regenerate: true }),
      ).rejects.toBeInstanceOf(StructuringFailureOutcomeError);

      const expectedRollbackFilter = {
        materialId: existingReady._id,
        userId: USER_A_ID,
        generationVersion: 2,
      };
      expect(delRelSpy).toHaveBeenCalledWith(expectedRollbackFilter);
      expect(delConceptSpy).toHaveBeenCalledWith(expectedRollbackFilter);
      expect(delSubSpy).toHaveBeenCalledWith(expectedRollbackFilter);
      expect(delTopicSpy).toHaveBeenCalledWith(expectedRollbackFilter);
    });

    it('requires confirmation before overwriting user edits on regeneration', async () => {
      const provider = new DeterministicStructuringProvider();
      const service = new ContentStructuringService(provider);

      vi.spyOn(Material, 'findOne').mockResolvedValueOnce(
        makeMaterialDoc({
          structuringStatus: 'ready',
          activeStructuringVersion: 1,
        }),
      );
      vi.spyOn(Topic, 'countDocuments').mockResolvedValue(1);
      vi.spyOn(Subtopic, 'countDocuments').mockResolvedValue(0);
      vi.spyOn(Concept, 'countDocuments').mockResolvedValue(2);
      vi.spyOn(ConceptRelationship, 'countDocuments').mockResolvedValue(0);

      await expect(
        service.structureMaterial(USER_A_ID, MATERIAL_ID, { regenerate: true }),
      ).rejects.toMatchObject({
        name: 'StructuringConfirmationRequiredError',
        code: 'CONFIRMATION_REQUIRED',
        requiresConfirmation: true,
        editedCount: 3,
        statusCode: 409,
      });
      expect(provider.calls).toHaveLength(0);
    });
  });

  describe('owner-scoped retrieval & PATCH editing', () => {
    it('validates editable fields, rejects unsupported keys, and marks edited items', async () => {
      const service = new ContentStructuringService();
      vi.spyOn(Material, 'findOne').mockResolvedValue(
        makeMaterialDoc({ activeStructuringVersion: 1 }),
      );

      await expect(
        service.updateMaterialTopic(USER_A_ID, MATERIAL_ID, TOPIC_ID, {
          generationVersion: 99,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: 'Unsupported update field "generationVersion"',
      });

      const updatedTopic = {
        _id: new Types.ObjectId(TOPIC_ID),
        materialId: new Types.ObjectId(MATERIAL_ID),
        generationVersion: 1,
        slug: 'foundations',
        title: 'Updated Topic Title',
        summary: 'Refined summary',
        order: 0,
        sourcePages: [],
        pageRange: null,
        isUserEdited: true,
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
        updatedAt: new Date('2026-12-01T01:00:00.000Z'),
      } as unknown as HydratedDocument<ITopic>;

      const topicUpdateSpy = vi
        .spyOn(Topic, 'findOneAndUpdate')
        .mockResolvedValueOnce(updatedTopic);

      const resTopic = await service.updateMaterialTopic(
        USER_A_ID,
        MATERIAL_ID,
        TOPIC_ID,
        { title: '  Updated Topic Title  ', summary: 'Refined summary' },
      );
      expect(resTopic.title).toBe('Updated Topic Title');
      expect(resTopic.isUserEdited).toBe(true);
      expect(topicUpdateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER_A_ID,
          generationVersion: 1,
        }),
        {
          $set: {
            title: 'Updated Topic Title',
            summary: 'Refined summary',
            isUserEdited: true,
          },
        },
        { new: true },
      );

      // Concept validation & attribution rules
      const existingConcept = {
        _id: new Types.ObjectId(CONCEPT_ID),
        materialId: new Types.ObjectId(MATERIAL_ID),
        topicId: new Types.ObjectId(TOPIC_ID),
        subtopicId: null,
        userId: USER_A_ID,
        generationVersion: 1,
        slug: 'active-recall',
        title: 'Active Recall',
        explanation: 'Old explanation',
        keyPoints: [],
        keyTerms: [],
        order: 0,
        sourcePages: [],
        pageRange: null,
        attributionStatus: 'unattributed',
        isUserEdited: false,
      } as unknown as HydratedDocument<IConcept>;

      vi.spyOn(Concept, 'findOne').mockResolvedValue(existingConcept);

      await expect(
        service.updateMaterialConcept(USER_A_ID, MATERIAL_ID, CONCEPT_ID, {
          attributionStatus: 'grounded',
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: 'Concept marked grounded must reference at least one valid page',
      });
    });

    it('assembles nested topic/subtopic/directConcept tree and symmetric related edges for GET endpoints', async () => {
      const service = new ContentStructuringService();
      const matId = new Types.ObjectId(MATERIAL_ID);
      const topId = new Types.ObjectId(TOPIC_ID);
      const subId = new Types.ObjectId();
      const c1Id = new Types.ObjectId(CONCEPT_ID);
      const c2Id = new Types.ObjectId();
      const now = new Date('2026-12-01T00:00:00.000Z');

      vi.spyOn(Material, 'findOne').mockResolvedValue(
        makeMaterialDoc({ structuringStatus: 'ready', activeStructuringVersion: 1 }),
      );
      vi.spyOn(Topic, 'find').mockReturnValue({
        sort: vi.fn().mockResolvedValue([
          {
            _id: topId,
            materialId: matId,
            generationVersion: 1,
            slug: 'topic-1',
            title: 'Topic 1',
            summary: '',
            order: 0,
            sourcePages: [],
            pageRange: null,
            isUserEdited: false,
            createdAt: now,
            updatedAt: now,
          } as unknown as HydratedDocument<ITopic>,
        ]),
      } as never);
      vi.spyOn(Subtopic, 'find').mockReturnValue({
        sort: vi.fn().mockResolvedValue([
          {
            _id: subId,
            materialId: matId,
            topicId: topId,
            generationVersion: 1,
            slug: 'sub-1',
            title: 'Sub 1',
            summary: '',
            order: 0,
            sourcePages: [],
            pageRange: null,
            isUserEdited: false,
            createdAt: now,
            updatedAt: now,
          } as unknown as HydratedDocument<ISubtopic>,
        ]),
      } as never);
      vi.spyOn(Concept, 'find').mockReturnValue({
        sort: vi.fn().mockResolvedValue([
          {
            _id: c1Id,
            materialId: matId,
            topicId: topId,
            subtopicId: subId,
            generationVersion: 1,
            slug: 'c-1',
            title: 'Concept 1',
            explanation: 'Under subtopic',
            keyPoints: [],
            keyTerms: [],
            order: 0,
            sourcePages: [],
            pageRange: null,
            attributionStatus: 'unattributed',
            isUserEdited: false,
            createdAt: now,
            updatedAt: now,
          },
          {
            _id: c2Id,
            materialId: matId,
            topicId: topId,
            subtopicId: null,
            generationVersion: 1,
            slug: 'c-2',
            title: 'Concept 2',
            explanation: 'Direct under topic',
            keyPoints: [],
            keyTerms: [],
            order: 1,
            sourcePages: [],
            pageRange: null,
            attributionStatus: 'unattributed',
            isUserEdited: false,
            createdAt: now,
            updatedAt: now,
          },
        ] as unknown as HydratedDocument<IConcept>[]),
      } as never);
      vi.spyOn(ConceptRelationship, 'find').mockResolvedValue([
        {
          _id: new Types.ObjectId(),
          materialId: matId,
          generationVersion: 1,
          sourceConceptId: c1Id,
          targetConceptId: c2Id,
          type: 'related',
          rationale: 'Connected ideas',
          strength: 0.7,
          sourcePages: [],
          isUserEdited: false,
          createdAt: now,
          updatedAt: now,
        } as unknown as HydratedDocument<IConceptRelationship>,
      ]);

      const structure = await service.getMaterialStructure(USER_A_ID, MATERIAL_ID);
      expect(structure.version).toBe(1);
      expect(structure.topics).toHaveLength(1);
      expect(structure.topics[0].subtopics[0].concepts.map((c) => c.slug)).toEqual([
        'c-1',
      ]);
      expect(structure.topics[0].directConcepts.map((c) => c.slug)).toEqual(['c-2']);
      expect(structure.relationships).toHaveLength(1);
    });
  });

  describe('Express structuring route wiring & HTTP contracts', () => {
    const app = createApp();

    it('enforces auth, origin check, query validation, and structured error mapping across endpoints', async () => {
      // 1. Auth guard
      const unauthRes = await request(app).get(
        `/api/materials/${MATERIAL_ID}/structure`,
      );
      expect(unauthRes.status).toBe(401);

      // 2. Origin/CSRF check on POST/PATCH
      const csrfRes = await request(app)
        .post(`/api/materials/${MATERIAL_ID}/structure`)
        .set('Origin', 'https://evil.example.com')
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(csrfRes.status).toBe(403);

      // 3. Invalid includeRelationships query param
      const badQueryRes = await request(app)
        .get(`/api/materials/${MATERIAL_ID}/structure?includeRelationships=maybe`)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(badQueryRes.status).toBe(400);

      // 4. 503 PROVIDER_NOT_CONFIGURED
      vi.spyOn(Material, 'findOne').mockResolvedValueOnce(makeMaterialDoc());
      const unconfiguredRes = await request(app)
        .post(`/api/materials/${MATERIAL_ID}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(unconfiguredRes.status).toBe(503);
      expect(unconfiguredRes.body).toEqual({
        error: 'Content structuring provider is not configured',
        code: 'PROVIDER_NOT_CONFIGURED',
      });

      // 5. 409 CONFIRMATION_REQUIRED structured response
      vi.spyOn(contentStructuringService, 'enqueueStructuring').mockRejectedValueOnce(
        new StructuringConfirmationRequiredError(
          2,
          makeMaterialDoc({ structuringStatus: 'ready', activeStructuringVersion: 1 }) as never,
        ),
      );
      const confirmRes = await request(app)
        .post(`/api/materials/${MATERIAL_ID}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID))
        .send({ regenerate: true });
      expect(confirmRes.status).toBe(409);
      expect(confirmRes.body).toMatchObject({
        code: 'CONFIRMATION_REQUIRED',
        requiresConfirmation: true,
        editedCount: 2,
      });

      // 6. 422 StructuringFailureOutcomeError structured response
      vi.spyOn(contentStructuringService, 'enqueueStructuring').mockRejectedValueOnce(
        new StructuringFailureOutcomeError(
          'INVALID_STRUCTURED_OUTPUT',
          422,
          'Draft failed validation',
          makeMaterialDoc({ structuringStatus: 'failed' }) as never,
        ),
      );
      const failureRes = await request(app)
        .post(`/api/materials/${MATERIAL_ID}/structure`)
        .set('Origin', VALID_ORIGIN)
        .set('Cookie', makeAuthCookie(USER_A_ID));
      expect(failureRes.status).toBe(422);
      expect(failureRes.body).toMatchObject({
        code: 'INVALID_STRUCTURED_OUTPUT',
        error: 'Draft failed validation',
      });

      // 7. Cross-owner 404 on GET status
      vi.spyOn(contentStructuringService, 'getMaterialStructuringStatus').mockRejectedValueOnce(
        new AppError(404, 'Material not found'),
      );
      const status404 = await request(app)
        .get(`/api/materials/${MATERIAL_ID}/structure/status`)
        .set('Cookie', makeAuthCookie(USER_B_ID));
      expect(status404.status).toBe(404);
    });
  });
});
