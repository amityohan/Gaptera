import { Type, type Schema } from '@google/genai';
import { Types } from 'mongoose';
import { resolveModelPricing } from '../../config/aiPricing.js';
import { resolveStructuringProfile } from '../../config/structuringProfiles.js';
import { AiUsageRecord, type AiUsageOutcome } from '../../models/aiUsageRecord.model.js';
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
  ContentStructuringError,
  type ContentStructuringInput,
  type ContentStructuringProvider,
  type RawStructuredMaterialDraft,
} from './structuring.types.js';

const STRUCTURED_MATERIAL_RESPONSE_SCHEMA: Schema = {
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
  },
  required: ['topics', 'concepts'],
};

function buildSystemInstruction(conciseMode: boolean): string {
  const detailRule = conciseMode
    ? 'Keep explanations crisp (1-2 concise sentences) and extract essential concepts only.'
    : 'Provide clear active-learning explanations (2-4 sentences) and extract comprehensive concepts, key points, key terms, and cross-concept relationships.';

  return [
    'You structure extracted PDF study pages into a hierarchical learning graph: Topics -> optional Subtopics -> Concepts -> Concept Relationships.',
    'Use lowercase kebab-case identifiers for all slug fields.',
    'Cite exact source page numbers using only page numbers present in the [Page N] markers.',
    'Do not emit duplicate topic slugs, duplicate subtopic slugs within a topic, duplicate concept slugs, self-loop edges, symmetric duplicate "related" edges, or cyclic "prerequisite" graphs.',
    detailRule,
  ].join(' ');
}

function buildTextStructuringPrompt(input: ContentStructuringInput): string {
  const pageBlocks = input.pages.map(
    (page) => `[Page ${page.pageNumber}]\n${page.text.trim() || '(no extracted text)'}`,
  );
  return [
    `Document: ${input.originalFileName} (${input.pageCount} pages)`,
    '',
    ...pageBlocks,
  ].join('\n\n');
}

async function persistUsageRecord(params: {
  input: ContentStructuringInput;
  stage: string;
  modelId: string;
  profileName: 'economy' | 'balanced';
  reconciled: ReconciledUsageResult;
  outcome: AiUsageOutcome;
  errorCode: string | null;
  durationMs: number;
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
    provider: 'gemini',
    modelId: params.modelId,
    profile: params.profileName,
    pricingVersion: params.reconciled.pricingVersion,
    inputTokens: params.reconciled.inputTokens,
    outputTokens: params.reconciled.outputTokens,
    thinkingTokens: params.reconciled.thinkingTokens,
    cachedTokens: params.reconciled.cachedTokens,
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

export class GeminiStructuringProvider implements ContentStructuringProvider {
  constructor(
    private readonly client: GeminiClient = geminiClient,
    private readonly router: ModelRouter = modelRouter,
    private readonly clock: () => Date = () => new Date(),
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
    const budgetGuard = new MaterialBudgetGuard(profile, this.clock());
    const systemInstruction = buildSystemInstruction(profile.conciseMode);
    const promptContents = buildTextStructuringPrompt(input);

    let countedInputTokens = 0;
    let reservation: BudgetReservation;
    try {
      reservation = await budgetGuard.reserveAtomically({
        stage: route.stage,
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
      });
    } catch (error) {
      if (error instanceof ContentStructuringError) {
        await persistUsageRecord({
          input,
          stage: route.stage,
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
        responseSchema: STRUCTURED_MATERIAL_RESPONSE_SCHEMA,
        maxOutputTokens: reservation.maxOutputTokens,
        thinkingLevel: route.thinkingLevel,
      });

      const reconciled = budgetGuard.reconcile(
        reservation,
        response.usageMetadata,
        null,
      );

      let parsed: RawStructuredMaterialDraft;
      try {
        parsed = JSON.parse(response.text) as RawStructuredMaterialDraft;
      } catch {
        await persistUsageRecord({
          input,
          stage: route.stage,
          modelId: route.modelId,
          profileName: profile.name,
          reconciled,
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

      await persistUsageRecord({
        input,
        stage: route.stage,
        modelId: route.modelId,
        profileName: profile.name,
        reconciled,
        outcome: 'succeeded',
        errorCode: null,
        durationMs: response.durationMs,
      });

      return parsed;
    } catch (error) {
      if (error instanceof ContentStructuringError && error.code === 'INVALID_STRUCTURED_OUTPUT' && reservation.settled) {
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
        if (isTimeoutUncertain || (error instanceof GeminiRequestError && error.mayHaveDispatched)) {
          const uncertain = budgetGuard.recordUncertainTimeout(
            reservation,
            isTimeoutUncertain ? undefined : 0.25,
          );
          await persistUsageRecord({
            input,
            stage: route.stage,
            modelId: route.modelId,
            profileName: profile.name,
            reconciled: uncertain,
            outcome: isTimeoutUncertain ? 'timeout_uncertain' : 'failed',
            errorCode,
            durationMs: elapsedMs,
          });
        } else {
          budgetGuard.releasePreDispatch(reservation);
          await persistUsageRecord({
            input,
            stage: route.stage,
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
            outcome: 'failed',
            errorCode,
            durationMs: elapsedMs,
          });
        }
      }

      throw error;
    }
  }
}
