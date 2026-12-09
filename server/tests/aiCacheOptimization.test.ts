import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveStructuringProfile } from '../src/config/structuringProfiles.js';
import { AiDailyQuotaWindow } from '../src/models/aiDailyQuotaWindow.model.js';
import { AiUsageRecord } from '../src/models/aiUsageRecord.model.js';
import { Concept } from '../src/models/concept.model.js';
import { ConceptRelationship } from '../src/models/conceptRelationship.model.js';
import { Material } from '../src/models/material.model.js';
import { MaterialVisualAsset } from '../src/models/materialVisualAsset.model.js';
import { StructuringStageCache } from '../src/models/structuringStageCache.model.js';
import { Subtopic } from '../src/models/subtopic.model.js';
import { Topic } from '../src/models/topic.model.js';
import { VisualInterpretation } from '../src/models/visualInterpretation.model.js';
import { MaterialBudgetGuard } from '../src/services/ai/budgetGuard.service.js';
import { GeminiClient, type GeminiSdkAdapter } from '../src/services/ai/geminiClient.js';
import { ModelRouter } from '../src/services/ai/modelRouter.js';
import {
  reserveDailyAiQuota,
} from '../src/services/ai/quotaGuard.service.js';
import {
  buildEvaluationInputHash,
  GeminiLearningEvaluator,
} from '../src/services/learning/geminiLearningEvaluator.js';
import type { LearningEvaluationInput } from '../src/services/learning/learningEvaluation.types.js';
import { computeFileSha256 } from '../src/services/material.service.js';
import {
  computeStructuringCompatibilityKey,
  tryBuildDraftFromIdenticalUserMaterial,
} from '../src/services/structuring/contentStructuring.service.js';
import { GeminiStructuringProvider } from '../src/services/structuring/geminiStructuringProvider.js';
import { StageCacheService } from '../src/services/structuring/stageCache.service.js';
import {
  estimateTokensConservatively,
  preprocessPagesForStructuring,
} from '../src/services/structuring/textPreprocessor.js';

const USER_A = '507f1f77bcf86cd799439011';
const USER_B = '507f1f77bcf86cd799439022';
const MATERIAL_1 = '507f1f77bcf86cd799439101';

/**
 * In-memory backing store for StructuringStageCache so tests verify persistence
 * across service reinitialization (simulating Render restarts) without requiring
 * a live MongoDB server.
 */
function installInMemoryStageCacheStore() {
  const store = new Map<string, Record<string, unknown>>();

  vi.spyOn(StructuringStageCache, 'findOne').mockImplementation((async (
    filter: Record<string, unknown>,
  ) => {
    const key = `${String(filter.userId)}::${String(filter.cacheKey)}`;
    return (store.get(key) as never) ?? null;
  }) as unknown as typeof StructuringStageCache.findOne);

  vi.spyOn(StructuringStageCache, 'create').mockImplementation((async (
    doc: Record<string, unknown>,
  ) => {
    const key = `${String(doc.userId)}::${String(doc.cacheKey)}`;
    if (store.has(key)) {
      const err = new Error('Duplicate key') as Error & { code: number };
      err.code = 11000;
      throw err;
    }
    const stored = { _id: key, ...doc };
    store.set(key, stored);
    return stored as never;
  }) as unknown as typeof StructuringStageCache.create);

  vi.spyOn(StructuringStageCache, 'updateOne').mockResolvedValue({
    acknowledged: true,
    modifiedCount: 1,
  } as never);
  vi.spyOn(StructuringStageCache, 'deleteOne').mockImplementation((async (
    filter: Record<string, unknown>,
  ) => {
    if (filter._id) store.delete(String(filter._id));
    return { deletedCount: 1 } as never;
  }) as unknown as typeof StructuringStageCache.deleteOne);
  vi.spyOn(StructuringStageCache, 'countDocuments').mockImplementation(
    (async () => store.size) as unknown as typeof StructuringStageCache.countDocuments,
  );

  return store;
}

describe('Cache-First AI Architecture & Gemini Token Optimization', () => {
  beforeEach(() => {
    vi.spyOn(AiUsageRecord, 'create').mockResolvedValue({} as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('PDF text preprocessing (headers, footers, formulas, tables, diagrams)', () => {
    it('strips repeated running headers/footers and standalone page numbers while preserving formulas, tables, and captions', () => {
      const pages = [1, 2, 3, 4].map((n) => ({
        pageNumber: n,
        text: [
          'CS301 Algorithms — Fall 2026 Lecture Notes',
          `Page ${n} of 4`,
          '',
          `Section ${n}: Divide and Conquer`,
          'The recurrence relation is T(n) = 2T(n/2) + O(n) for merge sort.',
          '| Algorithm | Best | Worst |',
          '| Merge Sort | O(n log n) | O(n log n) |',
          `Figure ${n}: Recursion tree diagram for level ${n}`,
          'Repeated duplicate line for testing.',
          'Repeated duplicate line for testing.',
          '',
          `Copyright 2026 University Press — Page ${n}`,
          `${n}`,
        ].join('\n'),
      }));

      const result = preprocessPagesForStructuring(pages);

      expect(result.stats.repeatedHeadersRemoved).toBeGreaterThanOrEqual(4);
      expect(result.stats.repeatedFootersRemoved).toBeGreaterThanOrEqual(4);
      expect(result.stats.removedChars).toBeGreaterThan(200);

      // Verify educational content is 100% preserved
      for (const page of result.pages) {
        expect(page.text).toContain('T(n) = 2T(n/2) + O(n)');
        expect(page.text).toContain('| Merge Sort | O(n log n) | O(n log n) |');
        expect(page.text).toContain(`Figure ${page.pageNumber}: Recursion tree diagram`);
        expect(page.text).not.toContain('CS301 Algorithms — Fall 2026 Lecture Notes');
        expect(page.text).not.toContain('Copyright 2026 University Press');
      }
      // Verify local token estimator is strictly deterministic and conservative
      expect(estimateTokensConservatively(result.pages[0].text)).toBeLessThan(
        estimateTokensConservatively(pages[0].text),
      );
    });
  });

  describe('PDF SHA-256 content fingerprinting', () => {
    it('produces identical SHA-256 for identical bytes regardless of filename and differs on modified bytes', async () => {
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gaptera-fp-'));
      try {
        const f1 = path.join(tmpDir, 'lecture_a.pdf');
        const f2 = path.join(tmpDir, 'renamed_copy.pdf');
        const f3 = path.join(tmpDir, 'modified.pdf');
        await fs.writeFile(f1, Buffer.from('%PDF-1.4\nSame PDF bytes\n%%EOF'));
        await fs.writeFile(f2, Buffer.from('%PDF-1.4\nSame PDF bytes\n%%EOF'));
        await fs.writeFile(f3, Buffer.from('%PDF-1.4\nDifferent PDF bytes\n%%EOF'));

        const [h1, h2, h3] = await Promise.all([
          computeFileSha256(f1),
          computeFileSha256(f2),
          computeFileSha256(f3),
        ]);
        expect(h1).toHaveLength(64);
        expect(h1).toBe(h2);
        expect(h1).not.toBe(h3);
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true });
      }
    });
  });

  describe('Structuring cache-first execution, restart survival, and explicit bypassCache', () => {
    it('makes 0 Gemini calls on stage cache hit across service reinitialization and refreshes on bypassCache=true', async () => {
      installInMemoryStageCacheStore();

      const countTokensSpy = vi.fn().mockResolvedValue({ totalTokens: 420 });
      const generateContentSpy = vi.fn().mockResolvedValue({
        text: JSON.stringify({
          topics: [{ slug: 'paging', title: 'Virtual Memory Paging', order: 0, sourcePages: [{ pageNumber: 1 }] }],
          subtopics: [],
          concepts: [
            {
              topicSlug: 'paging',
              slug: 'page-table',
              title: 'Page Table',
              explanation: 'Maps virtual page numbers to physical frame numbers.',
              keyPoints: ['Translates virtual addresses'],
              keyTerms: [{ term: 'TLB', definition: 'Translation Lookaside Buffer' }],
              order: 0,
              sourcePages: [{ pageNumber: 1 }],
            },
          ],
          relationships: [],
          visualReferences: [],
        }),
        usageMetadata: {
          promptTokenCount: 420,
          candidatesTokenCount: 180,
          thoughtsTokenCount: 0,
          cachedContentTokenCount: 0,
        },
      });

      const makeProvider = () => {
        const adapter: GeminiSdkAdapter = {
          countTokens: countTokensSpy,
          generateContent: generateContentSpy,
        };
        const client = new GeminiClient({
          apiKey: 'test-key',
          sdkAdapterFactory: () => adapter,
          maxRetries: 0,
        });
        const router = new ModelRouter({
          fastModelId: 'gemini-3.1-flash-lite',
          standardModelId: 'gemini-3.8-flash',
        });
        return new GeminiStructuringProvider(
          client,
          router,
          () => new Date('2026-12-08T00:00:00.000Z'),
          new StageCacheService({ clock: () => new Date('2026-12-08T00:00:00.000Z') }),
          {},
          (_input, profile, asOf) => new MaterialBudgetGuard(profile, asOf),
        );
      };

      const baseInput = {
        materialId: MATERIAL_1,
        originalFileName: 'os_paging.pdf',
        pageCount: 3,
        pages: [
          { pageNumber: 1, text: 'OS Notes\nPage 1\nVirtual Memory Paging\nPage tables map virtual pages to frames.' },
          { pageNumber: 2, text: 'OS Notes\nPage 2\nThe TLB caches recent page-table translations.' },
          { pageNumber: 3, text: 'OS Notes\nPage 3\nPage faults occur when a valid bit is 0.' },
        ],
        userId: USER_A,
        generationVersion: 1,
        profile: resolveStructuringProfile('economy'),
      };

      // 1. Cold run: chunking uses local estimation -> only 1 countTokens + 1 generateContent
      const firstProvider = makeProvider();
      const firstResult = await firstProvider.structurePages(baseInput);
      expect(firstResult.concepts).toHaveLength(1);
      expect(countTokensSpy).toHaveBeenCalledTimes(1);
      expect(generateContentSpy).toHaveBeenCalledTimes(1);

      // 2. Reinitialized provider (simulates Render restart): 100% cache hit -> ZERO Gemini calls
      const restartedProvider = makeProvider();
      const cachedResult = await restartedProvider.structurePages({
        ...baseInput,
        generationVersion: 2,
      });
      expect(cachedResult.concepts).toHaveLength(1);
      expect(countTokensSpy).toHaveBeenCalledTimes(1);
      expect(generateContentSpy).toHaveBeenCalledTimes(1);

      // 3. Explicit fresh regeneration (bypassCache: true): calls Gemini again
      await restartedProvider.structurePages({
        ...baseInput,
        generationVersion: 3,
        bypassCache: true,
      });
      expect(countTokensSpy).toHaveBeenCalledTimes(2);
      expect(generateContentSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('Exact learning evaluation caching, deduplication, and invalidation', () => {
    function makeEvalInput(overrides: Partial<LearningEvaluationInput> = {}): LearningEvaluationInput {
      return {
        sessionId: '507f1f77bcf86cd799439501',
        userId: USER_A,
        materialId: MATERIAL_1,
        generationVersion: 1,
        scopeType: 'concept',
        topicTitle: 'Virtual Memory',
        topicSummary: 'Paging and address translation',
        targetConcepts: [
          {
            conceptId: '507f1f77bcf86cd799439601',
            slug: 'page-table',
            title: 'Page Table',
            explanation: 'Maps virtual page numbers to physical frame numbers.',
            keyPoints: ['Used by MMU'],
            keyTerms: [{ term: 'TLB', definition: 'Hardware translation cache' }],
            sourcePages: [1],
            visualContext: [],
          },
        ],
        relationships: [],
        visuals: [],
        explanationText:
          'A page table maps virtual page numbers to physical frames in RAM so the MMU can translate addresses.',
        ...overrides,
      };
    }

    it('reuses exact cached evaluations across sessions, misses on wording changes, deduplicates concurrent calls, and never caches malformed output', async () => {
      installInMemoryStageCacheStore();

      const validJson = JSON.stringify({
        scores: {
          correctness: 90,
          completeness: 85,
          clarity: 88,
          conceptualConnections: 80,
        },
        conceptAssessments: [
          {
            conceptId: '507f1f77bcf86cd799439601',
            status: 'covered',
            confidence: 'high',
            reasoning: 'Accurately explains virtual-to-physical mapping via MMU.',
            whatStudentGotRight: 'Correctly described page table mapping.',
            whatIsMissingOrIncorrect: '',
            sourcePages: [1],
          },
        ],
        strengths: ['Clear explanation of address translation'],
        knowledgeGaps: [],
        improvementSuggestions: ['Mention TLB caching'],
        uncertainClaims: [],
      });

      let shouldReturnMalformed = true;
      const countTokensSpy = vi.fn().mockResolvedValue({ totalTokens: 310 });
      const generateContentSpy = vi.fn().mockImplementation(async () => {
        if (shouldReturnMalformed) {
          return { text: '{broken json', usageMetadata: { promptTokenCount: 310, candidatesTokenCount: 10 } };
        }
        return {
          text: validJson,
          usageMetadata: { promptTokenCount: 310, candidatesTokenCount: 150 },
        };
      });

      const makeEvaluator = () => {
        const adapter: GeminiSdkAdapter = {
          countTokens: countTokensSpy,
          generateContent: generateContentSpy,
        };
        const client = new GeminiClient({
          apiKey: 'test-key',
          sdkAdapterFactory: () => adapter,
          maxRetries: 0,
        });
        const router = new ModelRouter({
          fastModelId: 'gemini-3.1-flash-lite',
          standardModelId: 'gemini-3.8-flash',
        });
        return new GeminiLearningEvaluator(
          client,
          router,
          () => new Date('2026-12-08T00:00:00.000Z'),
          new StageCacheService({ clock: () => new Date('2026-12-08T00:00:00.000Z') }),
        );
      };

      const evaluator = makeEvaluator();

      // 1. Malformed response fails and is NOT cached
      await expect(evaluator.evaluateExplanation(makeEvalInput())).rejects.toThrow(
        /malformed JSON/i,
      );
      expect(generateContentSpy).toHaveBeenCalledTimes(1);

      // 2. Concurrent identical requests coalesce into a SINGLE Gemini call
      shouldReturnMalformed = false;
      const [r1, r2] = await Promise.all([
        evaluator.evaluateExplanation(makeEvalInput({ sessionId: '507f1f77bcf86cd799439502' })),
        evaluator.evaluateExplanation(makeEvalInput({ sessionId: '507f1f77bcf86cd799439503' })),
      ]);
      expect(r1.overallScore).toBe(r2.overallScore);
      expect(generateContentSpy).toHaveBeenCalledTimes(2); // only 1 additional call for both concurrent requests!

      // 3. Reinitialized evaluator (Render restart) hits persistent cache -> 0 Gemini calls
      const restartedEvaluator = makeEvaluator();
      const cached = await restartedEvaluator.evaluateExplanation(
        makeEvalInput({ sessionId: '507f1f77bcf86cd799439504' }),
      );
      expect(cached.overallScore).toBe(r1.overallScore);
      expect(generateContentSpy).toHaveBeenCalledTimes(2);

      // 4. Slightly different explanation wording -> MUST miss cache (exact matching only!)
      const alteredInput = makeEvalInput({
        sessionId: '507f1f77bcf86cd799439505',
        explanationText:
          'A page table maps virtual pages to disk sectors instead of RAM frames.',
      });
      expect(buildEvaluationInputHash(alteredInput)).not.toBe(
        buildEvaluationInputHash(makeEvalInput()),
      );
      await restartedEvaluator.evaluateExplanation(alteredInput);
      expect(generateContentSpy).toHaveBeenCalledTimes(3);

      // 5. Different userId -> strict tenant isolation, cannot hit USER_A cache
      await restartedEvaluator.evaluateExplanation(
        makeEvalInput({ userId: USER_B, sessionId: '507f1f77bcf86cd799439506' }),
      );
      expect(generateContentSpy).toHaveBeenCalledTimes(4);
    });
  });

  describe('Canonical PDF reuse compatibility, visual remapping, and donor deletion independence', () => {
    it('changes compatibility key when profile, model, or fingerprint version changes', () => {
      const k1 = computeStructuringCompatibilityKey({
        fingerprintVersion: 1,
        profileName: 'economy',
        modelId: 'gemini-3.1-flash-lite',
      });
      const k2 = computeStructuringCompatibilityKey({
        fingerprintVersion: 1,
        profileName: 'balanced',
        modelId: 'gemini-3.1-flash-lite',
      });
      const k3 = computeStructuringCompatibilityKey({
        fingerprintVersion: 1,
        profileName: 'economy',
        modelId: 'gemini-3.8-flash',
      });
      expect(k1).not.toBe(k2);
      expect(k1).not.toBe(k3);
    });

    it('remaps donor visual interpretations onto clone-owned visual assets so deleting donor leaves clone independent', async () => {
      const donorId = '507f1f77bcf86cd799439101';
      const cloneId = '507f1f77bcf86cd799439102';
      const donorAssetId = '507f1f77bcf86cd799439701';
      const cloneAssetId = '507f1f77bcf86cd799439702';
      const cloneOccId = '507f1f77bcf86cd799439802';
      const sharedPdfSha = 'a'.repeat(64);
      const sharedImgSha = 'b'.repeat(64);
      const compatKey = computeStructuringCompatibilityKey({
        fingerprintVersion: 1,
        profileName: 'economy',
      });

      const donorMaterial = {
        _id: donorId,
        userId: USER_A,
        contentSha256: sharedPdfSha,
        contentFingerprintVersion: 1,
        structuringCompatibilityKey: compatKey,
        structuringStatus: 'ready',
        activeStructuringVersion: 1,
      };
      const cloneMaterial = {
        _id: cloneId,
        userId: USER_A,
        contentSha256: sharedPdfSha,
        contentFingerprintVersion: 1,
      };

      vi.spyOn(Material, 'findOne').mockReturnValue({
        sort: vi.fn().mockResolvedValue(donorMaterial),
      } as never);
      vi.spyOn(Topic, 'find').mockReturnValue({
        sort: vi.fn().mockResolvedValue([
          { _id: 't-donor', slug: 'cpu-pipelining', title: 'CPU Pipelining', summary: '', order: 0, sourcePages: [{ pageNumber: 1 }] },
        ]),
      } as never);
      vi.spyOn(Subtopic, 'find').mockReturnValue({
        sort: vi.fn().mockResolvedValue([]),
      } as never);
      vi.spyOn(Concept, 'find').mockReturnValue({
        sort: vi.fn().mockResolvedValue([
          {
            _id: 'c-donor',
            topicId: 't-donor',
            subtopicId: null,
            slug: 'pipeline-hazards',
            title: 'Pipeline Hazards',
            explanation: 'Data and control hazards stall instruction pipelines.',
            keyPoints: ['Forwarding resolves RAW hazards'],
            keyTerms: [],
            order: 0,
            sourcePages: [{ pageNumber: 1 }],
            attributionStatus: 'grounded',
          },
        ]),
      } as never);
      vi.spyOn(ConceptRelationship, 'find').mockResolvedValue([] as never);
      vi.spyOn(VisualInterpretation, 'find').mockResolvedValue([
        {
          materialVisualAssetId: donorAssetId,
          title: '5-Stage Pipeline Diagram',
          visualType: 'diagram',
          classification: 'essential',
          analysisStatus: 'analyzed',
          resolutionTier: 'medium',
          visibleDescription: 'Five stages: IF, ID, EX, MEM, WB.',
          inferredMeaning: 'Shows instruction overlap across clock cycles.',
          undeterminedAspects: [],
          labelsAndComponents: ['IF', 'ID', 'EX', 'MEM', 'WB'],
          componentRelationships: [{ from: 'IF', to: 'ID', relation: 'feeds' }],
          educationalTakeaway: 'Pipelining improves instruction throughput.',
          relatedTopicIds: ['t-donor'],
          relatedConceptIds: ['c-donor'],
          confidence: 'high',
          sourcePages: [{ pageNumber: 1 }],
        },
      ] as never);
      vi.spyOn(MaterialVisualAsset, 'find').mockReturnValue({
        select: vi.fn().mockResolvedValue([
          { _id: donorAssetId, contentHash: sharedImgSha },
        ]),
      } as never);

      const draft = await tryBuildDraftFromIdenticalUserMaterial({
        userId: USER_A,
        material: cloneMaterial as never,
        generationVersion: 1,
        profileName: 'economy',
        pageNumbers: new Set([1]),
        totalChars: 800,
        compatibilityKey: compatKey,
        targetVisualAssets: [
          {
            id: cloneAssetId,
            contentHash: sharedImgSha,
            storageKey: 'clone-visual.png',
            mimeType: 'image/png',
            width: 800,
            height: 600,
            sizeBytes: 20480,
            occurrences: [
              {
                id: cloneOccId,
                materialVisualAssetId: cloneAssetId,
                pageNumber: 1,
                assetType: 'embedded_image',
                bbox: null,
                extractionMethod: 'unpdf_extract_images',
                nearbyCaption: 'Figure 1: 5-Stage Pipeline Diagram',
              },
            ],
          },
        ],
      });

      expect(draft).not.toBeNull();
      expect(draft!.visualInterpretations).toHaveLength(1);
      // Remapped strictly to the clone's OWN visual asset and occurrence (zero donor references!)
      expect(draft!.visualInterpretations![0].materialVisualAssetId).toBe(cloneAssetId);
      expect(draft!.visualInterpretations![0].occurrenceIds).toEqual([cloneOccId]);
      expect(draft!.visualInterpretations![0].primaryOccurrenceId).toBe(cloneOccId);
      expect(draft!.visualInterpretations![0].relatedConceptSlugs).toEqual(['pipeline-hazards']);
      expect(JSON.stringify(draft)).not.toContain(donorAssetId);
      expect(JSON.stringify(draft)).not.toContain(donorId);

      // If clone lacks matching local visual assets, safely returns null instead of dropping diagrams
      const fallbackDraft = await tryBuildDraftFromIdenticalUserMaterial({
        userId: USER_A,
        material: cloneMaterial as never,
        generationVersion: 1,
        profileName: 'economy',
        pageNumbers: new Set([1]),
        totalChars: 800,
        compatibilityKey: compatKey,
        targetVisualAssets: [],
      });
      expect(fallbackDraft).toBeNull();
    });
  });

  describe('Atomic daily AI quota guard under concurrency', () => {
    it('enforces per-user request limits atomically under concurrent requests and supports reconciliation/release', async () => {
      const windows = new Map<string, { requestsUsed: number; tokensUsed: number }>();

      vi.spyOn(AiDailyQuotaWindow, 'updateOne').mockImplementation((async (
        filter: Record<string, unknown>,
        update: Record<string, unknown>,
      ) => {
        const key = `${String(filter.scopeKey)}::${String(filter.dayKey)}`;
        if (!windows.has(key)) {
          windows.set(key, { requestsUsed: 0, tokensUsed: 0 });
        }
        const inc = update.$inc as { requestsUsed?: number; tokensUsed?: number } | undefined;
        if (inc) {
          const w = windows.get(key)!;
          w.requestsUsed += inc.requestsUsed ?? 0;
          w.tokensUsed += inc.tokensUsed ?? 0;
        }
        return { acknowledged: true } as never;
      }) as unknown as typeof AiDailyQuotaWindow.updateOne);

      vi.spyOn(AiDailyQuotaWindow, 'findOneAndUpdate').mockImplementation((async (
        filter: Record<string, unknown>,
        update: { $inc: { requestsUsed: number; tokensUsed: number } },
      ) => {
        const key = `${String(filter.scopeKey)}::${String(filter.dayKey)}`;
        const w = windows.get(key);
        if (!w) return null;
        const reqCond = filter.requestsUsed as { $lt?: number } | undefined;
        if (reqCond?.$lt !== undefined && !(w.requestsUsed < reqCond.$lt)) {
          return null;
        }
        const tokCond = filter.tokensUsed as { $lte?: number } | undefined;
        if (tokCond?.$lte !== undefined && !(w.tokensUsed <= tokCond.$lte)) {
          return null;
        }
        w.requestsUsed += update.$inc.requestsUsed;
        w.tokensUsed += update.$inc.tokensUsed;
        return { ...w } as never;
      }) as unknown as typeof AiDailyQuotaWindow.findOneAndUpdate);

      const limits = {
        maxDailyRequestsPerUser: 2,
        maxDailyTokensPerUser: 10_000,
        maxDailyRequestsGlobal: 0,
        maxDailyTokensGlobal: 0,
      };

      // 5 concurrent requests racing for 2 slots -> exactly 2 succeed, 3 reject
      const outcomes = await Promise.allSettled(
        Array.from({ length: 5 }, () =>
          reserveDailyAiQuota({
            userId: USER_A,
            estimatedTokens: 1000,
            limits,
            now: new Date('2026-12-08T10:00:00.000Z'),
          }),
        ),
      );

      const succeeded = outcomes.filter((o) => o.status === 'fulfilled');
      const rejected = outcomes.filter((o) => o.status === 'rejected');
      expect(succeeded).toHaveLength(2);
      expect(rejected).toHaveLength(3);

      // Releasing a pre-dispatch reservation frees the slot again
      await (succeeded[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof reserveDailyAiQuota>>>).value.releasePreDispatch();
      const next = await reserveDailyAiQuota({
        userId: USER_A,
        estimatedTokens: 1000,
        limits,
        now: new Date('2026-12-08T10:00:00.000Z'),
      });
      await next.reconcile(600, 1);
      const state = windows.get(`user:${USER_A}::2026-12-08`);
      expect(state?.requestsUsed).toBe(3); // 1 active + 1 reconciled + 1 retry
      expect(state?.tokensUsed).toBe(1600); // 1000 + 600
    });
  });

  describe('Cache lifecycle cleanup', () => {
    it('purges private material cache entries without affecting canonical learning data', async () => {
      const deleteManySpy = vi
        .spyOn(StructuringStageCache, 'deleteMany')
        .mockResolvedValue({ deletedCount: 3 } as never);
      const cache = new StageCacheService();
      const removed = await cache.purgeMaterialCache(USER_A, MATERIAL_1);
      expect(removed).toBe(3);
      expect(deleteManySpy).toHaveBeenCalledOnce();
    });
  });
});
