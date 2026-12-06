import { Types, type HydratedDocument } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import * as databaseConfig from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { resolveStructuringProfile } from '../src/config/structuringProfiles.js';
import { AiUsageRecord } from '../src/models/aiUsageRecord.model.js';
import { Concept } from '../src/models/concept.model.js';
import { ConceptRelationship } from '../src/models/conceptRelationship.model.js';
import { Material, type IMaterial } from '../src/models/material.model.js';
import { MaterialPage } from '../src/models/materialPage.model.js';
import { MaterialVisualAsset } from '../src/models/materialVisualAsset.model.js';
import { Subtopic } from '../src/models/subtopic.model.js';
import { Topic } from '../src/models/topic.model.js';
import { VisualInterpretation } from '../src/models/visualInterpretation.model.js';
import { MaterialBudgetGuard } from '../src/services/ai/budgetGuard.service.js';
import {
  GeminiClient,
  type GeminiSdkAdapter,
} from '../src/services/ai/geminiClient.js';
import { ModelRouter } from '../src/services/ai/modelRouter.js';
import { ContentStructuringService } from '../src/services/structuring/contentStructuring.service.js';
import { GeminiStructuringProvider } from '../src/services/structuring/geminiStructuringProvider.js';
import { StageCacheService } from '../src/services/structuring/stageCache.service.js';
import { StructuringStageCache } from '../src/models/structuringStageCache.model.js';
import { signAuthToken } from '../src/utils/jwt.js';
import { logger } from '../src/utils/logger.js';
import { DeterministicStructuringProvider } from './helpers/deterministicStructuringProvider.js';

const USER_A_ID = '507f1f77bcf86cd799439011';
const MATERIAL_ID = '507f1f77bcf86cd799439099';
const PAGE_1_ID = new Types.ObjectId('507f1f77bcf86cd799439301');
const VALID_ORIGIN = 'http://localhost:5173';

const IN_MEMORY_BUDGET_GUARD = (
  _input: unknown,
  profile: ReturnType<typeof resolveStructuringProfile>,
  asOf: Date,
) => new MaterialBudgetGuard(profile, asOf);

function makeAuthCookie(userId: string): string {
  return `${env.authCookieName}=${signAuthToken(userId)}`;
}

function makeMaterialDoc(
  overrides: Partial<IMaterial> = {},
): HydratedDocument<IMaterial> {
  const now = new Date('2026-12-03T00:00:00.000Z');
  return {
    _id: new Types.ObjectId(MATERIAL_ID),
    userId: USER_A_ID,
    originalFileName: 'neurobiology.pdf',
    storageKey: 'stored.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 2048,
    status: 'ready',
    pageCount: 1,
    pagesWithText: 1,
    characterCount: 120,
    hasExtractableText: true,
    extractedAt: now,
    processingErrorCode: null,
    structuringStatus: overrides.structuringStatus ?? 'idle',
    activeStructuringVersion: overrides.activeStructuringVersion ?? 0,
    nextStructuringVersion: overrides.nextStructuringVersion ?? 0,
    structuringErrorCode: null,
    structuredAt: null,
    structuringStartedAt: null,
    structuringLeaseExpiresAt: null,
    structuringJobId: null,
    topicCount: null,
    subtopicCount: null,
    conceptCount: null,
    relationshipCount: null,
    createdAt: now,
    updatedAt: now,
  } as unknown as HydratedDocument<IMaterial>;
}

describe('GeminiStructuringProvider & createApp() DI composition', () => {
  beforeEach(() => {
    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(1);
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    vi.spyOn(MaterialVisualAsset, 'find').mockResolvedValue([] as never);
    vi.spyOn(VisualInterpretation, 'deleteMany').mockResolvedValue({
      acknowledged: true,
      deletedCount: 0,
    } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('counts tokens, generates structured JSON via mocked Gemini SDK, and records AiUsageRecord on success', async () => {
    const adapter: GeminiSdkAdapter = {
      countTokens: vi.fn().mockResolvedValue({ totalTokens: 850 }),
      generateContent: vi.fn().mockResolvedValue({
        text: JSON.stringify({
          topics: [
            {
              slug: 'synaptic-plasticity',
              title: 'Synaptic Plasticity',
              summary: 'Activity-dependent strengthening of synapses.',
              sourcePages: [{ pageNumber: 1, confidence: 'high' }],
            },
          ],
          subtopics: [],
          concepts: [
            {
              topicSlug: 'synaptic-plasticity',
              subtopicSlug: null,
              slug: 'long-term-potentiation',
              title: 'Long-Term Potentiation',
              explanation: 'Persistent strengthening of synapses from high-frequency stimulation.',
              keyPoints: ['Strengthens signal transmission'],
              keyTerms: [{ term: 'LTP', definition: 'Long-term potentiation' }],
              sourcePages: [{ pageNumber: 1, confidence: 'high' }],
            },
          ],
          relationships: [],
          visualReferences: [
            {
              pageNumber: 1,
              label: 'Figure 1: Synaptic Strengthening Curve',
              kind: 'diagram',
              description: 'Text references Figure 1 illustrating LTP amplitude over time.',
              conceptSlugs: ['long-term-potentiation'],
            },
          ],
        }),
        usageMetadata: {
          promptTokenCount: 1100,
          candidatesTokenCount: 280,
          thoughtsTokenCount: 40,
          cachedContentTokenCount: 0,
          totalTokenCount: 1420,
          promptTokensDetails: [{ modality: 'TEXT', tokenCount: 1100 }],
        },
      }),
    };

    const client = new GeminiClient({
      apiKey: 'fake-key-for-unit-test',
      sdkAdapterFactory: () => adapter,
    });
    const router = new ModelRouter({
      fastModelId: 'gemini-3.1-flash-lite',
      standardModelId: 'gemini-3.8-flash',
    });
    const provider = new GeminiStructuringProvider(
      client,
      router,
      () => new Date('2026-12-03T00:00:00.000Z'),
      null,
      {},
      IN_MEMORY_BUDGET_GUARD,
    );

    const createUsageSpy = vi
      .spyOn(AiUsageRecord, 'create')
      .mockResolvedValue({} as never);

    const draft = await provider.structurePages({
      materialId: MATERIAL_ID,
      userId: USER_A_ID,
      generationVersion: 1,
      originalFileName: 'neurobiology.pdf',
      pageCount: 1,
      pages: [{ pageNumber: 1, text: 'Long-term potentiation strengthens synapses.' }],
      profile: resolveStructuringProfile('balanced'),
    });

    expect(draft.topics).toHaveLength(1);
    expect(draft.concepts[0].slug).toBe('long-term-potentiation');
    expect(draft.visualReferences).toHaveLength(1);
    expect(draft.pipelineMeta?.visualReferences).toHaveLength(1);
    expect(adapter.countTokens).toHaveBeenCalled();
    expect(adapter.generateContent).toHaveBeenCalledOnce();
    expect(createUsageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        stage: 'text_chunk_analysis',
        chunkId: 'chunk-1',
        cacheStatus: 'miss',
        incompleteCoverage: false,
        modelId: 'gemini-3.1-flash-lite',
        profile: 'balanced',
        pricingVersion: '2026-12-v1',
        inputTokens: 1100,
        outputTokens: 280,
        thinkingTokens: 40,
        outcome: 'succeeded',
        errorCode: null,
        actualBilledCostUsd: null,
      }),
    );
  });

  it('reuses valid stage-cache hits without calling Gemini or billing tokens/cost', async () => {
    const adapter: GeminiSdkAdapter = {
      countTokens: vi.fn().mockResolvedValue({ totalTokens: 400 }),
      generateContent: vi.fn(),
    };
    const client = new GeminiClient({
      apiKey: 'fake-key-for-unit-test',
      sdkAdapterFactory: () => adapter,
    });
    const cache = new StageCacheService({
      clock: () => new Date('2026-12-06T00:00:00.000Z'),
    });

    vi.spyOn(StructuringStageCache, 'findOne').mockResolvedValue({
      _id: new Types.ObjectId(),
      expiresAt: new Date('2026-12-20T00:00:00.000Z'),
      payload: {
        topics: [
          {
            slug: 'cached-topic',
            title: 'Cached Topic',
            summary: 'Loaded from cache',
            sourcePages: [{ pageNumber: 1, confidence: 'high' }],
          },
        ],
        subtopics: [],
        concepts: [
          {
            topicSlug: 'cached-topic',
            subtopicSlug: null,
            slug: 'cached-concept',
            title: 'Cached Concept',
            explanation: 'Reused without calling Gemini.',
            keyPoints: ['Zero billed tokens'],
            keyTerms: [],
            sourcePages: [{ pageNumber: 1, confidence: 'high' }],
          },
        ],
        relationships: [],
        visualReferences: [],
      },
    } as never);
    vi.spyOn(StructuringStageCache, 'updateOne').mockResolvedValue({
      acknowledged: true,
      modifiedCount: 1,
    } as never);
    const createUsageSpy = vi
      .spyOn(AiUsageRecord, 'create')
      .mockResolvedValue({} as never);

    const provider = new GeminiStructuringProvider(
      client,
      new ModelRouter({
        fastModelId: 'gemini-3.1-flash-lite',
        standardModelId: 'gemini-3.8-flash',
      }),
      () => new Date('2026-12-06T00:00:00.000Z'),
      cache,
      {},
      IN_MEMORY_BUDGET_GUARD,
    );

    const draft = await provider.structurePages({
      materialId: MATERIAL_ID,
      userId: USER_A_ID,
      generationVersion: 1,
      originalFileName: 'cached.pdf',
      pageCount: 1,
      pages: [{ pageNumber: 1, text: 'Cached study material.' }],
      profile: resolveStructuringProfile('balanced'),
    });

    expect(draft.topics[0].slug).toBe('cached-topic');
    expect(draft.pipelineMeta?.cacheHits).toBe(1);
    expect(draft.pipelineMeta?.cacheMisses).toBe(0);
    expect(adapter.generateContent).not.toHaveBeenCalled();
    expect(createUsageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        cacheStatus: 'hit',
        outcome: 'cache_hit',
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        actualBilledCostUsd: 0,
      }),
    );
  });

  it('rejects pre-dispatch on budget exceeded and records budget_rejected without calling generateContent', async () => {
    const adapter: GeminiSdkAdapter = {
      countTokens: vi.fn().mockResolvedValue({ totalTokens: 500_000 }),
      generateContent: vi.fn(),
    };
    const client = new GeminiClient({
      apiKey: 'fake-key-for-unit-test',
      sdkAdapterFactory: () => adapter,
    });
    const provider = new GeminiStructuringProvider(
      client,
      new ModelRouter({
        fastModelId: 'gemini-3.1-flash-lite',
        standardModelId: 'gemini-3.8-flash',
      }),
      undefined,
      null,
      {},
      IN_MEMORY_BUDGET_GUARD,
    );
    const createUsageSpy = vi
      .spyOn(AiUsageRecord, 'create')
      .mockResolvedValue({} as never);

    await expect(
      provider.structurePages({
        materialId: MATERIAL_ID,
        userId: USER_A_ID,
        generationVersion: 1,
        originalFileName: 'huge.pdf',
        pageCount: 1,
        pages: [{ pageNumber: 1, text: 'Massive document text' }],
        profile: resolveStructuringProfile('economy', {
          economyMaxCostUsd: 0.06,
        }),
      }),
    ).rejects.toMatchObject({
      code: 'BUDGET_EXCEEDED',
      statusCode: 422,
    });

    expect(adapter.generateContent).not.toHaveBeenCalled();
    expect(createUsageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'budget_rejected',
        errorCode: 'BUDGET_EXCEEDED',
      }),
    );
  });

  it('records timeout_uncertain conservatively when Gemini times out after dispatch', async () => {
    const adapter: GeminiSdkAdapter = {
      countTokens: vi.fn().mockResolvedValue({ totalTokens: 1000 }),
      generateContent: vi.fn(
        ({ config }) =>
          new Promise<{ text: string }>((_, reject) => {
            config?.abortSignal?.addEventListener('abort', () => {
              reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
            });
          }),
      ),
    };
    const client = new GeminiClient({
      apiKey: 'fake-key-for-unit-test',
      requestTimeoutMs: 20,
      maxRetries: 1,
      sdkAdapterFactory: () => adapter,
    });
    const provider = new GeminiStructuringProvider(
      client,
      new ModelRouter({
        fastModelId: 'gemini-3.1-flash-lite',
        standardModelId: 'gemini-3.8-flash',
      }),
      undefined,
      null,
      {},
      IN_MEMORY_BUDGET_GUARD,
    );
    const createUsageSpy = vi
      .spyOn(AiUsageRecord, 'create')
      .mockResolvedValue({} as never);

    await expect(
      provider.structurePages({
        materialId: MATERIAL_ID,
        userId: USER_A_ID,
        generationVersion: 1,
        originalFileName: 'timeout.pdf',
        pageCount: 1,
        pages: [{ pageNumber: 1, text: 'Some content' }],
        profile: resolveStructuringProfile('economy'),
      }),
    ).rejects.toMatchObject({
      code: 'STRUCTURING_TIMEOUT',
      statusCode: 504,
    });

    expect(createUsageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'timeout_uncertain',
        errorCode: 'STRUCTURING_TIMEOUT',
        uncertainCostUsd: expect.any(Number),
      }),
    );
    const recordedCall = createUsageSpy.mock.calls[0][0] as {
      uncertainCostUsd: number;
    };
    expect(recordedCall.uncertainCostUsd).toBeGreaterThan(0);
  });

  it('supports clean provider injection via createApp() and rejects visual_rich (403) and unknown profiles (400)', async () => {
    const provider = new DeterministicStructuringProvider();
    const injectedService = new ContentStructuringService(provider);
    const app = createApp({ structuringService: injectedService });

    vi.spyOn(Material, 'findOne').mockResolvedValue(makeMaterialDoc());
    vi.spyOn(MaterialPage, 'find').mockReturnValue({
      sort: vi.fn().mockResolvedValue([
        {
          _id: PAGE_1_ID,
          materialId: new Types.ObjectId(MATERIAL_ID),
          userId: USER_A_ID,
          pageNumber: 1,
          text: 'Memory basics',
          characterCount: 13,
        },
      ]),
    } as never);

    // 403 on reserved visual_rich profile
    const premiumRes = await request(app)
      .post(`/api/materials/${MATERIAL_ID}/structure`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', makeAuthCookie(USER_A_ID))
      .send({ profile: 'visual_rich' });
    expect(premiumRes.status).toBe(403);
    expect(premiumRes.body.code).toBe('PROFILE_NOT_AVAILABLE');

    // 403 on balanced profile for user-initiated MVP structuring
    const balancedRes = await request(app)
      .post(`/api/materials/${MATERIAL_ID}/structure`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', makeAuthCookie(USER_A_ID))
      .send({ profile: 'balanced' });
    expect(balancedRes.status).toBe(403);
    expect(balancedRes.body.code).toBe('PROFILE_NOT_AVAILABLE');

    // 400 on unknown profile
    const unknownRes = await request(app)
      .post(`/api/materials/${MATERIAL_ID}/structure`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', makeAuthCookie(USER_A_ID))
      .send({ profile: 'max_ultra' });
    expect(unknownRes.status).toBe(400);
    expect(provider.calls).toHaveLength(0);

    // 202 Accepted through injected DeterministicStructuringProvider
    const spyEnqueue = vi.spyOn(injectedService, 'enqueueStructuring');
    spyEnqueue.mockResolvedValueOnce({
      accepted: true,
      skipped: false,
      jobId: 'job-test-1',
      generationVersion: 1,
      material: {
        ...makeMaterialDoc({ structuringStatus: 'structuring', nextStructuringVersion: 1 }),
        id: MATERIAL_ID,
      } as never,
      job: {
        jobId: 'job-test-1',
        materialId: MATERIAL_ID,
        generationVersion: 1,
        profile: 'economy',
        regenerate: false,
        status: 'queued',
        stage: 'queued',
        attemptCount: 0,
        maxAttempts: 2,
        startedAt: null,
        completedAt: null,
        errorCode: null,
        errorMessage: null,
        totalPages: 1,
        totalChunks: 0,
        completedChunks: 0,
        cacheHits: 0,
        cacheMisses: 0,
        incompleteCoverage: false,
        coveredPageNumbers: [],
        uncoveredPageNumbers: [],
        coverageReason: null,
        visualReferenceCount: 0,
        visualCandidatesTotal: 0,
        visualsAnalyzed: 0,
        visualsSkippedBudget: 0,
        visualCoverageIncomplete: false,
        createdAt: '2026-12-06T00:00:00.000Z',
        updatedAt: '2026-12-06T00:00:00.000Z',
      },
    });
    const okRes = await request(app)
      .post(`/api/materials/${MATERIAL_ID}/structure`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', makeAuthCookie(USER_A_ID))
      .send({ profile: 'economy' });
    expect(okRes.status).toBe(202);
    expect(okRes.body.accepted).toBe(true);
    expect(spyEnqueue).toHaveBeenCalledWith(USER_A_ID, MATERIAL_ID, {
      regenerate: undefined,
      confirmOverwriteUserEdits: undefined,
      profile: 'economy',
    });
  });

  it('persists failed AiUsageRecord entries and never leaks API keys or raw provider payloads in HTTP errors or logs', async () => {
    const logSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const fakeSecretKey = 'AIzaSy-DO-NOT-LEAK-IN-LOGS-OR-HTTP-987654';
    const sensitiveUpstreamPayload = 'upstream-raw-provider-secret-blob-xyz';

    const adapter: GeminiSdkAdapter = {
      countTokens: vi.fn().mockResolvedValue({ totalTokens: 500 }),
      generateContent: vi
        .fn()
        .mockRejectedValueOnce(
          Object.assign(
            new Error(
              `API_KEY_INVALID key=${fakeSecretKey} body=${sensitiveUpstreamPayload}`,
            ),
            { status: 401 },
          ),
        )
        .mockResolvedValueOnce({
          text: '{not valid json',
          usageMetadata: {
            promptTokenCount: 520,
            candidatesTokenCount: 50,
            thoughtsTokenCount: 0,
            totalTokenCount: 570,
          },
        }),
    };

    const client = new GeminiClient({
      apiKey: fakeSecretKey,
      maxRetries: 0,
      sdkAdapterFactory: () => adapter,
    });
    const provider = new GeminiStructuringProvider(
      client,
      new ModelRouter({
        fastModelId: 'gemini-3.1-flash-lite',
        standardModelId: 'gemini-3.8-flash',
      }),
      undefined,
      null,
      {},
      IN_MEMORY_BUDGET_GUARD,
    );
    const createUsageSpy = vi
      .spyOn(AiUsageRecord, 'create')
      .mockResolvedValue({} as never);

    const service = new ContentStructuringService(provider);

    vi.spyOn(Material, 'findOne').mockResolvedValue(makeMaterialDoc());
    vi.spyOn(Material, 'findOneAndUpdate')
      .mockResolvedValueOnce(
        makeMaterialDoc({ structuringStatus: 'structuring', nextStructuringVersion: 1 }),
      )
      .mockResolvedValueOnce(
        makeMaterialDoc({ structuringStatus: 'failed', nextStructuringVersion: 1 }),
      )
      .mockResolvedValueOnce(
        makeMaterialDoc({ structuringStatus: 'structuring', nextStructuringVersion: 2 }),
      )
      .mockResolvedValueOnce(
        makeMaterialDoc({ structuringStatus: 'failed', nextStructuringVersion: 2 }),
      );
    vi.spyOn(MaterialPage, 'find').mockReturnValue({
      sort: vi.fn().mockResolvedValue([
        {
          _id: PAGE_1_ID,
          materialId: new Types.ObjectId(MATERIAL_ID),
          userId: USER_A_ID,
          pageNumber: 1,
          text: 'Study material page',
          characterCount: 19,
        },
      ]),
    } as never);
    vi.spyOn(AiUsageRecord, 'find').mockReturnValue([] as never);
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
    vi.spyOn(Topic, 'deleteMany').mockResolvedValue({
      acknowledged: true,
      deletedCount: 0,
    });

    await expect(
      service.structureMaterial(USER_A_ID, MATERIAL_ID, { profile: 'economy' }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'PROVIDER_AUTH_FAILED',
    });

    await expect(
      service.structureMaterial(USER_A_ID, MATERIAL_ID),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: 'INVALID_STRUCTURED_OUTPUT',
    });

    // Verify both failed attempts recorded AiUsageRecord with correct user/material/version/outcome
    expect(createUsageSpy).toHaveBeenCalledTimes(2);
    expect(createUsageSpy.mock.calls[0][0]).toMatchObject({
      userId: new Types.ObjectId(USER_A_ID),
      materialId: new Types.ObjectId(MATERIAL_ID),
      generationVersion: 1,
      outcome: 'failed',
      errorCode: 'PROVIDER_AUTH_FAILED',
    });
    expect(createUsageSpy.mock.calls[1][0]).toMatchObject({
      userId: new Types.ObjectId(USER_A_ID),
      materialId: new Types.ObjectId(MATERIAL_ID),
      generationVersion: 2,
      outcome: 'failed',
      errorCode: 'INVALID_STRUCTURED_OUTPUT',
    });

    const serializedLogs = logSpy.mock.calls
      .map((args) => args.map((a) => String(a)).join(' '))
      .join('\n');
    expect(serializedLogs).not.toContain(fakeSecretKey);
    expect(serializedLogs).not.toContain(sensitiveUpstreamPayload);
  });

  it('fails closed before AI dispatch when default durable budget ledger cannot connect to MongoDB', async () => {
    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(0);

    const adapter: GeminiSdkAdapter = {
      countTokens: vi.fn().mockResolvedValue({ totalTokens: 400 }),
      generateContent: vi.fn(),
    };
    const client = new GeminiClient({
      apiKey: 'fake-key-for-unit-test',
      sdkAdapterFactory: () => adapter,
    });
    const provider = new GeminiStructuringProvider(
      client,
      new ModelRouter({
        fastModelId: 'gemini-3.1-flash-lite',
        standardModelId: 'gemini-3.8-flash',
      }),
      undefined,
      null,
    );

    await expect(
      provider.structurePages({
        materialId: MATERIAL_ID,
        userId: USER_A_ID,
        generationVersion: 1,
        originalFileName: 'disconnected.pdf',
        pageCount: 1,
        pages: [{ pageNumber: 1, text: 'Some study notes.' }],
        profile: resolveStructuringProfile('economy'),
      }),
    ).rejects.toMatchObject({
      code: 'STRUCTURING_FAILED',
      statusCode: 503,
    });

    expect(adapter.generateContent).not.toHaveBeenCalled();
  });
});
