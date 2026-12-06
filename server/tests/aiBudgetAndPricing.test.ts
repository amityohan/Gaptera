import { describe, expect, it } from 'vitest';
import {
  calculateTokenCostUsd,
  resolveModelPricing,
} from '../src/config/aiPricing.js';
import {
  resolveStructuringProfile,
  resolveUserStructuringProfile,
} from '../src/config/structuringProfiles.js';
import {
  DEFAULT_SCHEMA_OVERHEAD_ALLOWANCE_TOKENS,
  MaterialBudgetGuard,
} from '../src/services/ai/budgetGuard.service.js';
import { ModelRouter } from '../src/services/ai/modelRouter.js';
import { ContentStructuringError } from '../src/services/structuring/structuring.types.js';

describe('AI pricing, profiles, model routing, and budget guard', () => {
  it('resolves versioned pricing schedules by effective date and rejects unsupported models', () => {
    const promoDate = new Date('2026-12-15T00:00:00.000Z');
    const postTransitionDate = new Date('2027-01-15T00:00:00.000Z');

    const liteRate = resolveModelPricing('gemini-3.1-flash-lite', promoDate);
    expect(liteRate).toMatchObject({
      pricingVersion: '2026-12-v1',
      inputPerMillionUsd: 0.25,
      outputPerMillionUsd: 1.5,
      cachedInputPerMillionUsd: 0.025,
    });

    const flashPromo = resolveModelPricing('gemini-3.8-flash', promoDate);
    expect(flashPromo).toMatchObject({
      pricingVersion: '2026-12-promo',
      inputPerMillionUsd: 0.75,
      outputPerMillionUsd: 3.75,
    });

    const flash2027 = resolveModelPricing('gemini-3.8-flash', postTransitionDate);
    expect(flash2027).toMatchObject({
      pricingVersion: '2027-01-std',
      inputPerMillionUsd: 1.5,
      outputPerMillionUsd: 7.5,
    });

    const cost = calculateTokenCostUsd(liteRate, {
      inputTokens: 1_000_000,
      outputTokens: 500_000,
      cachedTokens: 400_000,
    });
    // 600K non-cached ($0.15) + 400K cached ($0.01) + 500K output ($0.75) = $0.91
    expect(cost).toBe(0.91);

    expect(() => resolveModelPricing('gemini-deprecated-unknown')).toThrow(
      ContentStructuringError,
    );
  });

  it('validates processing profiles, defaults to economy, preserves balanced internally, and blocks balanced/visual_rich for user requests', () => {
    const defaultUserProfile = resolveUserStructuringProfile(undefined);
    expect(defaultUserProfile.name).toBe('economy');
    expect(defaultUserProfile.maxCostUsd).toBe(0.06);

    const internalBalanced = resolveStructuringProfile('balanced');
    expect(internalBalanced.name).toBe('balanced');
    expect(internalBalanced.maxCostUsd).toBe(0.25);

    const economy = resolveStructuringProfile('ECONOMY', {
      economyMaxCostUsd: 0.06,
      balancedMaxCostUsd: 0.25,
    });
    expect(economy.name).toBe('economy');
    expect(economy.maxCostUsd).toBe(0.06);
    expect(economy.conciseMode).toBe(true);
    expect(economy.thinkingLevel).toBe('minimal');

    expect(() => resolveStructuringProfile('visual_rich')).toThrowError(
      expect.objectContaining({
        code: 'PROFILE_NOT_AVAILABLE',
        statusCode: 403,
      }),
    );

    expect(() => resolveStructuringProfile('ultra_fast')).toThrowError(
      expect.objectContaining({ statusCode: 400 }),
    );
    expect(() => resolveStructuringProfile(42)).toThrowError(
      expect.objectContaining({ statusCode: 400 }),
    );

    // User-initiated structuring requests default to economy and block balanced + visual_rich
    expect(resolveUserStructuringProfile(undefined).name).toBe('economy');
    expect(resolveUserStructuringProfile('ECONOMY').name).toBe('economy');
    expect(() => resolveUserStructuringProfile('balanced')).toThrowError(
      expect.objectContaining({
        code: 'PROFILE_NOT_AVAILABLE',
        statusCode: 403,
      }),
    );
    expect(() => resolveUserStructuringProfile('visual_rich')).toThrowError(
      expect.objectContaining({
        code: 'PROFILE_NOT_AVAILABLE',
        statusCode: 403,
      }),
    );
    expect(() => resolveUserStructuringProfile('ultra_fast')).toThrowError(
      expect.objectContaining({ statusCode: 400 }),
    );
  });

  it('routes Phase 5C.1 text structuring to the configured primary model without automatic escalation', () => {
    const router = new ModelRouter({
      fastModelId: 'gemini-3.1-flash-lite',
      standardModelId: 'gemini-3.8-flash',
    });

    const balanced = resolveStructuringProfile('balanced');
    const selection = router.selectRoute('text_structuring', balanced);

    expect(selection).toEqual({
      stage: 'text_structuring',
      modelId: 'gemini-3.1-flash-lite',
      maxOutputTokens: balanced.maxOutputTokensPerCall,
      thinkingLevel: 'low',
      escalated: false,
    });
  });

  it('reserves max output + overhead, prevents double-counting thinking tokens, and tracks uncertain timeout costs', () => {
    const profile = resolveStructuringProfile('economy', {
      economyMaxCostUsd: 0.06,
    });
    const guard = new MaterialBudgetGuard(
      profile,
      new Date('2026-12-03T00:00:00.000Z'),
    );

    // 1. Reserve input + overhead + maxOutputTokens
    const reservation = guard.reserveForRequest({
      stage: 'text_structuring',
      modelId: 'gemini-3.1-flash-lite',
      countedInputTokens: 2000,
      maxOutputTokens: 4096,
    });
    expect(reservation.estimatedInputTokens).toBe(
      2000 + DEFAULT_SCHEMA_OVERHEAD_ALLOWANCE_TOKENS,
    );
    expect(reservation.totalReservedCostUsd).toBeCloseTo(
      (2500 / 1_000_000) * 0.25 + (4096 / 1_000_000) * 1.5,
      8,
    );
    expect(guard.getSnapshot().activeReservedUsd).toBe(
      reservation.totalReservedCostUsd,
    );

    // 2. Reconcile where candidatesTokenCount ALREADY includes thoughtsTokenCount (2200 + 300 === 2500)
    const reconciledIncluded = guard.reconcile(reservation, {
      promptTokenCount: 2200,
      candidatesTokenCount: 300,
      thoughtsTokenCount: 100,
      cachedContentTokenCount: 0,
      totalTokenCount: 2500,
      promptTokensDetails: [{ modality: 'TEXT', tokenCount: 2200 }],
    });
    expect(reconciledIncluded.estimatedCostUsd).toBeCloseTo(
      (2200 / 1_000_000) * 0.25 + (300 / 1_000_000) * 1.5,
      8,
    );
    expect(guard.getSnapshot().activeReservedUsd).toBe(0);

    // 3. Reconcile where thoughtsTokenCount is separate (2000 + 300 + 150 === 2450)
    const res2 = guard.reserveForRequest({
      stage: 'text_structuring',
      modelId: 'gemini-3.1-flash-lite',
      countedInputTokens: 2000,
      maxOutputTokens: 4096,
    });
    const reconciledSeparate = guard.reconcile(res2, {
      promptTokenCount: 2000,
      candidatesTokenCount: 300,
      thoughtsTokenCount: 150,
      totalTokenCount: 2450,
    });
    expect(reconciledSeparate.estimatedCostUsd).toBeCloseTo(
      (2000 / 1_000_000) * 0.25 + (450 / 1_000_000) * 1.5,
      8,
    );

    // 4. Uncertain timeout reserves conservative cost against remaining budget
    const res3 = guard.reserveForRequest({
      stage: 'text_structuring',
      modelId: 'gemini-3.1-flash-lite',
      countedInputTokens: 4000,
      maxOutputTokens: 4096,
    });
    const uncertain = guard.recordUncertainTimeout(res3, 0.5);
    expect(uncertain.uncertainCostUsd).toBeGreaterThan(0);
    expect(guard.getSnapshot().uncertainCostUsd).toBe(uncertain.uncertainCostUsd);
    expect(guard.getSnapshot().activeReservedUsd).toBe(0);
  });

  it('blocks requests pre-dispatch when ceiling or token/request caps would be exceeded', () => {
    const tightProfile = {
      ...resolveStructuringProfile('economy'),
      maxCostUsd: 0.005,
    };
    const guard = new MaterialBudgetGuard(
      tightProfile,
      new Date('2026-12-03T00:00:00.000Z'),
    );

    // Reserved output alone (4096 * $1.50/1M = $0.006144) exceeds $0.005 ceiling
    expect(() =>
      guard.reserveForRequest({
        stage: 'text_structuring',
        modelId: 'gemini-3.1-flash-lite',
        countedInputTokens: 1000,
        maxOutputTokens: 4096,
      }),
    ).toThrowError(
      expect.objectContaining({
        code: 'BUDGET_EXCEEDED',
        statusCode: 422,
      }),
    );
    expect(guard.getSnapshot().requestsMade).toBe(0);
    expect(guard.getSnapshot().activeReservedUsd).toBe(0);
  });

  it('serializes concurrent reserveAtomically calls so simultaneous requests cannot exceed budget, then frees/retains properly on settle', async () => {
    // Budget $0.010 allows 1 request reserving ~(2500*$0.25 + 4096*$1.50)/1M = $0.006769,
    // while 2 simultaneous requests ($0.013538) exceed $0.010.
    const profile = {
      ...resolveStructuringProfile('economy'),
      maxCostUsd: 0.01,
    };
    const guard = new MaterialBudgetGuard(
      profile,
      new Date('2026-12-03T00:00:00.000Z'),
    );

    const asyncCounter = async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return 2000;
    };

    const [first, second] = await Promise.allSettled([
      guard.reserveAtomically({
        stage: 'text_structuring',
        modelId: 'gemini-3.1-flash-lite',
        countInputTokens: asyncCounter,
        maxOutputTokens: 4096,
      }),
      guard.reserveAtomically({
        stage: 'text_structuring',
        modelId: 'gemini-3.1-flash-lite',
        countInputTokens: asyncCounter,
        maxOutputTokens: 4096,
      }),
    ]);

    const fulfilled = [first, second].filter(
      (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof guard.reserveAtomically>>> =>
        r.status === 'fulfilled',
    );
    const rejected = [first, second].filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({
      code: 'BUDGET_EXCEEDED',
      statusCode: 422,
    });
    expect(guard.getSnapshot().activeReservedUsd).toBeLessThanOrEqual(
      profile.maxCostUsd,
    );

    // Reconcile the winning reservation with low actual usage -> releases reservation and allows another call
    guard.reconcile(fulfilled[0].value, {
      promptTokenCount: 1000,
      candidatesTokenCount: 200,
      thoughtsTokenCount: 0,
      totalTokenCount: 1200,
    });
    expect(guard.getSnapshot().activeReservedUsd).toBe(0);
    expect(guard.getSnapshot().remainingBudgetUsd).toBeGreaterThan(0.009);

    const followUp = await guard.reserveAtomically({
      stage: 'text_structuring',
      modelId: 'gemini-3.1-flash-lite',
      countInputTokens: async () => 2000,
      maxOutputTokens: 4096,
    });

    // Timeout on followUp retains conservative uncertain cost (~$0.003697), blocking another $0.006769 reservation
    guard.recordUncertainTimeout(followUp, 0.5);
    expect(guard.getSnapshot().uncertainCostUsd).toBeGreaterThan(0.003);
    expect(guard.getSnapshot().activeReservedUsd).toBe(0);

    await expect(
      guard.reserveAtomically({
        stage: 'text_structuring',
        modelId: 'gemini-3.1-flash-lite',
        countInputTokens: async () => 2000,
        maxOutputTokens: 4096,
      }),
    ).rejects.toMatchObject({
      code: 'BUDGET_EXCEEDED',
      statusCode: 422,
    });
  });
});
