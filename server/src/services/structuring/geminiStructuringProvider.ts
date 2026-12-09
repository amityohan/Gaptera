import { Type, type Schema } from '@google/genai';
import { Types } from 'mongoose';
import { resolveModelPricing } from '../../config/aiPricing.js';
import { env } from '../../config/env.js';
import {
  resolveStructuringProfile,
  type StructuringProfileConfig,
} from '../../config/structuringProfiles.js';
import {
  AiUsageRecord,
  type AiUsageCacheStatus,
  type AiUsageOutcome,
} from '../../models/aiUsageRecord.model.js';
import {
  type BudgetGuard,
  type BudgetReservation,
  type ReconciledUsageResult,
} from '../ai/budgetGuard.service.js';
import { DurableMaterialBudgetGuard } from '../ai/durableBudgetGuard.service.js';
import {
  GeminiRequestError,
  geminiClient,
  type GeminiClient,
} from '../ai/geminiClient.js';
import { modelRouter, type ModelRouter } from '../ai/modelRouter.js';
import { reserveDailyAiQuota } from '../ai/quotaGuard.service.js';
import { visualAssetStorage } from '../storage/localVisualAssetStorage.service.js';
import type { VisualAssetStorage } from '../storage/visualAssetStorage.interface.js';
import {
  mergeChunkDrafts,
  validateChunkAnalysisOutput,
  type ChunkAnalysisDraft,
} from './chunkMerger.js';
import {
  stageCacheService,
  type StageCacheService,
} from './stageCache.service.js';
import {
  ContentStructuringError,
  type ContentStructuringInput,
  type ContentStructuringProvider,
  type RawStructuredMaterialDraft,
  type RawVisualInterpretationDraft,
} from './structuring.types.js';
import { buildTextChunks, type TextChunk } from './textChunker.service.js';
import {
  estimateTokensConservatively,
  preprocessPagesForStructuring,
} from './textPreprocessor.js';
import { analyzeSelectedVisuals } from './visualAnalysis.service.js';
import { selectVisualCandidates } from './visualSelection.service.js';

export const TEXT_CHUNK_STAGE_NAME = 'text_chunk_analysis';
export const TEXT_CHUNK_PROMPT_VERSION = 'text-chunk-v2';
export const TEXT_CHUNK_SCHEMA_VERSION = 'text-chunk-schema-v1';

export interface GeminiChunkingConfig {
  maxChunkTokens?: number;
  overlapTokens?: number;
  maxChunks?: number;
  promptSchemaOverheadTokens?: number;
}

const STRUCTURED_CHUNK_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    topics: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          slug: { type: Type.STRING },
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          order: { type: Type.INTEGER },
          sourcePages: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                pageNumber: { type: Type.INTEGER },
                excerpt: { type: Type.STRING },
                confidence: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
              },
              required: ['pageNumber'],
            },
          },
        },
        required: ['slug', 'title'],
      },
    },
    subtopics: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topicSlug: { type: Type.STRING },
          slug: { type: Type.STRING },
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          order: { type: Type.INTEGER },
          sourcePages: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                pageNumber: { type: Type.INTEGER },
                excerpt: { type: Type.STRING },
                confidence: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
              },
              required: ['pageNumber'],
            },
          },
        },
        required: ['topicSlug', 'slug', 'title'],
      },
    },
    concepts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topicSlug: { type: Type.STRING },
          subtopicSlug: { type: Type.STRING, nullable: true },
          slug: { type: Type.STRING },
          title: { type: Type.STRING },
          explanation: { type: Type.STRING },
          keyPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          keyTerms: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                term: { type: Type.STRING },
                definition: { type: Type.STRING },
              },
              required: ['term', 'definition'],
            },
          },
          order: { type: Type.INTEGER },
          attributionStatus: {
            type: Type.STRING,
            enum: ['grounded', 'uncertain', 'unattributed'],
          },
          sourcePages: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                pageNumber: { type: Type.INTEGER },
                excerpt: { type: Type.STRING },
                confidence: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
              },
              required: ['pageNumber'],
            },
          },
        },
        required: ['topicSlug', 'slug', 'title', 'explanation'],
      },
    },
    relationships: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          sourceConceptSlug: { type: Type.STRING },
          targetConceptSlug: { type: Type.STRING },
          type: {
            type: Type.STRING,
            enum: ['prerequisite', 'related', 'part_of'],
          },
          rationale: { type: Type.STRING },
          strength: { type: Type.NUMBER },
          sourcePages: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                pageNumber: { type: Type.INTEGER },
                excerpt: { type: Type.STRING },
                confidence: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
              },
              required: ['pageNumber'],
            },
          },
        },
        required: ['sourceConceptSlug', 'targetConceptSlug', 'type'],
      },
    },
    visualReferences: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          pageNumber: { type: Type.INTEGER },
          label: { type: Type.STRING },
          kind: {
            type: Type.STRING,
            enum: ['diagram', 'chart', 'table', 'figure', 'image'],
          },
          description: { type: Type.STRING },
          conceptSlugs: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['pageNumber', 'label', 'kind'],
      },
    },
  },
  required: ['topics', 'concepts'],
};

function buildSystemInstruction(conciseMode: boolean): string {
  const detailRule = conciseMode
    ? 'Keep explanations crisp (1-2 sentences) and extract only essential concepts for active recall.'
    : 'Provide concise explanations (2-3 sentences) prioritizing essential concepts, keyTerms, keyPoints, and relationships for active recall.';

  // Stable shared prefix arranged first for implicit prompt-caching friendliness
  return [
    'Extract a hierarchical learning graph from PDF study text: Topics -> optional Subtopics -> Concepts -> Relationships, plus candidate visualReferences.',
    'Rules: lowercase kebab-case slugs; cite ONLY page numbers from [Page N] markers; no duplicate slugs, self-loops, symmetric duplicate "related" edges, or prerequisite cycles; do not repeat the full explanation verbatim inside keyPoints or summary.',
    'VISUAL HONESTY: You receive text ONLY (no images). Never claim to see a diagram/chart/figure; list referenced visuals strictly in visualReferences.',
    detailRule,
  ].join(' ');
}

function buildChunkPrompt(
  input: ContentStructuringInput,
  chunk: TextChunk,
  totalChunks: number,
): string {
  const headerLines = [
    `Doc: ${input.originalFileName} | Chunk ${chunk.index + 1}/${totalChunks} | Pages: ${chunk.pageNumbers.join(',')}`,
  ];
  if (chunk.headings.length > 0) {
    headerLines.push(`Headings: ${chunk.headings.join(' | ')}`);
  }
  if (chunk.captions.length > 0) {
    headerLines.push(`Captions: ${chunk.captions.join(' | ')}`);
  }
  return [...headerLines, '', chunk.text].join('\n');
}

async function persistUsageRecord(params: {
  input: ContentStructuringInput;
  stage: string;
  chunkId: string | null;
  modelId: string;
  profileName: 'economy' | 'balanced';
  reconciled: ReconciledUsageResult;
  cacheStatus: AiUsageCacheStatus;
  incompleteCoverage: boolean;
  outcome: AiUsageOutcome;
  errorCode: string | null;
  durationMs: number;
  estimatedTokensAvoided?: number;
  retryCount?: number;
}): Promise<void> {
  if (
    !params.input.userId ||
    !Types.ObjectId.isValid(params.input.userId) ||
    !Types.ObjectId.isValid(params.input.materialId) ||
    !params.input.generationVersion ||
    params.input.generationVersion < 1
  ) {
    return;
  }

  await AiUsageRecord.create({
    userId: new Types.ObjectId(params.input.userId),
    materialId: new Types.ObjectId(params.input.materialId),
    generationVersion: params.input.generationVersion,
    stage: params.stage,
    chunkId: params.chunkId,
    provider: 'gemini',
    modelId: params.modelId,
    profile: params.profileName,
    pricingVersion: params.reconciled.pricingVersion,
    cacheStatus: params.cacheStatus,
    incompleteCoverage: params.incompleteCoverage,
    inputTokens: params.reconciled.inputTokens,
    outputTokens: params.reconciled.outputTokens,
    thinkingTokens: params.reconciled.thinkingTokens,
    cachedTokens: params.reconciled.cachedTokens,
    estimatedTokensAvoided: params.estimatedTokensAvoided ?? 0,
    retryCount: params.retryCount ?? 0,
    modalityTokenBreakdown: params.reconciled.modalityTokenBreakdown,
    estimatedCostUsd: params.reconciled.estimatedCostUsd,
    actualBilledCostUsd: params.reconciled.actualBilledCostUsd,
    reservedCostUsd: params.reconciled.reservedCostUsd,
    uncertainCostUsd: params.reconciled.uncertainCostUsd,
    outcome: params.outcome,
    errorCode: params.errorCode,
    durationMs: Math.max(0, Math.round(params.durationMs)),
  });
}

export type BudgetGuardFactory = (
  input: ContentStructuringInput,
  profile: StructuringProfileConfig,
  asOf: Date,
) => BudgetGuard;

export const createDurableBudgetGuard: BudgetGuardFactory = (
  input,
  profile,
  asOf,
) =>
  new DurableMaterialBudgetGuard({
    materialId: input.materialId,
    userId: input.userId ?? '',
    generationVersion: input.generationVersion ?? 0,
    profile,
    asOf,
  });

export class GeminiStructuringProvider implements ContentStructuringProvider {
  constructor(
    private readonly client: GeminiClient = geminiClient,
    private readonly router: ModelRouter = modelRouter,
    private readonly clock: () => Date = () => new Date(),
    private readonly stageCache: StageCacheService | null = stageCacheService,
    private readonly chunkingConfig: GeminiChunkingConfig = {},
    private readonly budgetGuardFactory: BudgetGuardFactory = createDurableBudgetGuard,
    private readonly visualStorage: VisualAssetStorage = visualAssetStorage,
  ) {}

  get isConfigured(): boolean {
    return this.client.isConfigured;
  }

  async structurePages(
    input: ContentStructuringInput,
  ): Promise<RawStructuredMaterialDraft> {
    if (!this.isConfigured) {
      throw new ContentStructuringError(
        'PROVIDER_NOT_CONFIGURED',
        503,
        'Content structuring provider is not configured',
      );
    }

    const profile = input.profile ?? resolveStructuringProfile();
    const route = this.router.selectRoute('text_structuring', profile);
    const pricing = resolveModelPricing(route.modelId, this.clock());
    const budgetGuard = this.budgetGuardFactory(input, profile, this.clock());
    const systemInstruction = buildSystemInstruction(profile.conciseMode);
    const overheadTokens =
      this.chunkingConfig.promptSchemaOverheadTokens ??
      env.structuringPromptSchemaOverheadTokens;

    await input.onProgress?.({
      stage: 'chunking',
      totalPages: input.pages.length,
    });

    // Deterministically strip repeated headers/footers & artifacts locally before chunking
    const preprocessed = preprocessPagesForStructuring(input.pages);

    // Use conservative local token estimation for chunk planning so chunking makes
    // zero remote Gemini countTokens calls and cache hits incur zero API calls.
    const countTokensLocally = async (text: string): Promise<number> =>
      estimateTokensConservatively(text);

    const chunking = await buildTextChunks(preprocessed.pages, {
      maxChunkTokens:
        this.chunkingConfig.maxChunkTokens ?? env.structuringChunkMaxTokens,
      overlapTokens:
        this.chunkingConfig.overlapTokens ?? env.structuringChunkOverlapTokens,
      maxChunks:
        this.chunkingConfig.maxChunks ?? env.structuringMaxChunksPerMaterial,
      promptSchemaOverheadTokens: overheadTokens,
      countTokens: countTokensLocally,
    });

    if (chunking.chunks.length === 0) {
      throw new ContentStructuringError(
        'NO_EXTRACTABLE_TEXT',
        422,
        'No eligible text content was found in extracted pages',
      );
    }

    if (chunking.incompleteCoverage) {
      await input.onProgress?.({
        stage: 'failed',
        totalPages: chunking.totalPages,
        totalChunks: chunking.chunks.length,
        completedChunks: 0,
        incompleteCoverage: true,
        coveredPageNumbers: chunking.coveredPageNumbers,
        uncoveredPageNumbers: chunking.uncoveredPageNumbers,
        coverageReason: chunking.coverageReason,
      });
      await persistUsageRecord({
        input,
        stage: TEXT_CHUNK_STAGE_NAME,
        chunkId: null,
        modelId: route.modelId,
        profileName: profile.name,
        reconciled: {
          pricingVersion: pricing.pricingVersion,
          inputTokens: 0,
          outputTokens: 0,
          thinkingTokens: 0,
          cachedTokens: 0,
          modalityTokenBreakdown: [],
          estimatedCostUsd: 0,
          actualBilledCostUsd: null,
          reservedCostUsd: 0,
          uncertainCostUsd: 0,
        },
        cacheStatus: 'bypass',
        incompleteCoverage: true,
        outcome: 'budget_rejected',
        errorCode: 'INCOMPLETE_COVERAGE',
        durationMs: 0,
      });
      throw new ContentStructuringError(
        'INCOMPLETE_COVERAGE',
        422,
        chunking.coverageReason ??
          'Material exceeds maximum chunk limit and cannot be completely covered',
      );
    }

    const chunkDrafts: ChunkAnalysisDraft[] = [];
    const completedPages = new Set<number>();
    let cacheHits = 0;
    let cacheMisses = 0;

    await input.onProgress?.({
      stage: 'text_analysis',
      totalPages: chunking.totalPages,
      totalChunks: chunking.chunks.length,
      completedChunks: 0,
      cacheHits: 0,
      cacheMisses: 0,
    });

    const canUseCache = Boolean(
      this.stageCache && input.userId && Types.ObjectId.isValid(input.userId),
    );

    const configAffectingOutput = {
      thinkingLevel: route.thinkingLevel,
      conciseMode: profile.conciseMode,
      maxOutputTokens: route.maxOutputTokens,
    };

    for (let i = 0; i < chunking.chunks.length; i++) {
      if (input.signal?.aborted) {
        throw new ContentStructuringError(
          'STRUCTURING_FAILED',
          503,
          'Structuring cancelled during shutdown',
        );
      }
      const chunk = chunking.chunks[i];
      const promptContents = buildChunkPrompt(
        input,
        chunk,
        chunking.chunks.length,
      );

      const computeChunkFromGemini = async (): Promise<ChunkAnalysisDraft> => {
        const dailyQuota = await reserveDailyAiQuota({
          userId: input.userId,
          estimatedTokens: chunk.estimatedTokens + overheadTokens + route.maxOutputTokens,
          now: this.clock(),
        });

        let countedInputTokens = 0;
        let reservation: BudgetReservation;

        try {
          reservation = await budgetGuard.reserveAtomically({
            stage: TEXT_CHUNK_STAGE_NAME,
            modelId: route.modelId,
            countInputTokens: async () => {
              countedInputTokens = await this.client.countTokens({
                modelId: route.modelId,
                contents: promptContents,
                systemInstruction,
                signal: input.signal,
              });
              return countedInputTokens;
            },
            maxOutputTokens: route.maxOutputTokens,
            schemaOverheadTokens: overheadTokens,
          });
        } catch (error) {
          await dailyQuota.releasePreDispatch();
          if (
            error instanceof ContentStructuringError &&
            error.code === 'BUDGET_EXCEEDED'
          ) {
            const uncoveredPages = chunking.eligiblePageNumbers.filter(
              (p) => !completedPages.has(p),
            );
            const coveredPages = chunking.eligiblePageNumbers.filter((p) =>
              completedPages.has(p),
            );
            await input.onProgress?.({
              stage: 'failed',
              totalPages: chunking.totalPages,
              totalChunks: chunking.chunks.length,
              completedChunks: i,
              cacheHits,
              cacheMisses,
              incompleteCoverage: true,
              coveredPageNumbers: coveredPages,
              uncoveredPageNumbers: uncoveredPages,
              coverageReason: error.message,
            });
            await persistUsageRecord({
              input,
              stage: TEXT_CHUNK_STAGE_NAME,
              chunkId: chunk.chunkId,
              modelId: route.modelId,
              profileName: profile.name,
              reconciled: {
                pricingVersion: pricing.pricingVersion,
                inputTokens: countedInputTokens,
                outputTokens: 0,
                thinkingTokens: 0,
                cachedTokens: 0,
                modalityTokenBreakdown: [],
                estimatedCostUsd: 0,
                actualBilledCostUsd: null,
                reservedCostUsd: 0,
                uncertainCostUsd: 0,
              },
              cacheStatus: 'miss',
              incompleteCoverage: true,
              outcome: 'budget_rejected',
              errorCode: error.code,
              durationMs: 0,
            });
          }
          throw error;
        }

        const startedAt = Date.now();
        try {
          const response = await this.client.generateStructuredJson({
            modelId: route.modelId,
            contents: promptContents,
            systemInstruction,
            responseSchema: STRUCTURED_CHUNK_RESPONSE_SCHEMA,
            maxOutputTokens: reservation.maxOutputTokens,
            thinkingLevel: route.thinkingLevel,
            signal: input.signal,
          });

          const reconciled = await budgetGuard.reconcile(
            reservation,
            response.usageMetadata,
            null,
          );
          await dailyQuota.reconcile(
            reconciled.inputTokens + reconciled.outputTokens + reconciled.thinkingTokens,
            response.retryCount,
          );

          let parsedJson: unknown;
          try {
            parsedJson = JSON.parse(response.text);
          } catch {
            await persistUsageRecord({
              input,
              stage: TEXT_CHUNK_STAGE_NAME,
              chunkId: chunk.chunkId,
              modelId: route.modelId,
              profileName: profile.name,
              reconciled,
              cacheStatus: 'miss',
              incompleteCoverage: true,
              outcome: 'failed',
              errorCode: 'INVALID_STRUCTURED_OUTPUT',
              durationMs: response.durationMs,
            });
            throw new ContentStructuringError(
              'INVALID_STRUCTURED_OUTPUT',
              422,
              'Gemini returned malformed JSON that could not be parsed',
            );
          }

          let validatedChunk: ChunkAnalysisDraft;
          try {
            validatedChunk = validateChunkAnalysisOutput(
              parsedJson,
              chunk.pageNumbers,
            );
          } catch (validationError) {
            await persistUsageRecord({
              input,
              stage: TEXT_CHUNK_STAGE_NAME,
              chunkId: chunk.chunkId,
              modelId: route.modelId,
              profileName: profile.name,
              reconciled,
              cacheStatus: 'miss',
              incompleteCoverage: true,
              outcome: 'failed',
              errorCode: 'INVALID_STRUCTURED_OUTPUT',
              durationMs: response.durationMs,
            });
            throw validationError;
          }

          await persistUsageRecord({
            input,
            stage: TEXT_CHUNK_STAGE_NAME,
            chunkId: chunk.chunkId,
            modelId: route.modelId,
            profileName: profile.name,
            reconciled,
            cacheStatus: input.bypassCache ? 'bypass' : 'miss',
            incompleteCoverage: false,
            outcome: 'succeeded',
            errorCode: null,
            durationMs: response.durationMs,
            retryCount: response.retryCount,
          });

          return validatedChunk;
        } catch (error) {
          if (
            error instanceof ContentStructuringError &&
            error.code === 'INVALID_STRUCTURED_OUTPUT' &&
            reservation.settled
          ) {
            throw error;
          }

          const elapsedMs = Math.max(0, Date.now() - startedAt);
          const isTimeoutUncertain =
            error instanceof GeminiRequestError &&
            error.outcomeType === 'timeout_uncertain';
          const errorCode =
            error instanceof ContentStructuringError
              ? error.code
              : 'STRUCTURING_FAILED';

          if (!reservation.settled) {
            if (
              isTimeoutUncertain ||
              (error instanceof GeminiRequestError && error.mayHaveDispatched)
            ) {
              const uncertain = await budgetGuard.recordUncertainTimeout(
                reservation,
                isTimeoutUncertain ? undefined : 0.25,
              );
              await persistUsageRecord({
                input,
                stage: TEXT_CHUNK_STAGE_NAME,
                chunkId: chunk.chunkId,
                modelId: route.modelId,
                profileName: profile.name,
                reconciled: uncertain,
                cacheStatus: 'miss',
                incompleteCoverage: true,
                outcome: isTimeoutUncertain ? 'timeout_uncertain' : 'failed',
                errorCode,
                durationMs: elapsedMs,
              });
            } else {
              await budgetGuard.releasePreDispatch(reservation);
              await persistUsageRecord({
                input,
                stage: TEXT_CHUNK_STAGE_NAME,
                chunkId: chunk.chunkId,
                modelId: route.modelId,
                profileName: profile.name,
                reconciled: {
                  pricingVersion: reservation.pricingRate.pricingVersion,
                  inputTokens: 0,
                  outputTokens: 0,
                  thinkingTokens: 0,
                  cachedTokens: 0,
                  modalityTokenBreakdown: [],
                  estimatedCostUsd: 0,
                  actualBilledCostUsd: null,
                  reservedCostUsd: reservation.totalReservedCostUsd,
                  uncertainCostUsd: 0,
                },
                cacheStatus: 'miss',
                incompleteCoverage: true,
                outcome: 'failed',
                errorCode,
                durationMs: elapsedMs,
              });
            }
          }

          throw error;
        }
      };

      let chunkDraft: ChunkAnalysisDraft;
      const cacheKeyParams = {
        userId: input.userId ?? '',
        materialId: input.materialId,
        inputContentHash: chunk.contentHash,
        stage: TEXT_CHUNK_STAGE_NAME,
        promptVersion: TEXT_CHUNK_PROMPT_VERSION,
        schemaVersion: TEXT_CHUNK_SCHEMA_VERSION,
        modelId: route.modelId,
        profile: profile.name,
        configAffectingOutput,
      };

      if (canUseCache && this.stageCache && !input.bypassCache) {
        const cacheStartedAt = Date.now();
        const resolved = await this.stageCache.getOrCompute<ChunkAnalysisDraft>(
          cacheKeyParams,
          (raw) => validateChunkAnalysisOutput(raw, chunk.pageNumbers),
          computeChunkFromGemini,
        );

        chunkDraft = resolved.value;
        if (resolved.cacheHit) {
          cacheHits += 1;
          // Cache hit: zero Gemini tokens/cost billed; recorded strictly for observability
          await persistUsageRecord({
            input,
            stage: TEXT_CHUNK_STAGE_NAME,
            chunkId: chunk.chunkId,
            modelId: route.modelId,
            profileName: profile.name,
            reconciled: {
              pricingVersion: pricing.pricingVersion,
              inputTokens: 0,
              outputTokens: 0,
              thinkingTokens: 0,
              cachedTokens: 0,
              modalityTokenBreakdown: [],
              estimatedCostUsd: 0,
              actualBilledCostUsd: 0,
              reservedCostUsd: 0,
              uncertainCostUsd: 0,
            },
            cacheStatus: 'hit',
            incompleteCoverage: false,
            outcome: 'cache_hit',
            errorCode: null,
            durationMs: Math.max(0, Date.now() - cacheStartedAt),
            estimatedTokensAvoided: chunk.estimatedTokens + overheadTokens,
          });
        } else {
          cacheMisses += 1;
        }
      } else {
        cacheMisses += 1;
        chunkDraft = await computeChunkFromGemini();
        if (canUseCache && this.stageCache) {
          await this.stageCache
            .set(
              cacheKeyParams,
              chunkDraft,
              (raw) => validateChunkAnalysisOutput(raw, chunk.pageNumbers),
            )
            .catch(() => {});
        }
      }

      chunkDrafts.push(chunkDraft);
      for (const p of chunk.pageNumbers) {
        completedPages.add(p);
      }

      await input.onProgress?.({
        stage: 'text_analysis',
        totalPages: chunking.totalPages,
        totalChunks: chunking.chunks.length,
        completedChunks: i + 1,
        cacheHits,
        cacheMisses,
        coveredPageNumbers: [...completedPages].sort((a, b) => a - b),
        uncoveredPageNumbers: chunking.eligiblePageNumbers.filter(
          (p) => !completedPages.has(p),
        ),
        incompleteCoverage: false,
        coverageReason: null,
      });
    }

    const merged = mergeChunkDrafts(chunkDrafts);

    let visualInterpretations: RawVisualInterpretationDraft[] = [];
    let visualCandidatesTotal = 0;
    let visualsAnalyzed = 0;
    let visualsSkippedBudget = 0;
    let visualCoverageIncomplete = false;

    if (input.visualAssets && input.visualAssets.length > 0) {
      await input.onProgress?.({
        stage: 'visual_selection',
        totalPages: chunking.totalPages,
        totalChunks: chunking.chunks.length,
        completedChunks: chunking.chunks.length,
        cacheHits,
        cacheMisses,
      });

      const selection = selectVisualCandidates({
        visualAssets: input.visualAssets,
        pages: input.pages,
        visualReferences: merged.visualReferences,
        topics: merged.draft.topics,
        concepts: merged.draft.concepts,
        profile,
      });

      visualCandidatesTotal = selection.selected.length;

      if (selection.selected.length > 0) {
        await input.onProgress?.({
          stage: 'visual_analysis',
          visualCandidatesTotal,
          visualsAnalyzed: 0,
          visualsSkippedBudget: 0,
          visualCoverageIncomplete: false,
        });

        const visualResult = await analyzeSelectedVisuals({
          input,
          selectedCandidates: selection.selected,
          topics: merged.draft.topics,
          concepts: merged.draft.concepts,
          profile,
          budgetGuard,
          client: this.client,
          router: this.router,
          stageCache: this.stageCache,
          visualStorage: this.visualStorage,
          overheadTokens,
          clock: this.clock,
        });

        visualInterpretations = visualResult.interpretations;
        visualsAnalyzed = visualResult.visualsAnalyzed;
        visualsSkippedBudget = visualResult.visualsSkippedBudget;
        visualCoverageIncomplete = visualResult.visualCoverageIncomplete;
        cacheHits += visualResult.cacheHits;
        cacheMisses += visualResult.cacheMisses;
      }
    }

    return {
      ...merged.draft,
      visualInterpretations,
      pipelineMeta: {
        totalPages: chunking.totalPages,
        totalChunks: chunking.chunks.length,
        completedChunks: chunking.chunks.length,
        cacheHits,
        cacheMisses,
        incompleteCoverage: false,
        coveredPageNumbers: chunking.coveredPageNumbers,
        uncoveredPageNumbers: [],
        coverageReason: null,
        visualReferences: merged.visualReferences,
        visualCandidatesTotal,
        visualsAnalyzed,
        visualsSkippedBudget,
        visualCoverageIncomplete,
      },
    };
  }
}
