import crypto from 'node:crypto';
import { Type, type Part, type Schema } from '@google/genai';
import { Types } from 'mongoose';
import sharp from 'sharp';
import { resolveModelPricing } from '../../config/aiPricing.js';
import type { StructuringProfileConfig } from '../../config/structuringProfiles.js';
import {
  AiUsageRecord,
  type AiUsageCacheStatus,
  type AiUsageOutcome,
} from '../../models/aiUsageRecord.model.js';
import type {
  IVisualComponentRelationship,
  VisualClassification,
  VisualInterpretationConfidence,
  VisualInterpretationType,
  VisualResolutionTier,
} from '../../models/visualInterpretation.model.js';
import type {
  BudgetGuard,
  BudgetReservation,
  ReconciledUsageResult,
} from '../ai/budgetGuard.service.js';
import {
  GeminiRequestError,
  type GeminiClient,
} from '../ai/geminiClient.js';
import type { ModelRouter } from '../ai/modelRouter.js';
import { reserveDailyAiQuota } from '../ai/quotaGuard.service.js';
import type { VisualAssetStorage } from '../storage/visualAssetStorage.interface.js';
import type { StageCacheService } from './stageCache.service.js';
import {
  ContentStructuringError,
  type ContentStructuringInput,
  type RawConceptDraft,
  type RawTopicDraft,
  type RawVisualInterpretationDraft,
} from './structuring.types.js';
import type { VisualCandidateEvaluation } from './visualSelection.service.js';

export const VISUAL_ANALYSIS_STAGE_NAME = 'visual_analysis';
export const VISUAL_ANALYSIS_PROMPT_VERSION = 'visual-analysis-v1';
export const VISUAL_ANALYSIS_SCHEMA_VERSION = 'visual-analysis-schema-v1';

const VALID_VISUAL_TYPES = new Set<VisualInterpretationType>([
  'diagram',
  'flowchart',
  'chart',
  'graph',
  'illustration',
  'table',
  'figure',
  'image',
  'other',
]);

const VALID_CLASSIFICATIONS = new Set<VisualClassification>([
  'essential',
  'supporting',
  'decorative',
  'uncertain',
]);

const VALID_CONFIDENCES = new Set<VisualInterpretationConfidence>([
  'high',
  'medium',
  'low',
]);

const RESOLUTION_MAX_PX: Record<VisualResolutionTier, number> = {
  low: 768,
  medium: 1280,
  high: 1600,
};

export interface ValidatedGeminiVisualResponse {
  title: string;
  visualType: VisualInterpretationType;
  visibleDescription: string;
  inferredMeaning: string;
  undeterminedAspects: string[];
  labelsAndComponents: string[];
  componentRelationships: IVisualComponentRelationship[];
  educationalTakeaway: string;
  relatedTopicSlugs: string[];
  relatedConceptSlugs: string[];
  confidence: VisualInterpretationConfidence;
  sourcePageNumbers: number[];
  classification: VisualClassification;
}

export const VISUAL_ANALYSIS_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    visualType: {
      type: Type.STRING,
      enum: [
        'diagram',
        'flowchart',
        'chart',
        'graph',
        'illustration',
        'table',
        'figure',
        'image',
        'other',
      ],
    },
    visibleDescription: { type: Type.STRING },
    inferredMeaning: { type: Type.STRING },
    undeterminedAspects: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    labelsAndComponents: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    componentRelationships: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          from: { type: Type.STRING },
          to: { type: Type.STRING },
          relation: { type: Type.STRING },
        },
        required: ['from', 'to', 'relation'],
      },
    },
    educationalTakeaway: { type: Type.STRING },
    relatedTopicSlugs: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    relatedConceptSlugs: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    confidence: {
      type: Type.STRING,
      enum: ['high', 'medium', 'low'],
    },
    sourcePageNumbers: {
      type: Type.ARRAY,
      items: { type: Type.INTEGER },
    },
    classification: {
      type: Type.STRING,
      enum: ['essential', 'supporting', 'decorative', 'uncertain'],
    },
  },
  required: [
    'title',
    'visualType',
    'visibleDescription',
    'inferredMeaning',
    'educationalTakeaway',
    'confidence',
    'classification',
  ],
};

function buildVisualSystemInstruction(conciseMode: boolean): string {
  const brevityRule = conciseMode
    ? 'Keep descriptions crisp and focus strictly on core educational elements.'
    : 'Provide clear, structured educational descriptions useful for active learning and concept understanding.';

  return [
    'You analyze an educational visual (diagram, flowchart, chart, graph, illustration, or table) extracted from a PDF study document.',
    'STRICT EPISTEMIC HONESTY RULES:',
    '1. visibleDescription MUST describe ONLY what is directly visible in the image (shapes, arrows, axes, readable text/labels, structure).',
    '2. inferredMeaning MUST explain what can reasonably be inferred by combining the image with the provided textual context.',
    '3. undeterminedAspects MUST explicitly list anything unclear, unreadable, cropped, or not determinable from the visual.',
    '4. NEVER invent labels, numbers, data values, arrows, or relationships that are not visibly present in the image or explicitly supported by the provided context.',
    '5. Only include slugs in relatedTopicSlugs and relatedConceptSlugs from the candidate list when genuinely supported by the visual; leave empty if the visual provides broader standalone context or does not match a listed concept.',
    '6. Classify the visual honestly as essential, supporting, decorative, or uncertain.',
    brevityRule,
  ].join(' ');
}

function buildVisualPromptText(
  candidate: VisualCandidateEvaluation,
  topics: RawTopicDraft[],
  concepts: RawConceptDraft[],
): string {
  const topicMap = new Map(topics.map((t) => [t.slug, t.title]));
  const conceptMap = new Map(concepts.map((c) => [c.slug, c.title]));

  const lines = [
    `Occurrence pages: ${candidate.pageNumbers.join(', ')}`,
    `Primary extraction type: ${candidate.primaryOccurrence.assetType} (${candidate.asset.width}x${candidate.asset.height}px)`,
    `Initial selection classification: ${candidate.classification}`,
  ];

  if (candidate.captions.length > 0) {
    lines.push(`Captions: ${candidate.captions.join(' | ')}`);
  }
  if (candidate.matchedTextReferences.length > 0) {
    const refs = candidate.matchedTextReferences
      .map((r) => `${r.label} (${r.kind}, page ${r.pageNumber})`)
      .join('; ');
    lines.push(`Text references to visuals on this page: ${refs}`);
  }
  if (candidate.candidateTopicSlugs.length > 0) {
    const topicList = candidate.candidateTopicSlugs
      .map((slug) => `${slug} (${topicMap.get(slug) ?? slug})`)
      .join(', ');
    lines.push(`Candidate topic slugs: ${topicList}`);
  }
  if (candidate.candidateConceptSlugs.length > 0) {
    const conceptList = candidate.candidateConceptSlugs
      .map((slug) => `${slug} (${conceptMap.get(slug) ?? slug})`)
      .join(', ');
    lines.push(`Candidate concept slugs: ${conceptList}`);
  }
  if (candidate.surroundingText.length > 0) {
    lines.push('', 'Surrounding page text:', candidate.surroundingText);
  }

  return lines.join('\n');
}

export function validateVisualAnalysisOutput(
  raw: unknown,
  allowedPageNumbers: number[],
): ValidatedGeminiVisualResponse {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ContentStructuringError(
      'INVALID_STRUCTURED_OUTPUT',
      422,
      'Multimodal visual analysis response must be a JSON object',
    );
  }

  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  const visibleDescription =
    typeof obj.visibleDescription === 'string'
      ? obj.visibleDescription.trim()
      : '';
  const inferredMeaning =
    typeof obj.inferredMeaning === 'string' ? obj.inferredMeaning.trim() : '';
  const educationalTakeaway =
    typeof obj.educationalTakeaway === 'string'
      ? obj.educationalTakeaway.trim()
      : '';

  if (!title || !visibleDescription || !educationalTakeaway) {
    throw new ContentStructuringError(
      'INVALID_STRUCTURED_OUTPUT',
      422,
      'Multimodal visual analysis response is missing required fields (title, visibleDescription, educationalTakeaway)',
    );
  }

  const rawType =
    typeof obj.visualType === 'string' ? obj.visualType.trim().toLowerCase() : '';
  if (!VALID_VISUAL_TYPES.has(rawType as VisualInterpretationType)) {
    throw new ContentStructuringError(
      'INVALID_STRUCTURED_OUTPUT',
      422,
      `Invalid visualType "${String(obj.visualType)}" in multimodal visual analysis`,
    );
  }

  const rawClassification =
    typeof obj.classification === 'string'
      ? obj.classification.trim().toLowerCase()
      : '';
  if (!VALID_CLASSIFICATIONS.has(rawClassification as VisualClassification)) {
    throw new ContentStructuringError(
      'INVALID_STRUCTURED_OUTPUT',
      422,
      `Invalid classification "${String(obj.classification)}" in multimodal visual analysis`,
    );
  }

  const rawConfidence =
    typeof obj.confidence === 'string' ? obj.confidence.trim().toLowerCase() : '';
  if (!VALID_CONFIDENCES.has(rawConfidence as VisualInterpretationConfidence)) {
    throw new ContentStructuringError(
      'INVALID_STRUCTURED_OUTPUT',
      422,
      `Invalid confidence "${String(obj.confidence)}" in multimodal visual analysis`,
    );
  }

  const toStringList = (val: unknown, maxItems: number, maxLen: number): string[] => {
    if (!Array.isArray(val)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of val) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim().slice(0, maxLen);
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      out.push(trimmed);
      if (out.length >= maxItems) break;
    }
    return out;
  };

  const componentRelationships: IVisualComponentRelationship[] = [];
  if (Array.isArray(obj.componentRelationships)) {
    for (const item of obj.componentRelationships) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const from = typeof rec.from === 'string' ? rec.from.trim().slice(0, 200) : '';
      const to = typeof rec.to === 'string' ? rec.to.trim().slice(0, 200) : '';
      const relation =
        typeof rec.relation === 'string' ? rec.relation.trim().slice(0, 300) : '';
      if (from && to && relation) {
        componentRelationships.push({ from, to, relation });
        if (componentRelationships.length >= 20) break;
      }
    }
  }

  const allowedPages = new Set(allowedPageNumbers);
  const rawPages = Array.isArray(obj.sourcePageNumbers)
    ? obj.sourcePageNumbers
    : [];
  const sourcePageNumbers = [
    ...new Set(
      rawPages.filter(
        (p): p is number =>
          typeof p === 'number' && Number.isInteger(p) && allowedPages.has(p),
      ),
    ),
  ].sort((a, b) => a - b);

  return {
    title: title.slice(0, 250),
    visualType: rawType as VisualInterpretationType,
    visibleDescription: visibleDescription.slice(0, 3000),
    inferredMeaning: inferredMeaning.slice(0, 2000),
    undeterminedAspects: toStringList(obj.undeterminedAspects, 10, 300),
    labelsAndComponents: toStringList(obj.labelsAndComponents, 25, 200),
    componentRelationships,
    educationalTakeaway: educationalTakeaway.slice(0, 2000),
    relatedTopicSlugs: toStringList(obj.relatedTopicSlugs, 10, 120).map((s) =>
      s.toLowerCase(),
    ),
    relatedConceptSlugs: toStringList(obj.relatedConceptSlugs, 15, 120).map(
      (s) => s.toLowerCase(),
    ),
    confidence: rawConfidence as VisualInterpretationConfidence,
    sourcePageNumbers:
      sourcePageNumbers.length > 0 ? sourcePageNumbers : [...allowedPages].sort((a, b) => a - b),
    classification: rawClassification as VisualClassification,
  };
}

async function readStreamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

/**
 * Loads the stored visual asset without mutating it on disk, and optionally
 * downscales an in-memory delivery copy to match the target resolution tier.
 */
async function loadAndPrepareVisualBuffer(
  storage: VisualAssetStorage,
  storageKey: string,
  mimeType: string,
  width: number,
  height: number,
  resolutionTier: VisualResolutionTier,
): Promise<{ buffer: Buffer; mimeType: string }> {
  const stream = await storage.openReadStream(storageKey);
  const original = await readStreamToBuffer(stream);
  const maxPx = RESOLUTION_MAX_PX[resolutionTier];

  if (Math.max(width, height) <= maxPx) {
    return { buffer: original, mimeType };
  }

  try {
    const pipeline = sharp(original).resize({
      width: maxPx,
      height: maxPx,
      fit: 'inside',
      withoutEnlargement: true,
    });
    const resized =
      mimeType === 'image/webp'
        ? await pipeline.webp({ quality: 82 }).toBuffer()
        : mimeType === 'image/jpeg'
          ? await pipeline.jpeg({ quality: 85 }).toBuffer()
          : await pipeline.png({ compressionLevel: 7 }).toBuffer();
    return { buffer: resized, mimeType };
  } catch {
    // Fallback to original bytes if sharp cannot decode (e.g. minimal fixture buffer)
    return { buffer: original, mimeType };
  }
}

async function persistVisualUsageRecord(params: {
  input: ContentStructuringInput;
  assetId: string;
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
    stage: VISUAL_ANALYSIS_STAGE_NAME,
    chunkId: `visual-${params.assetId}`,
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

function buildBudgetSkippedDraft(
  candidate: VisualCandidateEvaluation,
): RawVisualInterpretationDraft {
  const fallbackTitle =
    candidate.captions[0] ??
    candidate.matchedTextReferences[0]?.label ??
    `Visual on page ${candidate.pageNumbers[0] ?? 1}`;
  const fallbackType: VisualInterpretationType =
    candidate.matchedTextReferences[0]?.kind ?? 'figure';

  return {
    materialVisualAssetId: candidate.asset.id,
    occurrenceIds: candidate.asset.occurrences.map((o) => o.id),
    primaryOccurrenceId: candidate.primaryOccurrence.id,
    analysisStatus: 'budget_skipped',
    classification: candidate.classification,
    resolutionTier: candidate.resolutionTier,
    title: fallbackTitle.slice(0, 250),
    visualType: fallbackType,
    visibleDescription: '',
    inferredMeaning: '',
    undeterminedAspects: [
      'Visual analysis was skipped because the remaining structuring budget was insufficient.',
    ],
    labelsAndComponents: [],
    componentRelationships: [],
    educationalTakeaway: '',
    confidence: 'low',
    relatedTopicSlugs: candidate.candidateTopicSlugs,
    relatedConceptSlugs: [],
    sourcePages: candidate.pageNumbers.map((pageNumber) => ({
      pageNumber,
      confidence: 'low',
    })),
  };
}

export interface AnalyzeSelectedVisualsParams {
  input: ContentStructuringInput;
  selectedCandidates: VisualCandidateEvaluation[];
  topics: RawTopicDraft[];
  concepts: RawConceptDraft[];
  profile: StructuringProfileConfig;
  budgetGuard: BudgetGuard;
  client: GeminiClient;
  router: ModelRouter;
  stageCache: StageCacheService | null;
  visualStorage: VisualAssetStorage;
  overheadTokens: number;
  clock: () => Date;
}

export interface AnalyzeSelectedVisualsResult {
  interpretations: RawVisualInterpretationDraft[];
  visualsAnalyzed: number;
  visualsSkippedBudget: number;
  visualCoverageIncomplete: boolean;
  cacheHits: number;
  cacheMisses: number;
}

/**
 * Analyzes selected visual candidates with multimodal Gemini requests, reusing
 * the generation's durable budget guard, stage cache, and model routing.
 *
 * If the budget prevents analyzing a selected visual, preserves its metadata
 * and source references with `analysisStatus: 'budget_skipped'` and marks
 * `visualCoverageIncomplete: true` rather than fabricating understanding.
 */
export async function analyzeSelectedVisuals(
  params: AnalyzeSelectedVisualsParams,
): Promise<AnalyzeSelectedVisualsResult> {
  const {
    input,
    selectedCandidates,
    topics,
    concepts,
    profile,
    budgetGuard,
    client,
    router,
    stageCache,
    visualStorage,
    overheadTokens,
    clock,
  } = params;

  if (selectedCandidates.length === 0) {
    return {
      interpretations: [],
      visualsAnalyzed: 0,
      visualsSkippedBudget: 0,
      visualCoverageIncomplete: false,
      cacheHits: 0,
      cacheMisses: 0,
    };
  }

  const route = router.selectRoute('visual_analysis', profile);
  const pricing = resolveModelPricing(route.modelId, clock());
  const systemInstruction = buildVisualSystemInstruction(profile.conciseMode);
  const canUseCache = Boolean(
    stageCache && input.userId && Types.ObjectId.isValid(input.userId),
  );
  const allMaterialPages = input.pages.map((p) => p.pageNumber);

  const interpretations: RawVisualInterpretationDraft[] = [];
  let visualsAnalyzed = 0;
  let visualsSkippedBudget = 0;
  let cacheHits = 0;
  let cacheMisses = 0;

  for (let i = 0; i < selectedCandidates.length; i++) {
    if (input.signal?.aborted) {
      throw new ContentStructuringError(
        'STRUCTURING_FAILED',
        503,
        'Structuring cancelled during shutdown',
      );
    }

    const candidate = selectedCandidates[i];
    const resolutionTier: VisualResolutionTier =
      candidate.resolutionTier ?? 'low';
    const promptText = buildVisualPromptText(candidate, topics, concepts);
    const allowedPages = [
      ...new Set([...candidate.pageNumbers, ...allMaterialPages]),
    ];

    const cacheContentHash = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          assetContentHash: candidate.asset.contentHash,
          resolutionTier,
          captions: candidate.captions,
          candidateTopicSlugs: [...candidate.candidateTopicSlugs].sort(),
          candidateConceptSlugs: [...candidate.candidateConceptSlugs].sort(),
          surroundingTextHash: crypto
            .createHash('sha256')
            .update(candidate.surroundingText)
            .digest('hex'),
        }),
      )
      .digest('hex');

    const configAffectingOutput = {
      thinkingLevel: route.thinkingLevel,
      conciseMode: profile.conciseMode,
      maxOutputTokens: route.maxOutputTokens,
      resolutionTier,
    };

    const computeVisualFromGemini = async (): Promise<
      | { status: 'analyzed'; value: ValidatedGeminiVisualResponse }
      | { status: 'budget_skipped' }
    > => {
      const prepared = await loadAndPrepareVisualBuffer(
        visualStorage,
        candidate.asset.storageKey,
        candidate.asset.mimeType,
        candidate.asset.width,
        candidate.asset.height,
        resolutionTier,
      );

      const multimodalParts: Part[] = [
        { text: promptText },
        {
          inlineData: {
            mimeType: prepared.mimeType,
            data: prepared.buffer.toString('base64'),
          },
        },
      ];

      let countedInputTokens = 0;
      let reservation: BudgetReservation;
      const estimatedVisualTokens =
        (resolutionTier === 'high' ? 1400 : resolutionTier === 'medium' ? 950 : 650) +
        route.maxOutputTokens;
      const dailyQuota = await reserveDailyAiQuota({
        userId: input.userId,
        estimatedTokens: estimatedVisualTokens,
        now: clock(),
      });

      try {
        reservation = await budgetGuard.reserveAtomically({
          stage: VISUAL_ANALYSIS_STAGE_NAME,
          modelId: route.modelId,
          countInputTokens: async () => {
            countedInputTokens = await client.countTokens({
              modelId: route.modelId,
              contents: multimodalParts,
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
          await persistVisualUsageRecord({
            input,
            assetId: candidate.asset.id,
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
            errorCode: 'BUDGET_EXCEEDED',
            durationMs: 0,
          });
          return { status: 'budget_skipped' };
        }
        throw error;
      }

      const startedAt = Date.now();
      try {
        const response = await client.generateStructuredJson({
          modelId: route.modelId,
          contents: multimodalParts,
          systemInstruction,
          responseSchema: VISUAL_ANALYSIS_RESPONSE_SCHEMA,
          maxOutputTokens: reservation.maxOutputTokens,
          thinkingLevel: route.thinkingLevel,
          mediaResolution: resolutionTier,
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
          await persistVisualUsageRecord({
            input,
            assetId: candidate.asset.id,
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
            'Gemini returned malformed JSON for multimodal visual analysis',
          );
        }

        let validated: ValidatedGeminiVisualResponse;
        try {
          validated = validateVisualAnalysisOutput(parsedJson, allowedPages);
        } catch (validationError) {
          await persistVisualUsageRecord({
            input,
            assetId: candidate.asset.id,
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

        await persistVisualUsageRecord({
          input,
          assetId: candidate.asset.id,
          modelId: route.modelId,
          profileName: profile.name,
          reconciled,
          cacheStatus: 'miss',
          incompleteCoverage: false,
          outcome: 'succeeded',
          errorCode: null,
          durationMs: response.durationMs,
        });

        return { status: 'analyzed', value: validated };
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
            await persistVisualUsageRecord({
              input,
              assetId: candidate.asset.id,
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
            await persistVisualUsageRecord({
              input,
              assetId: candidate.asset.id,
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

    let analyzedValue: ValidatedGeminiVisualResponse | null = null;
    let wasBudgetSkipped = false;

    if (canUseCache && stageCache && !input.bypassCache) {
      const cacheStartedAt = Date.now();
      const cacheParams = {
        userId: input.userId!,
        materialId: input.materialId,
        inputContentHash: cacheContentHash,
        stage: VISUAL_ANALYSIS_STAGE_NAME,
        promptVersion: VISUAL_ANALYSIS_PROMPT_VERSION,
        schemaVersion: VISUAL_ANALYSIS_SCHEMA_VERSION,
        modelId: route.modelId,
        profile: profile.name,
        configAffectingOutput,
      };

      const cached = await stageCache.get<ValidatedGeminiVisualResponse>(
        cacheParams,
        (raw) => validateVisualAnalysisOutput(raw, allowedPages),
      );

      if (cached.hit) {
        analyzedValue = cached.value;
        cacheHits += 1;
        await persistVisualUsageRecord({
          input,
          assetId: candidate.asset.id,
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
          estimatedTokensAvoided:
            resolutionTier === 'high' ? 1400 : resolutionTier === 'medium' ? 950 : 650,
        });
      } else {
        cacheMisses += 1;
        const computed = await computeVisualFromGemini();
        if (computed.status === 'budget_skipped') {
          wasBudgetSkipped = true;
        } else {
          const stored = await stageCache.set(
            cacheParams,
            computed.value as unknown as Record<string, unknown>,
            (raw) =>
              validateVisualAnalysisOutput(
                raw,
                allowedPages,
              ) as unknown as Record<string, unknown>,
          );
          analyzedValue = stored.value as unknown as ValidatedGeminiVisualResponse;
        }
      }
    } else {
      cacheMisses += 1;
      const computed = await computeVisualFromGemini();
      if (computed.status === 'budget_skipped') {
        wasBudgetSkipped = true;
      } else {
        analyzedValue = computed.value;
      }
    }

    if (wasBudgetSkipped || !analyzedValue) {
      visualsSkippedBudget += 1;
      interpretations.push(buildBudgetSkippedDraft(candidate));
    } else {
      visualsAnalyzed += 1;
      interpretations.push({
        materialVisualAssetId: candidate.asset.id,
        occurrenceIds: candidate.asset.occurrences.map((o) => o.id),
        primaryOccurrenceId: candidate.primaryOccurrence.id,
        analysisStatus: 'analyzed',
        classification: analyzedValue.classification,
        resolutionTier,
        title: analyzedValue.title,
        visualType: analyzedValue.visualType,
        visibleDescription: analyzedValue.visibleDescription,
        inferredMeaning: analyzedValue.inferredMeaning,
        undeterminedAspects: analyzedValue.undeterminedAspects,
        labelsAndComponents: analyzedValue.labelsAndComponents,
        componentRelationships: analyzedValue.componentRelationships,
        educationalTakeaway: analyzedValue.educationalTakeaway,
        confidence: analyzedValue.confidence,
        relatedTopicSlugs: analyzedValue.relatedTopicSlugs,
        relatedConceptSlugs: analyzedValue.relatedConceptSlugs,
        sourcePages: analyzedValue.sourcePageNumbers.map((pageNumber) => ({
          pageNumber,
          confidence: analyzedValue.confidence,
        })),
      });
    }

    await input.onProgress?.({
      stage: 'visual_analysis',
      visualCandidatesTotal: selectedCandidates.length,
      visualsAnalyzed,
      visualsSkippedBudget,
      visualCoverageIncomplete: visualsSkippedBudget > 0,
    });
  }

  return {
    interpretations,
    visualsAnalyzed,
    visualsSkippedBudget,
    visualCoverageIncomplete: visualsSkippedBudget > 0,
    cacheHits,
    cacheMisses,
  };
}
