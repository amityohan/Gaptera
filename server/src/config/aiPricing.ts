import { ContentStructuringError } from '../services/structuring/structuring.types.js';

export interface ModelPricingRate {
  readonly modelId: string;
  readonly pricingVersion: string;
  readonly effectiveFrom: Date;
  readonly effectiveUntil: Date | null;
  readonly inputPerMillionUsd: number;
  readonly outputPerMillionUsd: number;
  readonly cachedInputPerMillionUsd: number;
}

export interface TokenCostBreakdownInput {
  inputTokens: number;
  outputTokens: number;
  cachedTokens?: number;
}

/**
 * Versioned paid-equivalent pricing schedules (USD per 1M tokens), kept separate
 * from business logic so rate transitions (e.g., Jan 1, 2027) apply predictably.
 */
export const AI_PRICING_TABLE: readonly ModelPricingRate[] = [
  {
    modelId: 'gemini-3.1-flash-lite',
    pricingVersion: '2026-12-v1',
    effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
    effectiveUntil: null,
    inputPerMillionUsd: 0.25,
    outputPerMillionUsd: 1.5,
    cachedInputPerMillionUsd: 0.025,
  },
  {
    modelId: 'gemini-3.8-flash',
    pricingVersion: '2026-12-promo',
    effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
    effectiveUntil: new Date('2026-12-31T23:59:59.999Z'),
    inputPerMillionUsd: 0.75,
    outputPerMillionUsd: 3.75,
    cachedInputPerMillionUsd: 0.075,
  },
  {
    modelId: 'gemini-3.8-flash',
    pricingVersion: '2027-01-std',
    effectiveFrom: new Date('2027-01-01T00:00:00.000Z'),
    effectiveUntil: null,
    inputPerMillionUsd: 1.5,
    outputPerMillionUsd: 7.5,
    cachedInputPerMillionUsd: 0.15,
  },
];

function roundUsd(amount: number): number {
  return Math.round(amount * 1e8) / 1e8;
}

export function resolveModelPricing(
  modelId: string,
  asOf: Date = new Date(),
  pricingTable: readonly ModelPricingRate[] = AI_PRICING_TABLE,
): ModelPricingRate {
  const normalized = modelId.trim();
  const candidates = pricingTable.filter((entry) => entry.modelId === normalized);

  if (candidates.length === 0) {
    throw new ContentStructuringError(
      'MODEL_UNSUPPORTED',
      422,
      `Unsupported Gemini model identifier "${normalized}"`,
    );
  }

  const timestamp = asOf.getTime();
  const active = candidates.find(
    (entry) =>
      timestamp >= entry.effectiveFrom.getTime() &&
      (entry.effectiveUntil === null ||
        timestamp <= entry.effectiveUntil.getTime()),
  );

  if (active) {
    return active;
  }

  // Fallback to latest defined schedule for the model if date precedes all schedules.
  return candidates[candidates.length - 1];
}

export function calculateTokenCostUsd(
  rate: ModelPricingRate,
  usage: TokenCostBreakdownInput,
): number {
  const totalInput = Math.max(0, usage.inputTokens);
  const cachedTokens = Math.min(totalInput, Math.max(0, usage.cachedTokens ?? 0));
  const nonCachedInput = totalInput - cachedTokens;
  const outputTokens = Math.max(0, usage.outputTokens);

  const nonCachedCost = (nonCachedInput / 1_000_000) * rate.inputPerMillionUsd;
  const cachedCost = (cachedTokens / 1_000_000) * rate.cachedInputPerMillionUsd;
  const outputCost = (outputTokens / 1_000_000) * rate.outputPerMillionUsd;

  return roundUsd(nonCachedCost + cachedCost + outputCost);
}
