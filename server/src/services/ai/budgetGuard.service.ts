import {
  calculateTokenCostUsd,
  resolveModelPricing,
  type ModelPricingRate,
} from '../../config/aiPricing.js';
import type { StructuringProfileConfig } from '../../config/structuringProfiles.js';
import type { IModalityTokenCount } from '../../models/aiUsageRecord.model.js';
import { ContentStructuringError } from '../structuring/structuring.types.js';

export const DEFAULT_SCHEMA_OVERHEAD_ALLOWANCE_TOKENS = 500;
export const DEFAULT_TIMEOUT_UNCERTAIN_OUTPUT_FRACTION = 0.5;

export interface RawGeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  cachedContentTokenCount?: number;
  totalTokenCount?: number;
  promptTokensDetails?: Array<{
    modality?: string;
    tokenCount?: number;
  }>;
}

export interface BudgetReservation {
  readonly id: string;
  readonly stage: string;
  readonly modelId: string;
  readonly pricingRate: ModelPricingRate;
  readonly estimatedInputTokens: number;
  readonly schemaOverheadTokens: number;
  readonly maxOutputTokens: number;
  readonly estimatedInputCostUsd: number;
  readonly reservedOutputCostUsd: number;
  readonly totalReservedCostUsd: number;
  settled: boolean;
}

export interface ReconciledUsageResult {
  pricingVersion: string;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cachedTokens: number;
  modalityTokenBreakdown: IModalityTokenCount[];
  estimatedCostUsd: number;
  actualBilledCostUsd: number | null;
  reservedCostUsd: number;
  uncertainCostUsd: number;
}

export interface BudgetSnapshot {
  profile: StructuringProfileConfig['name'];
  maxCostUsd: number;
  spentEstimatedUsd: number;
  uncertainCostUsd: number;
  activeReservedUsd: number;
  remainingBudgetUsd: number;
  requestsMade: number;
  maxRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalThinkingTokens: number;
  totalCachedTokens: number;
}

export interface BudgetGuard {
  reserveAtomically(params: {
    stage: string;
    modelId: string;
    countInputTokens: () => Promise<number>;
    maxOutputTokens: number;
    schemaOverheadTokens?: number;
  }): Promise<BudgetReservation>;
  reconcile(
    reservation: BudgetReservation,
    usageMetadata?: RawGeminiUsageMetadata,
    actualBilledCostUsd?: number | null,
  ): Promise<ReconciledUsageResult> | ReconciledUsageResult;
  recordUncertainTimeout(
    reservation: BudgetReservation,
    outputRiskFraction?: number,
  ): Promise<ReconciledUsageResult> | ReconciledUsageResult;
  releasePreDispatch(reservation: BudgetReservation): Promise<void> | void;
  getSnapshot(): Promise<BudgetSnapshot> | BudgetSnapshot;
}

export interface ComputedReservationAmounts {
  rate: ModelPricingRate;
  schemaOverheadTokens: number;
  estimatedInputTokens: number;
  maxOutputTokens: number;
  estimatedInputCostUsd: number;
  reservedOutputCostUsd: number;
  totalReservedCostUsd: number;
}

export function roundUsd(value: number): number {
  return Math.round(value * 1e8) / 1e8;
}

export function normalizeTokenCount(raw: number | undefined): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return 0;
  }
  return Math.floor(raw);
}

export function computeReservationAmounts(
  profile: StructuringProfileConfig,
  asOf: Date,
  params: {
    modelId: string;
    countedInputTokens: number;
    maxOutputTokens: number;
    schemaOverheadTokens?: number;
  },
): ComputedReservationAmounts {
  const rate = resolveModelPricing(params.modelId, asOf);
  const schemaOverheadTokens =
    params.schemaOverheadTokens ?? DEFAULT_SCHEMA_OVERHEAD_ALLOWANCE_TOKENS;
  const countedInputTokens = normalizeTokenCount(params.countedInputTokens);
  const estimatedInputTokens =
    countedInputTokens + Math.max(0, schemaOverheadTokens);
  const maxOutputTokens = Math.min(
    Math.max(1, Math.floor(params.maxOutputTokens)),
    profile.maxOutputTokensPerCall,
  );

  const estimatedInputCostUsd = calculateTokenCostUsd(rate, {
    inputTokens: estimatedInputTokens,
    outputTokens: 0,
  });
  const reservedOutputCostUsd = calculateTokenCostUsd(rate, {
    inputTokens: 0,
    outputTokens: maxOutputTokens,
  });
  const totalReservedCostUsd = roundUsd(
    estimatedInputCostUsd + reservedOutputCostUsd,
  );

  return {
    rate,
    schemaOverheadTokens,
    estimatedInputTokens,
    maxOutputTokens,
    estimatedInputCostUsd,
    reservedOutputCostUsd,
    totalReservedCostUsd,
  };
}

export function computeReconciledUsage(
  reservation: BudgetReservation,
  usageMetadata?: RawGeminiUsageMetadata,
  actualBilledCostUsd: number | null = null,
): ReconciledUsageResult {
  const hasUsage = Boolean(usageMetadata);
  const inputTokens = hasUsage
    ? normalizeTokenCount(usageMetadata?.promptTokenCount)
    : reservation.estimatedInputTokens;
  const candidatesTokens = normalizeTokenCount(
    usageMetadata?.candidatesTokenCount,
  );
  const thinkingTokens = normalizeTokenCount(
    usageMetadata?.thoughtsTokenCount,
  );
  const cachedTokens = Math.min(
    inputTokens,
    normalizeTokenCount(usageMetadata?.cachedContentTokenCount),
  );
  const totalTokenCount = normalizeTokenCount(usageMetadata?.totalTokenCount);

  // Avoid double-counting thinking tokens when SDK/API totalTokenCount shows
  // candidatesTokenCount already subsumes thoughtsTokenCount.
  const candidatesAlreadyIncludesThinking =
    thinkingTokens > 0 &&
    totalTokenCount > 0 &&
    inputTokens + candidatesTokens === totalTokenCount;

  const billableOutputTokens = candidatesAlreadyIncludesThinking
    ? candidatesTokens
    : candidatesTokens + thinkingTokens;

  const modalityTokenBreakdown: IModalityTokenCount[] = (
    usageMetadata?.promptTokensDetails ?? []
  )
    .filter(
      (detail) =>
        typeof detail?.modality === 'string' &&
        detail.modality.trim().length > 0 &&
        typeof detail.tokenCount === 'number' &&
        detail.tokenCount >= 0,
    )
    .map((detail) => ({
      modality: String(detail.modality).trim(),
      tokenCount: Math.floor(detail.tokenCount!),
    }));

  const estimatedCostUsd = calculateTokenCostUsd(reservation.pricingRate, {
    inputTokens,
    outputTokens: billableOutputTokens,
    cachedTokens,
  });

  return {
    pricingVersion: reservation.pricingRate.pricingVersion,
    inputTokens,
    outputTokens: candidatesTokens,
    thinkingTokens,
    cachedTokens,
    modalityTokenBreakdown,
    estimatedCostUsd,
    actualBilledCostUsd,
    reservedCostUsd: reservation.totalReservedCostUsd,
    uncertainCostUsd: 0,
  };
}

export function computeUncertainTimeoutUsage(
  reservation: BudgetReservation,
  outputRiskFraction: number = DEFAULT_TIMEOUT_UNCERTAIN_OUTPUT_FRACTION,
): ReconciledUsageResult {
  const clampedFraction = Math.min(1, Math.max(0, outputRiskFraction));
  const conservativeCost = roundUsd(
    reservation.estimatedInputCostUsd +
      reservation.reservedOutputCostUsd * clampedFraction,
  );
  const conservativeOutputTokens = Math.round(
    reservation.maxOutputTokens * clampedFraction,
  );

  return {
    pricingVersion: reservation.pricingRate.pricingVersion,
    inputTokens: reservation.estimatedInputTokens,
    outputTokens: conservativeOutputTokens,
    thinkingTokens: 0,
    cachedTokens: 0,
    modalityTokenBreakdown: [],
    estimatedCostUsd: conservativeCost,
    actualBilledCostUsd: null,
    reservedCostUsd: reservation.totalReservedCostUsd,
    uncertainCostUsd: conservativeCost,
  };
}

/**
 * Enforces per-document token, request, and USD cost budgets across the
 * pre-flight estimation, output reservation, reconciliation, and conservative
 * timeout lifecycle.
 */
export class MaterialBudgetGuard implements BudgetGuard {
  private spentEstimatedUsd = 0;
  private uncertainCostUsd = 0;
  private activeReservedUsd = 0;
  private activeReservedInputTokens = 0;
  private activeReservedOutputTokens = 0;
  private requestsMade = 0;
  private totalInputTokens = 0;
  private totalOutputTokens = 0;
  private totalThinkingTokens = 0;
  private totalCachedTokens = 0;
  private reservationSeq = 0;
  private reservationQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly profile: StructuringProfileConfig,
    private readonly asOf: Date = new Date(),
  ) {}

  private settleReservationLock(reservation: BudgetReservation): void {
    reservation.settled = true;
    this.activeReservedUsd = roundUsd(
      Math.max(0, this.activeReservedUsd - reservation.totalReservedCostUsd),
    );
    this.activeReservedInputTokens = Math.max(
      0,
      this.activeReservedInputTokens - reservation.estimatedInputTokens,
    );
    this.activeReservedOutputTokens = Math.max(
      0,
      this.activeReservedOutputTokens - reservation.maxOutputTokens,
    );
  }

  /**
   * Serializes async token counting + reservation commits for the same material
   * so simultaneous callers cannot collectively exceed budget or token caps.
   */
  async reserveAtomically(params: {
    stage: string;
    modelId: string;
    countInputTokens: () => Promise<number>;
    maxOutputTokens: number;
    schemaOverheadTokens?: number;
  }): Promise<BudgetReservation> {
    let releaseQueue!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseQueue = resolve;
    });
    const prior = this.reservationQueue;
    this.reservationQueue = prior.then(
      () => gate,
      () => gate,
    );

    await prior;
    try {
      const countedInputTokens = await params.countInputTokens();
      return this.reserveForRequest({
        stage: params.stage,
        modelId: params.modelId,
        countedInputTokens,
        maxOutputTokens: params.maxOutputTokens,
        schemaOverheadTokens: params.schemaOverheadTokens,
      });
    } finally {
      releaseQueue();
    }
  }

  reserveForRequest(params: {
    stage: string;
    modelId: string;
    countedInputTokens: number;
    maxOutputTokens: number;
    schemaOverheadTokens?: number;
  }): BudgetReservation {
    const {
      rate,
      schemaOverheadTokens,
      estimatedInputTokens,
      maxOutputTokens,
      estimatedInputCostUsd,
      reservedOutputCostUsd,
      totalReservedCostUsd,
    } = computeReservationAmounts(this.profile, this.asOf, params);

    if (this.requestsMade + 1 > this.profile.maxRequests) {
      throw new ContentStructuringError(
        'BUDGET_EXCEEDED',
        422,
        `Structuring request limit exceeded for ${this.profile.name} profile (${this.profile.maxRequests} requests)`,
      );
    }

    if (
      this.totalInputTokens +
        this.activeReservedInputTokens +
        estimatedInputTokens >
      this.profile.maxInputTokens
    ) {
      throw new ContentStructuringError(
        'BUDGET_EXCEEDED',
        422,
        `Estimated input tokens exceed the ${this.profile.name} profile limit (${this.profile.maxInputTokens})`,
      );
    }

    if (
      this.totalOutputTokens +
        this.totalThinkingTokens +
        this.activeReservedOutputTokens +
        maxOutputTokens >
      this.profile.maxOutputTokens
    ) {
      throw new ContentStructuringError(
        'BUDGET_EXCEEDED',
        422,
        `Reserved output tokens exceed the ${this.profile.name} profile limit (${this.profile.maxOutputTokens})`,
      );
    }

    const projectedCommitmentUsd = roundUsd(
      this.spentEstimatedUsd +
        this.uncertainCostUsd +
        this.activeReservedUsd +
        totalReservedCostUsd,
    );

    if (projectedCommitmentUsd > this.profile.maxCostUsd) {
      throw new ContentStructuringError(
        'BUDGET_EXCEEDED',
        422,
        `Estimated structuring cost exceeds the ${this.profile.name} profile ceiling (\$${this.profile.maxCostUsd.toFixed(2)})`,
      );
    }

    this.requestsMade += 1;
    this.activeReservedUsd = roundUsd(
      this.activeReservedUsd + totalReservedCostUsd,
    );
    this.activeReservedInputTokens += estimatedInputTokens;
    this.activeReservedOutputTokens += maxOutputTokens;

    this.reservationSeq += 1;
    return {
      id: `res-${this.reservationSeq}`,
      stage: params.stage,
      modelId: params.modelId,
      pricingRate: rate,
      estimatedInputTokens,
      schemaOverheadTokens,
      maxOutputTokens,
      estimatedInputCostUsd,
      reservedOutputCostUsd,
      totalReservedCostUsd,
      settled: false,
    };
  }

  reconcile(
    reservation: BudgetReservation,
    usageMetadata?: RawGeminiUsageMetadata,
    actualBilledCostUsd: number | null = null,
  ): ReconciledUsageResult {
    if (reservation.settled) {
      throw new Error(`Budget reservation "${reservation.id}" already settled`);
    }
    this.settleReservationLock(reservation);

    const result = computeReconciledUsage(
      reservation,
      usageMetadata,
      actualBilledCostUsd,
    );

    this.spentEstimatedUsd = roundUsd(
      this.spentEstimatedUsd + result.estimatedCostUsd,
    );
    this.totalInputTokens += result.inputTokens;
    this.totalOutputTokens += result.outputTokens;
    this.totalThinkingTokens += result.thinkingTokens;
    this.totalCachedTokens += result.cachedTokens;

    return result;
  }

  /**
   * Conservatively accounts for a timeout after request dispatch where Gemini
   * may still process and charge for the request.
   */
  recordUncertainTimeout(
    reservation: BudgetReservation,
    outputRiskFraction: number = DEFAULT_TIMEOUT_UNCERTAIN_OUTPUT_FRACTION,
  ): ReconciledUsageResult {
    if (reservation.settled) {
      throw new Error(`Budget reservation "${reservation.id}" already settled`);
    }
    this.settleReservationLock(reservation);

    const result = computeUncertainTimeoutUsage(
      reservation,
      outputRiskFraction,
    );

    this.uncertainCostUsd = roundUsd(
      this.uncertainCostUsd + result.uncertainCostUsd,
    );
    this.totalInputTokens += result.inputTokens;
    this.totalOutputTokens += result.outputTokens;

    return result;
  }

  releasePreDispatch(reservation: BudgetReservation): void {
    if (reservation.settled) {
      return;
    }
    this.settleReservationLock(reservation);
    this.requestsMade = Math.max(0, this.requestsMade - 1);
  }

  getSnapshot(): BudgetSnapshot {
    const committed = roundUsd(
      this.spentEstimatedUsd + this.uncertainCostUsd + this.activeReservedUsd,
    );
    return {
      profile: this.profile.name,
      maxCostUsd: this.profile.maxCostUsd,
      spentEstimatedUsd: this.spentEstimatedUsd,
      uncertainCostUsd: this.uncertainCostUsd,
      activeReservedUsd: this.activeReservedUsd,
      remainingBudgetUsd: roundUsd(Math.max(0, this.profile.maxCostUsd - committed)),
      requestsMade: this.requestsMade,
      maxRequests: this.profile.maxRequests,
      totalInputTokens: this.totalInputTokens,
      totalOutputTokens: this.totalOutputTokens,
      totalThinkingTokens: this.totalThinkingTokens,
      totalCachedTokens: this.totalCachedTokens,
    };
  }
}
