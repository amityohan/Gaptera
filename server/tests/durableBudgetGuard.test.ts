import { afterEach, describe, expect, it, vi } from 'vitest';
import * as databaseConfig from '../src/config/database.js';
import { resolveStructuringProfile } from '../src/config/structuringProfiles.js';
import { GenerationBudgetLedger } from '../src/models/generationBudgetLedger.model.js';
import { DurableMaterialBudgetGuard } from '../src/services/ai/durableBudgetGuard.service.js';

const USER_ID = '507f1f77bcf86cd799439011';
const MATERIAL_ID = '507f1f77bcf86cd799439099';
const FIXED_DATE = new Date('2026-12-06T00:00:00.000Z');

describe('DurableMaterialBudgetGuard (unit fail-closed & error paths)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fails closed when MongoDB is disconnected before counting or reserving', async () => {
    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(0);
    const guard = new DurableMaterialBudgetGuard({
      materialId: MATERIAL_ID,
      userId: USER_ID,
      generationVersion: 1,
      profile: resolveStructuringProfile('economy'),
      asOf: FIXED_DATE,
    });

    const countInputTokens = vi.fn().mockResolvedValue(500);
    await expect(
      guard.reserveAtomically({
        stage: 'text_chunk_analysis',
        modelId: 'gemini-3.1-flash-lite',
        countInputTokens,
        maxOutputTokens: 1000,
      }),
    ).rejects.toMatchObject({
      code: 'STRUCTURING_FAILED',
      statusCode: 503,
    });
    expect(countInputTokens).not.toHaveBeenCalled();
  });

  it('fails closed when materialId, userId, or generationVersion is invalid', async () => {
    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(1);
    const guard = new DurableMaterialBudgetGuard({
      materialId: 'not-an-object-id',
      userId: USER_ID,
      generationVersion: 1,
      profile: resolveStructuringProfile('economy'),
      asOf: FIXED_DATE,
    });

    await expect(
      guard.reserveAtomically({
        stage: 'text_chunk_analysis',
        modelId: 'gemini-3.1-flash-lite',
        countInputTokens: async () => 500,
        maxOutputTokens: 1000,
      }),
    ).rejects.toMatchObject({
      code: 'STRUCTURING_FAILED',
      statusCode: 500,
    });
  });

  it('fails closed when MongoDB throws during ledger lookup or atomic reservation', async () => {
    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(1);
    vi.spyOn(GenerationBudgetLedger, 'findOne').mockRejectedValue(
      new Error('MongoNetworkError: connection reset'),
    );

    const guard = new DurableMaterialBudgetGuard({
      materialId: MATERIAL_ID,
      userId: USER_ID,
      generationVersion: 1,
      profile: resolveStructuringProfile('economy'),
      asOf: FIXED_DATE,
    });

    await expect(
      guard.reserveAtomically({
        stage: 'text_chunk_analysis',
        modelId: 'gemini-3.1-flash-lite',
        countInputTokens: async () => 500,
        maxOutputTokens: 1000,
      }),
    ).rejects.toMatchObject({
      code: 'STRUCTURING_FAILED',
      statusCode: 503,
    });
  });
});
