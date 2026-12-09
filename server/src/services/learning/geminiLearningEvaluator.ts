import crypto from 'node:crypto';
import { Type, type Schema } from '@google/genai';
import { Types } from 'mongoose';
import { resolveModelPricing } from '../../config/aiPricing.js';
import {
  resolveStructuringProfile,
  type StructuringProfileConfig,
} from '../../config/structuringProfiles.js';
import {
  AiUsageRecord,
  type AiUsageCacheStatus,
  type AiUsageOutcome,
} from '../../models/aiUsageRecord.model.js';
import type {
  ConceptGapStatus,
  EvaluationConfidence,
} from '../../models/learningSession.model.js';
import {
  MaterialBudgetGuard,
  type BudgetReservation,
  type ReconciledUsageResult,
} from '../ai/budgetGuard.service.js';
import {
  GeminiRequestError,
  geminiClient,
  type GeminiClient,
} from '../ai/geminiClient.js';
import { modelRouter, type ModelRouter } from '../ai/modelRouter.js';
import {
  reserveDailyAiQuota,
  type DailyQuotaReservation,
} from '../ai/quotaGuard.service.js';
import {
  stageCacheService,
  type StageCacheService,
} from '../structuring/stageCache.service.js';
import { ContentStructuringError } from '../structuring/structuring.types.js';
import { estimateTokensConservatively } from '../structuring/textPreprocessor.js';
import { computeGroundedEvaluationScores } from './evaluationScoring.js';
import {
  LearningEvaluationError,
  type LearningEvaluationInput,
  type LearningEvaluationProvider,
  type ValidatedConceptAssessmentDraft,
  type ValidatedLearningEvaluation,
} from './learningEvaluation.types.js';

export const LEARNING_EVALUATION_STAGE_NAME = 'learning_evaluation';
export const LEARNING_EVALUATION_PROMPT_VERSION = 'learning-eval-v2';
export const LEARNING_EVALUATION_SCHEMA_VERSION = 'learning-eval-schema-v1';
export const LEARNING_EVALUATION_RUBRIC_VERSION = 'feynman-rubric-v1';
export const EVALUATION_MAX_INPUT_TOKENS = 24_000;
export const EVALUATION_MAX_OUTPUT_TOKENS = 2_048;
export const EVALUATION_MAX_COST_USD = 0.05;

const VALID_GAP_STATUSES = new Set<ConceptGapStatus>([
  'covered',
  'partial',
  'incorrect',
  'missing',
]);

const VALID_CONFIDENCES = new Set<EvaluationConfidence>([
  'high',
  'medium',
  'low',
]);

export const LEARNING_EVALUATION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    scores: {
      type: Type.OBJECT,
      properties: {
        correctness: { type: Type.NUMBER },
        completeness: { type: Type.NUMBER },
        clarity: { type: Type.NUMBER },
        conceptualConnections: { type: Type.NUMBER },
      },
      required: [
        'correctness',
        'completeness',
        'clarity',
        'conceptualConnections',
      ],
    },
    conceptAssessments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          conceptId: { type: Type.STRING },
          status: {
            type: Type.STRING,
            enum: ['covered', 'partial', 'incorrect', 'missing'],
          },
          confidence: {
            type: Type.STRING,
            enum: ['high', 'medium', 'low'],
          },
          reasoning: { type: Type.STRING },
          whatStudentGotRight: { type: Type.STRING },
          whatIsMissingOrIncorrect: { type: Type.STRING },
          sourcePages: {
            type: Type.ARRAY,
            items: { type: Type.INTEGER },
          },
        },
        required: ['conceptId', 'status', 'confidence', 'reasoning'],
      },
    },
    strengths: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    knowledgeGaps: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    improvementSuggestions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    uncertainClaims: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    'scores',
    'conceptAssessments',
    'strengths',
    'knowledgeGaps',
    'improvementSuggestions',
  ],
};

function buildEvaluationSystemInstruction(): string {
  return [
    'You evaluate a student explanation written from memory using the Feynman technique against Gaptera structured learning material.',
    'STRICT EVALUATION RULES:',
    '1. Judge strictly against the provided structured concepts, key terms, relationships, and visual interpretations. Do NOT invent facts or use unsupported outside knowledge.',
    '2. Do NOT penalize the student for using different terminology or paraphrasing when their conceptual understanding is accurate.',
    '3. Do NOT reward keyword matching or buzzwords without genuine conceptual explanation.',
    '4. Assess EVERY target conceptId exactly once using one of: "covered" (correctly and sufficiently explained), "partial" (some understanding, important details missing), "incorrect" (substantive misunderstanding or contradiction), or "missing" (not addressed at all).',
    '5. Clearly distinguish between "missing" (unaddressed) and "incorrect" (attempted but wrong). Missing concepts affect completeness but are not factual errors.',
    '6. If the student makes a claim that the provided material does not contain enough evidence to confirm or refute, record it in uncertainClaims rather than inventing a judgment.',
    '7. Provide concrete, constructive strengths, knowledgeGaps, and actionable improvementSuggestions.',
  ].join(' ');
}

/**
 * Computes a strict, exact SHA-256 fingerprint over the full evaluation context
 * and exact student explanation text. Never uses approximate semantic matching.
 */
export function buildEvaluationInputHash(
  input: LearningEvaluationInput,
): string {
  const canonicalPayload = {
    generationVersion: input.generationVersion,
    scopeType: input.scopeType,
    topicTitle: input.topicTitle,
    topicSummary: input.topicSummary,
    explanationText: input.explanationText,
    targetConcepts: input.targetConcepts.map((c) => ({
      conceptId: c.conceptId,
      slug: c.slug,
      title: c.title,
      explanation: c.explanation,
      keyPoints: c.keyPoints,
      keyTerms: c.keyTerms,
      sourcePages: c.sourcePages,
      visualContext: c.visualContext,
    })),
    relationships: input.relationships.map((r) => ({
      sourceConceptTitle: r.sourceConceptTitle,
      targetConceptTitle: r.targetConceptTitle,
      type: r.type,
      rationale: r.rationale,
    })),
    visuals: input.visuals.map((v) => ({
      title: v.title,
      visualType: v.visualType,
      visibleDescription: v.visibleDescription,
      educationalTakeaway: v.educationalTakeaway,
      labelsAndComponents: v.labelsAndComponents,
      sourcePages: v.sourcePages,
    })),
  };

  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalPayload))
    .digest('hex');
}

function buildEvaluationPrompt(input: LearningEvaluationInput): string {
  const lines: string[] = [
    `Topic: ${input.topicTitle}`,
    ...(input.topicSummary ? [`Summary: ${input.topicSummary}`] : []),
    `Scope: ${input.scopeType}`,
    '',
    '=== REFERENCE CONCEPTS ===',
  ];

  // Track visual titles already rendered in the top-level visuals section to avoid duplication
  const topLevelVisualTitles = new Set(
    input.visuals.map((v) => v.title.trim().toLowerCase()),
  );

  for (const c of input.targetConcepts) {
    lines.push(`- id: ${c.conceptId} | title: ${c.title}`);
    lines.push(`  explanation: ${c.explanation}`);
    if (c.keyPoints.length > 0) {
      lines.push(`  keyPoints: ${c.keyPoints.join(' | ')}`);
    }
    if (c.keyTerms.length > 0) {
      lines.push(
        `  keyTerms: ${c.keyTerms.map((kt) => `${kt.term}: ${kt.definition}`).join(' ; ')}`,
      );
    }
    if (c.sourcePages.length > 0) {
      lines.push(`  pages: ${c.sourcePages.join(',')}`);
    }
    const uniqueConceptVisuals = c.visualContext.filter(
      (vc) => !topLevelVisualTitles.has(vc.title.trim().toLowerCase()),
    );
    if (uniqueConceptVisuals.length > 0) {
      lines.push(
        `  visuals: ${uniqueConceptVisuals.map((v) => `${v.title} (${v.visualType}): ${v.takeaway}`).join(' | ')}`,
      );
    }
  }

  if (input.relationships.length > 0) {
    lines.push('', '=== RELATIONSHIPS ===');
    for (const r of input.relationships) {
      lines.push(
        `- ${r.sourceConceptTitle} --[${r.type}]--> ${r.targetConceptTitle}${r.rationale ? `: ${r.rationale}` : ''}`,
      );
    }
  }

  if (input.visuals.length > 0) {
    lines.push('', '=== VISUAL INTERPRETATIONS ===');
    for (const v of input.visuals) {
      lines.push(
        `- ${v.title} (${v.visualType}, p.${v.sourcePages.join(',') || 'n/a'}): ${v.educationalTakeaway || v.visibleDescription}`,
      );
      if (v.labelsAndComponents.length > 0) {
        lines.push(`  labels: ${v.labelsAndComponents.join(', ')}`);
      }
    }
  }

  lines.push('', '=== STUDENT EXPLANATION ===', input.explanationText);
  return lines.join('\n');
}

function toStringList(
  raw: unknown,
  maxItems: number,
  maxLen: number,
): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxLen);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Validates Gemini's raw structured evaluation JSON against target concepts and
 * recomputes grounded scores via `computeGroundedEvaluationScores`.
 */
export function validateLearningEvaluationOutput(
  raw: unknown,
  targetConcepts: LearningEvaluationInput['targetConcepts'],
): ValidatedLearningEvaluation {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new LearningEvaluationError(
      'INVALID_EVALUATION_OUTPUT',
      422,
      'Evaluation provider response must be a JSON object',
    );
  }

  const obj = raw as Record<string, unknown>;
  const rawScores = obj.scores as Record<string, unknown> | undefined;
  if (!rawScores || typeof rawScores !== 'object') {
    throw new LearningEvaluationError(
      'INVALID_EVALUATION_OUTPUT',
      422,
      'Evaluation response is missing required dimension scores',
    );
  }

  const scoreFields = [
    'correctness',
    'completeness',
    'clarity',
    'conceptualConnections',
  ] as const;
  for (const field of scoreFields) {
    if (
      typeof rawScores[field] !== 'number' ||
      !Number.isFinite(rawScores[field])
    ) {
      throw new LearningEvaluationError(
        'INVALID_EVALUATION_OUTPUT',
        422,
        `Evaluation response has invalid numeric score for "${field}"`,
      );
    }
  }

  if (!Array.isArray(obj.conceptAssessments)) {
    throw new LearningEvaluationError(
      'INVALID_EVALUATION_OUTPUT',
      422,
      'Evaluation response is missing conceptAssessments array',
    );
  }

  const targetById = new Map(targetConcepts.map((c) => [c.conceptId, c]));
  const assessedById = new Map<string, ValidatedConceptAssessmentDraft>();

  for (const item of obj.conceptAssessments) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const rec = item as Record<string, unknown>;
    const conceptId =
      typeof rec.conceptId === 'string' ? rec.conceptId.trim() : '';
    const target = targetById.get(conceptId);
    if (!target || assessedById.has(conceptId)) {
      continue;
    }

    const status =
      typeof rec.status === 'string' ? rec.status.trim().toLowerCase() : '';
    if (!VALID_GAP_STATUSES.has(status as ConceptGapStatus)) {
      throw new LearningEvaluationError(
        'INVALID_EVALUATION_OUTPUT',
        422,
        `Invalid concept gap status "${String(rec.status)}" for concept "${conceptId}"`,
      );
    }

    const confidence =
      typeof rec.confidence === 'string'
        ? rec.confidence.trim().toLowerCase()
        : '';
    if (!VALID_CONFIDENCES.has(confidence as EvaluationConfidence)) {
      throw new LearningEvaluationError(
        'INVALID_EVALUATION_OUTPUT',
        422,
        `Invalid confidence "${String(rec.confidence)}" for concept "${conceptId}"`,
      );
    }

    const reasoning =
      typeof rec.reasoning === 'string' ? rec.reasoning.trim() : '';
    if (!reasoning) {
      throw new LearningEvaluationError(
        'INVALID_EVALUATION_OUTPUT',
        422,
        `Missing reasoning for concept "${conceptId}"`,
      );
    }

    const allowedPages = new Set(target.sourcePages);
    const rawPages = Array.isArray(rec.sourcePages) ? rec.sourcePages : [];
    const filteredPages = [
      ...new Set(
        rawPages.filter(
          (p): p is number =>
            typeof p === 'number' &&
            Number.isInteger(p) &&
            (allowedPages.size === 0 ? p >= 1 : allowedPages.has(p)),
        ),
      ),
    ].sort((a, b) => a - b);

    assessedById.set(conceptId, {
      conceptId,
      conceptTitle: target.title,
      status: status as ConceptGapStatus,
      confidence: confidence as EvaluationConfidence,
      reasoning: reasoning.slice(0, 1200),
      whatStudentGotRight:
        typeof rec.whatStudentGotRight === 'string'
          ? rec.whatStudentGotRight.trim().slice(0, 1000)
          : '',
      whatIsMissingOrIncorrect:
        typeof rec.whatIsMissingOrIncorrect === 'string'
          ? rec.whatIsMissingOrIncorrect.trim().slice(0, 1000)
          : '',
      sourcePages:
        filteredPages.length > 0 ? filteredPages : [...target.sourcePages],
    });
  }

  // Every target concept must be assessed
  const orderedAssessments: ValidatedConceptAssessmentDraft[] = [];
  for (const target of targetConcepts) {
    const assessment = assessedById.get(target.conceptId);
    if (!assessment) {
      throw new LearningEvaluationError(
        'INVALID_EVALUATION_OUTPUT',
        422,
        `Evaluation response omitted assessment for target concept "${target.conceptId}"`,
      );
    }
    orderedAssessments.push(assessment);
  }

  const grounded = computeGroundedEvaluationScores({
    conceptStatuses: orderedAssessments.map((a) => a.status),
    modelScores: {
      correctness: rawScores.correctness as number,
      completeness: rawScores.completeness as number,
      clarity: rawScores.clarity as number,
      conceptualConnections: rawScores.conceptualConnections as number,
    },
  });

  return {
    overallScore: grounded.overallScore,
    scores: grounded.scores,
    conceptAssessments: orderedAssessments,
    strengths: toStringList(obj.strengths, 10, 400),
    knowledgeGaps: toStringList(obj.knowledgeGaps, 10, 400),
    improvementSuggestions: toStringList(obj.improvementSuggestions, 10, 400),
    uncertainClaims: toStringList(obj.uncertainClaims, 10, 400),
  };
}

async function persistEvaluationUsageRecord(params: {
  input: LearningEvaluationInput;
  modelId: string;
  profileName: 'economy' | 'balanced';
  reconciled: ReconciledUsageResult;
  cacheStatus: AiUsageCacheStatus;
  outcome: AiUsageOutcome;
  errorCode: string | null;
  durationMs: number;
  estimatedTokensAvoided?: number;
  retryCount?: number;
}): Promise<void> {
  if (
    !Types.ObjectId.isValid(params.input.userId) ||
    !Types.ObjectId.isValid(params.input.materialId) ||
    params.input.generationVersion < 1
  ) {
    return;
  }

  await AiUsageRecord.create({
    userId: new Types.ObjectId(params.input.userId),
    materialId: new Types.ObjectId(params.input.materialId),
    generationVersion: params.input.generationVersion,
    stage: LEARNING_EVALUATION_STAGE_NAME,
    chunkId: `session-${params.input.sessionId}`,
    provider: 'gemini',
    modelId: params.modelId,
    profile: params.profileName,
    pricingVersion: params.reconciled.pricingVersion,
    cacheStatus: params.cacheStatus,
    incompleteCoverage: false,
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
  }).catch(() => {});
}

export class GeminiLearningEvaluator implements LearningEvaluationProvider {
  constructor(
    private readonly client: GeminiClient = geminiClient,
    private readonly router: ModelRouter = modelRouter,
    private readonly clock: () => Date = () => new Date(),
    private readonly stageCache: StageCacheService | null = stageCacheService,
  ) {}

  get isConfigured(): boolean {
    return this.client.isConfigured;
  }

  async evaluateExplanation(
    input: LearningEvaluationInput,
  ): Promise<ValidatedLearningEvaluation> {
    if (!this.isConfigured) {
      throw new LearningEvaluationError(
        'EVALUATION_PROVIDER_NOT_CONFIGURED',
        503,
        'Learning evaluation provider is not configured',
      );
    }

    const baseProfile = resolveStructuringProfile('balanced');
    const evaluationProfile: StructuringProfileConfig = {
      ...baseProfile,
      maxCostUsd: EVALUATION_MAX_COST_USD,
      maxInputTokens: EVALUATION_MAX_INPUT_TOKENS,
      maxOutputTokens: EVALUATION_MAX_OUTPUT_TOKENS,
      maxOutputTokensPerCall: EVALUATION_MAX_OUTPUT_TOKENS,
      maxRequests: 1,
    };

    const route = this.router.selectRoute(
      'learning_evaluation',
      evaluationProfile,
    );
    const pricing = resolveModelPricing(route.modelId, this.clock());
    const systemInstruction = buildEvaluationSystemInstruction();
    const promptContents = buildEvaluationPrompt(input);
    const estimatedInputTokens =
      estimateTokensConservatively(systemInstruction) +
      estimateTokensConservatively(promptContents);

    const computeFromGemini = async (): Promise<ValidatedLearningEvaluation> => {
      let dailyQuota: DailyQuotaReservation;
      try {
        dailyQuota = await reserveDailyAiQuota({
          userId: input.userId,
          estimatedTokens: estimatedInputTokens + route.maxOutputTokens,
          now: this.clock(),
        });
      } catch (quotaError) {
        if (
          quotaError instanceof ContentStructuringError &&
          quotaError.code === 'PROVIDER_QUOTA_EXCEEDED'
        ) {
          throw new LearningEvaluationError(
            'EVALUATION_BUDGET_EXCEEDED',
            quotaError.statusCode,
            quotaError.message,
          );
        }
        throw quotaError;
      }

      const budgetGuard = new MaterialBudgetGuard(
        evaluationProfile,
        this.clock(),
      );

      let countedInputTokens = 0;
      let reservation: BudgetReservation;
      try {
        reservation = await budgetGuard.reserveAtomically({
          stage: LEARNING_EVALUATION_STAGE_NAME,
          modelId: route.modelId,
          countInputTokens: async () => {
            countedInputTokens = await this.client.countTokens({
              modelId: route.modelId,
              contents: promptContents,
              systemInstruction,
            });
            return countedInputTokens;
          },
          maxOutputTokens: route.maxOutputTokens,
          schemaOverheadTokens: 500,
        });
      } catch (error) {
        await dailyQuota.releasePreDispatch();
        if (
          error instanceof ContentStructuringError &&
          error.code === 'BUDGET_EXCEEDED'
        ) {
          await persistEvaluationUsageRecord({
            input,
            modelId: route.modelId,
            profileName: evaluationProfile.name,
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
            outcome: 'budget_rejected',
            errorCode: 'EVALUATION_BUDGET_EXCEEDED',
            durationMs: 0,
          });
          throw new LearningEvaluationError(
            'EVALUATION_BUDGET_EXCEEDED',
            422,
            'Evaluation input exceeds the configured token or cost limit for a single learning session',
          );
        }
        throw new LearningEvaluationError(
          'EVALUATION_FAILED',
          503,
          'Failed to prepare learning evaluation request',
        );
      }

      const startedAt = Date.now();
      try {
        const response = await this.client.generateStructuredJson({
          modelId: route.modelId,
          contents: promptContents,
          systemInstruction,
          responseSchema: LEARNING_EVALUATION_RESPONSE_SCHEMA,
          maxOutputTokens: reservation.maxOutputTokens,
          thinkingLevel: route.thinkingLevel,
        });

        const reconciled = budgetGuard.reconcile(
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
          await persistEvaluationUsageRecord({
            input,
            modelId: route.modelId,
            profileName: evaluationProfile.name,
            reconciled,
            cacheStatus: 'miss',
            outcome: 'failed',
            errorCode: 'INVALID_EVALUATION_OUTPUT',
            durationMs: response.durationMs,
            retryCount: response.retryCount,
          });
          throw new LearningEvaluationError(
            'INVALID_EVALUATION_OUTPUT',
            422,
            'Evaluation provider returned malformed JSON',
          );
        }

        let validated: ValidatedLearningEvaluation;
        try {
          validated = validateLearningEvaluationOutput(
            parsedJson,
            input.targetConcepts,
          );
        } catch (validationError) {
          await persistEvaluationUsageRecord({
            input,
            modelId: route.modelId,
            profileName: evaluationProfile.name,
            reconciled,
            cacheStatus: 'miss',
            outcome: 'failed',
            errorCode: 'INVALID_EVALUATION_OUTPUT',
            durationMs: response.durationMs,
            retryCount: response.retryCount,
          });
          throw validationError;
        }

        await persistEvaluationUsageRecord({
          input,
          modelId: route.modelId,
          profileName: evaluationProfile.name,
          reconciled,
          cacheStatus: 'miss',
          outcome: 'succeeded',
          errorCode: null,
          durationMs: response.durationMs,
          retryCount: response.retryCount,
        });

        return validated;
      } catch (error) {
        if (error instanceof LearningEvaluationError) {
          throw error;
        }

        const elapsedMs = Math.max(0, Date.now() - startedAt);
        const isTimeoutUncertain =
          error instanceof GeminiRequestError &&
          error.outcomeType === 'timeout_uncertain';

        if (!reservation.settled) {
          if (
            isTimeoutUncertain ||
            (error instanceof GeminiRequestError && error.mayHaveDispatched)
          ) {
            const uncertain = budgetGuard.recordUncertainTimeout(
              reservation,
              isTimeoutUncertain ? undefined : 0.25,
            );
            await persistEvaluationUsageRecord({
              input,
              modelId: route.modelId,
              profileName: evaluationProfile.name,
              reconciled: uncertain,
              cacheStatus: 'miss',
              outcome: isTimeoutUncertain ? 'timeout_uncertain' : 'failed',
              errorCode: isTimeoutUncertain
                ? 'EVALUATION_TIMEOUT'
                : 'EVALUATION_FAILED',
              durationMs: elapsedMs,
            });
          } else {
            budgetGuard.releasePreDispatch(reservation);
            await persistEvaluationUsageRecord({
              input,
              modelId: route.modelId,
              profileName: evaluationProfile.name,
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
              outcome: 'failed',
              errorCode: 'EVALUATION_FAILED',
              durationMs: elapsedMs,
            });
          }
        }

        if (isTimeoutUncertain) {
          throw new LearningEvaluationError(
            'EVALUATION_TIMEOUT',
            504,
            'Learning evaluation timed out. Please try again later.',
          );
        }

        throw new LearningEvaluationError(
          'EVALUATION_FAILED',
          503,
          'Failed to evaluate explanation',
        );
      }
    };

    const canUseCache = Boolean(
      this.stageCache && Types.ObjectId.isValid(input.userId),
    );
    if (!canUseCache || !this.stageCache) {
      return computeFromGemini();
    }

    const cacheStartedAt = Date.now();
    const inputContentHash = buildEvaluationInputHash(input);
    const resolved = await this.stageCache.getOrCompute<
      ValidatedLearningEvaluation & Record<string, unknown>
    >(
      {
        userId: input.userId,
        materialId: input.materialId,
        inputContentHash,
        stage: LEARNING_EVALUATION_STAGE_NAME,
        promptVersion: LEARNING_EVALUATION_PROMPT_VERSION,
        schemaVersion: LEARNING_EVALUATION_SCHEMA_VERSION,
        modelId: route.modelId,
        profile: evaluationProfile.name,
        configAffectingOutput: {
          rubricVersion: LEARNING_EVALUATION_RUBRIC_VERSION,
          thinkingLevel: route.thinkingLevel,
          maxOutputTokens: route.maxOutputTokens,
        },
      },
      (raw) =>
        validateLearningEvaluationOutput(
          raw,
          input.targetConcepts,
        ) as ValidatedLearningEvaluation & Record<string, unknown>,
      async () =>
        (await computeFromGemini()) as ValidatedLearningEvaluation &
          Record<string, unknown>,
    );

    if (resolved.cacheHit) {
      await persistEvaluationUsageRecord({
        input,
        modelId: route.modelId,
        profileName: evaluationProfile.name,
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
        outcome: 'cache_hit',
        errorCode: null,
        durationMs: Math.max(0, Date.now() - cacheStartedAt),
        estimatedTokensAvoided: estimatedInputTokens + 500,
      });
    }

    return resolved.value;
  }
}
