import { Readable } from 'node:stream';
import { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveStructuringProfile } from '../src/config/structuringProfiles.js';
import { AiUsageRecord } from '../src/models/aiUsageRecord.model.js';
import { StructuringStageCache } from '../src/models/structuringStageCache.model.js';
import { MaterialBudgetGuard } from '../src/services/ai/budgetGuard.service.js';
import {
  GeminiClient,
  type GeminiSdkAdapter,
} from '../src/services/ai/geminiClient.js';
import { ModelRouter } from '../src/services/ai/modelRouter.js';
import type { VisualAssetStorage } from '../src/services/storage/visualAssetStorage.interface.js';
import { StageCacheService } from '../src/services/structuring/stageCache.service.js';
import type {
  StructuringVisualAssetInput,
  ValidatedConceptDraft,
  ValidatedTopicDraft,
} from '../src/services/structuring/structuring.types.js';
import {
  analyzeSelectedVisuals,
  validateVisualAnalysisOutput,
} from '../src/services/structuring/visualAnalysis.service.js';
import { reconcileVisualInterpretations } from '../src/services/structuring/visualReconciler.js';
import { selectVisualCandidates } from '../src/services/structuring/visualSelection.service.js';

const USER_ID = '507f1f77bcf86cd799439011';
const MATERIAL_ID = '507f1f77bcf86cd799439099';
const ASSET_1_ID = '507f1f77bcf86cd799439401';
const ASSET_2_ID = '507f1f77bcf86cd799439402';
const ASSET_3_ID = '507f1f77bcf86cd799439403';
const ASSET_4_ID = '507f1f77bcf86cd799439404';
const OCC_1_ID = '507f1f77bcf86cd799439501';
const OCC_2_ID = '507f1f77bcf86cd799439502';
const OCC_3_ID = '507f1f77bcf86cd799439503';
const OCC_4_ID = '507f1f77bcf86cd799439504';
const PAGE_1_ID = new Types.ObjectId('507f1f77bcf86cd799439301');
const PAGE_2_ID = new Types.ObjectId('507f1f77bcf86cd799439302');

// Minimal 1x1 PNG bytes for mocked visual storage reads
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
  'base64',
);

function makeFakeVisualStorage(buffer: Buffer = TINY_PNG): VisualAssetStorage {
  return {
    saveBuffer: vi.fn().mockResolvedValue(undefined),
    openReadStream: vi.fn().mockImplementation(async () => Readable.from([buffer])),
    delete: vi.fn().mockResolvedValue(undefined),
    deleteMany: vi.fn().mockResolvedValue(undefined),
    exists: vi.fn().mockResolvedValue(true),
  };
}

function makeVisualAsset(
  overrides: Partial<StructuringVisualAssetInput> & {
    id: string;
    occId: string;
    pageNumber: number;
    caption?: string | null;
    assetType?: StructuringVisualAssetInput['occurrences'][0]['assetType'];
  },
): StructuringVisualAssetInput {
  return {
    id: overrides.id,
    contentHash: overrides.contentHash ?? `hash-${overrides.id}`,
    storageKey: overrides.storageKey ?? `visual-${overrides.id}.png`,
    mimeType: overrides.mimeType ?? 'image/png',
    width: overrides.width ?? 800,
    height: overrides.height ?? 600,
    sizeBytes: overrides.sizeBytes ?? 12_000,
    occurrences: overrides.occurrences ?? [
      {
        id: overrides.occId,
        materialVisualAssetId: overrides.id,
        pageNumber: overrides.pageNumber,
        materialPageId: String(PAGE_1_ID),
        assetType: overrides.assetType ?? 'vector_region',
        bbox: { x: 0.1, y: 0.2, width: 0.8, height: 0.5 },
        extractionMethod: 'pdf_vector_cluster_crop',
        nearbyCaption: overrides.caption ?? null,
      },
    ],
  };
}

describe('Phase 5C.4 Multimodal Visual Selection, Analysis & Reconciliation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Visual candidate selection & profile strategy', () => {
    it('classifies essential, supporting, decorative, and low-text visuals and applies Economy vs Balanced selection/resolution', () => {
      const essentialDiagram = makeVisualAsset({
        id: ASSET_1_ID,
        occId: OCC_1_ID,
        pageNumber: 1,
        width: 1200,
        height: 900,
        caption: 'Figure 1: Synaptic transmission flowchart',
        assetType: 'vector_region',
      });
      const supportingImage = makeVisualAsset({
        id: ASSET_2_ID,
        occId: OCC_2_ID,
        pageNumber: 1,
        width: 450,
        height: 320,
        caption: 'Neuron illustration',
        assetType: 'embedded_image',
      });
      const decorativeLogo = makeVisualAsset({
        id: ASSET_3_ID,
        occId: OCC_3_ID,
        pageNumber: 1,
        width: 64,
        height: 64,
        caption: null,
        assetType: 'embedded_image',
      });
      // Low-text page diagram: very little surrounding text, no caption, but substantial diagram
      const lowTextDiagram = makeVisualAsset({
        id: ASSET_4_ID,
        occId: OCC_4_ID,
        pageNumber: 2,
        width: 900,
        height: 700,
        caption: null,
        assetType: 'vector_region',
      });

      const baseInput = {
        visualAssets: [
          essentialDiagram,
          supportingImage,
          decorativeLogo,
          lowTextDiagram,
        ],
        pages: [
          {
            pageNumber: 1,
            text: 'Synaptic transmission is the biological process by which a neuron communicates with a target cell across a synapse. Action potentials travel down the axon to the presynaptic terminal, triggering vesicle fusion and neurotransmitter release into the synaptic cleft. See Figure 1 for the synaptic transmission flowchart explaining action potentials.',
          },
          { pageNumber: 2, text: 'Overview' }, // sparse page
        ],
        visualReferences: [
          {
            pageNumber: 1,
            label: 'Figure 1',
            kind: 'diagram' as const,
            description: 'Synaptic transmission flowchart',
            conceptSlugs: ['synaptic-transmission'],
          },
        ],
        topics: [
          {
            slug: 'neurobiology',
            title: 'Neurobiology',
            sourcePages: [{ pageNumber: 1 }],
          },
        ],
        concepts: [
          {
            topicSlug: 'neurobiology',
            slug: 'synaptic-transmission',
            title: 'Synaptic Transmission',
            explanation: 'Signal transmission across synapses.',
            sourcePages: [{ pageNumber: 1 }],
          },
        ],
      };

      const economyResult = selectVisualCandidates({
        ...baseInput,
        profile: resolveStructuringProfile('economy'),
      });
      const balancedResult = selectVisualCandidates({
        ...baseInput,
        profile: resolveStructuringProfile('balanced'),
      });

      // Decorative tiny logo excluded in both profiles
      const econDecorative = economyResult.evaluations.find(
        (e) => e.asset.id === ASSET_3_ID,
      );
      expect(econDecorative?.classification).toBe('decorative');
      expect(econDecorative?.selectedForAnalysis).toBe(false);

      // Low-text diagram on sparse page is NOT discarded!
      const lowTextEval = balancedResult.evaluations.find(
        (e) => e.asset.id === ASSET_4_ID,
      );
      expect(lowTextEval?.classification).not.toBe('decorative');
      expect(lowTextEval?.selectedForAnalysis).toBe(true);

      // Economy selects only essential visuals and uses low/medium resolution (never high)
      const econSelectedIds = economyResult.selected.map((s) => s.asset.id);
      expect(econSelectedIds).toContain(ASSET_1_ID);
      expect(econSelectedIds).not.toContain(ASSET_2_ID);
      for (const s of economyResult.selected) {
        expect(s.resolutionTier).not.toBe('high');
      }

      // Balanced selects broader set including supporting image and uses adaptive high resolution for large dense essential diagram
      const balSelectedIds = balancedResult.selected.map((s) => s.asset.id);
      expect(balSelectedIds).toContain(ASSET_1_ID);
      expect(balSelectedIds).toContain(ASSET_2_ID);
      expect(balSelectedIds).toContain(ASSET_4_ID);
      const balEssential = balancedResult.selected.find(
        (s) => s.asset.id === ASSET_1_ID,
      );
      expect(balEssential?.resolutionTier).toBe('high');
    });

    it('returns empty selection cleanly for text-only materials without visual assets', () => {
      const result = selectVisualCandidates({
        visualAssets: [],
        pages: [{ pageNumber: 1, text: 'Pure prose chapter.' }],
        visualReferences: [],
        topics: [],
        concepts: [],
        profile: resolveStructuringProfile('balanced'),
      });
      expect(result.evaluations).toEqual([]);
      expect(result.selected).toEqual([]);
      expect(result.excluded).toEqual([]);
    });
  });

  describe('Multimodal response validation', () => {
    it('validates well-formed responses and rejects missing required fields or invalid enums', () => {
      const valid = validateVisualAnalysisOutput(
        {
          title: 'Synaptic Transmission Flowchart',
          visualType: 'flowchart',
          visibleDescription: 'Three labeled boxes connected by rightward arrows.',
          inferredMeaning: 'Shows sequential stages of neurotransmitter release.',
          undeterminedAspects: ['Exact ion concentration values are not shown.'],
          labelsAndComponents: ['Presynaptic terminal', 'Synaptic cleft', 'Receptors'],
          componentRelationships: [
            {
              from: 'Presynaptic terminal',
              to: 'Synaptic cleft',
              relation: 'releases neurotransmitters into',
            },
          ],
          educationalTakeaway:
            'Action potentials trigger chemical signaling across the synaptic cleft.',
          relatedTopicSlugs: ['neurobiology'],
          relatedConceptSlugs: ['synaptic-transmission'],
          confidence: 'high',
          sourcePageNumbers: [1, 999],
          classification: 'essential',
        },
        [1, 2],
      );

      expect(valid.title).toBe('Synaptic Transmission Flowchart');
      expect(valid.sourcePageNumbers).toEqual([1]);
      expect(valid.undeterminedAspects).toHaveLength(1);
      expect(valid.componentRelationships).toHaveLength(1);

      expect(() =>
        validateVisualAnalysisOutput(
          { title: 'Broken', visualType: 'invalid_kind' },
          [1],
        ),
      ).toThrow(/missing required fields|invalid/i);

      expect(() =>
        validateVisualAnalysisOutput(
          {
            title: 'Bad enum',
            visualType: 'hologram',
            visibleDescription: 'Something',
            inferredMeaning: 'Meaning',
            educationalTakeaway: 'Takeaway',
            confidence: 'high',
            classification: 'essential',
          },
          [1],
        ),
      ).toThrow(/Invalid visualType/i);
    });
  });

  describe('Visual-to-concept reconciliation & reference validation', () => {
    const topics: ValidatedTopicDraft[] = [
      {
        slug: 'neurobiology',
        title: 'Neurobiology',
        summary: 'Study of neural circuits.',
        order: 0,
        sourcePages: [{ pageNumber: 1, materialPageId: PAGE_1_ID, excerpt: '', confidence: 'high' }],
        pageRange: { startPage: 1, endPage: 1 },
      },
    ];
    const concepts: ValidatedConceptDraft[] = [
      {
        topicSlug: 'neurobiology',
        subtopicSlug: null,
        slug: 'synaptic-transmission',
        title: 'Synaptic Transmission',
        explanation: 'Original text explanation of synaptic transmission.',
        keyPoints: ['Neurotransmitters cross the cleft'],
        keyTerms: [{ term: 'Synapse', definition: 'Junction between neurons' }],
        order: 0,
        sourcePages: [{ pageNumber: 1, materialPageId: PAGE_1_ID, excerpt: '', confidence: 'high' }],
        pageRange: { startPage: 1, endPage: 1 },
        attributionStatus: 'grounded',
      },
      {
        topicSlug: 'neurobiology',
        subtopicSlug: null,
        slug: 'unrelated-concept',
        title: 'Glial Homeostasis',
        explanation: 'Original text explanation of glial cells.',
        keyPoints: ['Support neurons'],
        keyTerms: [],
        order: 1,
        sourcePages: [{ pageNumber: 1, materialPageId: PAGE_1_ID, excerpt: '', confidence: 'high' }],
        pageRange: { startPage: 1, endPage: 1 },
        attributionStatus: 'grounded',
      },
    ];
    const storedAssets = [
      makeVisualAsset({
        id: ASSET_1_ID,
        occId: OCC_1_ID,
        pageNumber: 1,
        caption: 'Figure 1: Synaptic transmission',
      }),
    ];
    const pageIdByNumber = new Map([
      [1, PAGE_1_ID],
      [2, PAGE_2_ID],
    ]);

    it('attaches visualContext to supported concepts, preserves text content, and does not force unrelated same-page links', () => {
      const result = reconcileVisualInterpretations({
        topics,
        concepts,
        visualReferences: [],
        storedVisualAssets: storedAssets,
        pageIdByNumber,
        rawVisualInterpretations: [
          {
            materialVisualAssetId: ASSET_1_ID,
            occurrenceIds: [OCC_1_ID],
            primaryOccurrenceId: OCC_1_ID,
            analysisStatus: 'analyzed',
            classification: 'essential',
            resolutionTier: 'medium',
            title: 'Synaptic Transmission Diagram',
            visualType: 'diagram',
            visibleDescription: 'Presynaptic and postsynaptic neurons.',
            inferredMeaning: 'Illustrates neurotransmitter release.',
            undeterminedAspects: [],
            labelsAndComponents: ['Synapse', 'Vesicles'],
            componentRelationships: [],
            educationalTakeaway: 'Vesicles release neurotransmitters across the synapse.',
            confidence: 'high',
            relatedTopicSlugs: ['neurobiology'],
            relatedConceptSlugs: ['synaptic-transmission', 'nonexistent-slug'],
            sourcePages: [{ pageNumber: 1, confidence: 'high' }],
          },
        ],
      });

      // No duplicate concepts created
      expect(result.concepts).toHaveLength(2);
      const matched = result.concepts.find((c) => c.slug === 'synaptic-transmission')!;
      const unrelated = result.concepts.find((c) => c.slug === 'unrelated-concept')!;

      // Original text preserved & visualContext attached
      expect(matched.explanation).toBe(
        'Original text explanation of synaptic transmission.',
      );
      expect(matched.visualContext).toHaveLength(1);
      expect(matched.visualContext![0].title).toBe('Synaptic Transmission Diagram');

      // Same-page unrelated concept is NOT linked merely for sharing page 1
      expect(unrelated.visualContext).toBeUndefined();

      // Unknown concept slugs filtered out
      expect(result.visualInterpretations).toHaveLength(1);
      expect(result.visualInterpretations[0].relatedConceptSlugs).toEqual([
        'synaptic-transmission',
      ]);
    });

    it('rejects visual interpretations referencing unknown asset or occurrence IDs', () => {
      expect(() =>
        reconcileVisualInterpretations({
          topics,
          concepts,
          visualReferences: [],
          storedVisualAssets: storedAssets,
          pageIdByNumber,
          rawVisualInterpretations: [
            {
              materialVisualAssetId: ASSET_2_ID, // not in storedAssets
              occurrenceIds: [OCC_2_ID],
              primaryOccurrenceId: OCC_2_ID,
              analysisStatus: 'analyzed',
              classification: 'essential',
              resolutionTier: 'low',
              title: 'Forged Asset',
              visualType: 'diagram',
              visibleDescription: 'Desc',
              inferredMeaning: 'Meaning',
              undeterminedAspects: [],
              labelsAndComponents: [],
              componentRelationships: [],
              educationalTakeaway: 'Takeaway',
              confidence: 'high',
              relatedTopicSlugs: [],
              relatedConceptSlugs: [],
              sourcePages: [{ pageNumber: 1 }],
            },
          ],
        }),
      ).toThrow(/unknown materialVisualAssetId/i);
    });
  });

  describe('Multimodal Gemini analysis, stage cache reuse, and budget enforcement', () => {
    it('reuses stage-cache hits at zero Gemini cost and preserves budget_skipped metadata when budget is exhausted', async () => {
      const createUsageSpy = vi
        .spyOn(AiUsageRecord, 'create')
        .mockResolvedValue({} as never);

      const asset1 = makeVisualAsset({
        id: ASSET_1_ID,
        occId: OCC_1_ID,
        pageNumber: 1,
        caption: 'Figure 1: Memory Cycle',
      });
      const asset2 = makeVisualAsset({
        id: ASSET_2_ID,
        occId: OCC_2_ID,
        pageNumber: 2,
        caption: 'Figure 2: Forgetting Curve',
      });

      const selection = selectVisualCandidates({
        visualAssets: [asset1, asset2],
        pages: [
          { pageNumber: 1, text: 'See Figure 1 for the memory cycle diagram.' },
          { pageNumber: 2, text: 'See Figure 2 for the forgetting curve chart.' },
        ],
        visualReferences: [
          {
            pageNumber: 1,
            label: 'Figure 1',
            kind: 'diagram',
            description: 'Memory cycle',
            conceptSlugs: [],
          },
          {
            pageNumber: 2,
            label: 'Figure 2',
            kind: 'chart',
            description: 'Forgetting curve',
            conceptSlugs: [],
          },
        ],
        topics: [],
        concepts: [],
        profile: resolveStructuringProfile('balanced'),
      });
      expect(selection.selected).toHaveLength(2);

      // Budget allows ONLY 1 multimodal request (maxRequests = 1)
      const tightProfile = {
        ...resolveStructuringProfile('balanced'),
        maxRequests: 1,
      };
      const budgetGuard = new MaterialBudgetGuard(
        tightProfile,
        new Date('2026-12-06T00:00:00.000Z'),
      );

      const adapter: GeminiSdkAdapter = {
        countTokens: vi.fn().mockResolvedValue({ totalTokens: 1200 }),
        generateContent: vi.fn().mockResolvedValue({
          text: JSON.stringify({
            title: 'Memory Cycle Diagram',
            visualType: 'diagram',
            visibleDescription: 'Circular loop with three labeled stages.',
            inferredMeaning: 'Shows encoding, storage, and retrieval loop.',
            undeterminedAspects: [],
            labelsAndComponents: ['Encoding', 'Storage', 'Retrieval'],
            componentRelationships: [],
            educationalTakeaway: 'Memory relies on repeated retrieval.',
            relatedTopicSlugs: [],
            relatedConceptSlugs: [],
            confidence: 'high',
            sourcePageNumbers: [1],
            classification: 'essential',
          }),
          usageMetadata: {
            promptTokenCount: 1200,
            candidatesTokenCount: 250,
            totalTokenCount: 1450,
            promptTokensDetails: [
              { modality: 'TEXT', tokenCount: 400 },
              { modality: 'IMAGE', tokenCount: 800 },
            ],
          },
        }),
      };

      const client = new GeminiClient({
        apiKey: 'fake-key-multimodal',
        sdkAdapterFactory: () => adapter,
      });
      const router = new ModelRouter({
        fastModelId: 'gemini-3.1-flash-lite',
        standardModelId: 'gemini-3.8-flash',
      });

      // Run 1 (no cache): 1st visual analyzed, 2nd visual hits budget ceiling -> budget_skipped!
      const run1 = await analyzeSelectedVisuals({
        input: {
          materialId: MATERIAL_ID,
          userId: USER_ID,
          generationVersion: 1,
          originalFileName: 'memory.pdf',
          pageCount: 2,
          pages: [
            { pageNumber: 1, text: 'See Figure 1.' },
            { pageNumber: 2, text: 'See Figure 2.' },
          ],
        },
        selectedCandidates: selection.selected,
        topics: [],
        concepts: [],
        profile: tightProfile,
        budgetGuard,
        client,
        router,
        stageCache: null,
        visualStorage: makeFakeVisualStorage(),
        overheadTokens: 200,
        clock: () => new Date('2026-12-06T00:00:00.000Z'),
      });

      expect(run1.visualsAnalyzed).toBe(1);
      expect(run1.visualsSkippedBudget).toBe(1);
      expect(run1.visualCoverageIncomplete).toBe(true);
      expect(run1.interpretations).toHaveLength(2);
      expect(run1.interpretations[0].analysisStatus).toBe('analyzed');
      expect(run1.interpretations[1].analysisStatus).toBe('budget_skipped');
      expect(run1.interpretations[1].materialVisualAssetId).toBe(ASSET_2_ID);
      expect(run1.interpretations[1].undeterminedAspects[0]).toMatch(/budget/i);
      expect(adapter.generateContent).toHaveBeenCalledTimes(1);

      // Run 2 (stage cache hit): zero Gemini calls, zero budget consumed
      const cache = new StageCacheService({
        clock: () => new Date('2026-12-06T00:00:00.000Z'),
      });
      vi.spyOn(StructuringStageCache, 'findOne').mockResolvedValue({
        _id: new Types.ObjectId(),
        expiresAt: new Date('2026-12-20T00:00:00.000Z'),
        payload: {
          title: 'Memory Cycle Diagram',
          visualType: 'diagram',
          visibleDescription: 'Cached description.',
          inferredMeaning: 'Cached meaning.',
          undeterminedAspects: [],
          labelsAndComponents: ['Encoding'],
          componentRelationships: [],
          educationalTakeaway: 'Cached takeaway.',
          relatedTopicSlugs: [],
          relatedConceptSlugs: [],
          confidence: 'high',
          sourcePageNumbers: [1],
          classification: 'essential',
        },
      } as never);
      vi.spyOn(StructuringStageCache, 'updateOne').mockResolvedValue({
        acknowledged: true,
        modifiedCount: 1,
      } as never);

      const zeroBudgetGuard = new MaterialBudgetGuard(
        { ...resolveStructuringProfile('economy'), maxCostUsd: 0.00001 },
        new Date('2026-12-06T00:00:00.000Z'),
      );
      const run2 = await analyzeSelectedVisuals({
        input: {
          materialId: MATERIAL_ID,
          userId: USER_ID,
          generationVersion: 2,
          originalFileName: 'memory.pdf',
          pageCount: 2,
          pages: [{ pageNumber: 1, text: 'See Figure 1.' }],
        },
        selectedCandidates: [selection.selected[0]],
        topics: [],
        concepts: [],
        profile: resolveStructuringProfile('economy'),
        budgetGuard: zeroBudgetGuard,
        client,
        router,
        stageCache: cache,
        visualStorage: makeFakeVisualStorage(),
        overheadTokens: 200,
        clock: () => new Date('2026-12-06T00:00:00.000Z'),
      });

      expect(run2.cacheHits).toBe(1);
      expect(run2.visualsAnalyzed).toBe(1);
      expect(adapter.generateContent).toHaveBeenCalledTimes(1); // still 1 — zero new Gemini calls!
      expect(zeroBudgetGuard.getSnapshot().requestsMade).toBe(0);
      expect(createUsageSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          stage: 'visual_analysis',
          cacheStatus: 'hit',
          outcome: 'cache_hit',
          estimatedCostUsd: 0,
        }),
      );
    });
  });
});
