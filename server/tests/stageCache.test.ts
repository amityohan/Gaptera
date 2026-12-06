import { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StructuringStageCache } from '../src/models/structuringStageCache.model.js';
import {
  StageCacheService,
  buildStageCacheKey,
  type StageCacheKeyParams,
} from '../src/services/structuring/stageCache.service.js';

const USER_A = '507f1f77bcf86cd799439011';
const USER_B = '507f1f77bcf86cd799439022';

function makeKeyParams(
  overrides: Partial<StageCacheKeyParams> = {},
): StageCacheKeyParams {
  return {
    userId: USER_A,
    inputContentHash: 'a'.repeat(64),
    stage: 'text_chunk_analysis',
    promptVersion: 'text-chunk-v1',
    schemaVersion: 'text-chunk-schema-v1',
    modelId: 'gemini-3.1-flash-lite',
    profile: 'balanced',
    configAffectingOutput: {
      thinkingLevel: 'low',
      conciseMode: false,
      maxOutputTokens: 6144,
    },
    ...overrides,
  };
}

describe('StageCacheService (Phase 5C.3 content-addressed stage cache)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('produces distinct cache keys across user, content, stage, prompt, schema, model, profile, and config changes', () => {
    const base = buildStageCacheKey(makeKeyParams()).cacheKey;
    expect(buildStageCacheKey(makeKeyParams({ userId: USER_B })).cacheKey).not.toBe(base);
    expect(buildStageCacheKey(makeKeyParams({ inputContentHash: 'b'.repeat(64) })).cacheKey).not.toBe(base);
    expect(buildStageCacheKey(makeKeyParams({ stage: 'other_stage' })).cacheKey).not.toBe(base);
    expect(buildStageCacheKey(makeKeyParams({ promptVersion: 'text-chunk-v2' })).cacheKey).not.toBe(base);
    expect(buildStageCacheKey(makeKeyParams({ schemaVersion: 'text-chunk-schema-v2' })).cacheKey).not.toBe(base);
    expect(buildStageCacheKey(makeKeyParams({ modelId: 'gemini-3.8-flash' })).cacheKey).not.toBe(base);
    expect(buildStageCacheKey(makeKeyParams({ profile: 'economy' })).cacheKey).not.toBe(base);
    expect(
      buildStageCacheKey(
        makeKeyParams({
          configAffectingOutput: {
            thinkingLevel: 'minimal',
            conciseMode: true,
            maxOutputTokens: 4096,
          },
        }),
      ).cacheKey,
    ).not.toBe(base);
  });

  it('coalesces concurrent in-process requests via single-flight and isolates cache entries between users', async () => {
    const store = new Map<string, Record<string, unknown>>();
    vi.spyOn(StructuringStageCache, 'findOne').mockImplementation((async (
      filter: { userId: Types.ObjectId; cacheKey: string },
    ) => {
      return store.get(`${String(filter.userId)}::${filter.cacheKey}`) ?? null;
    }) as never);
    vi.spyOn(StructuringStageCache, 'create').mockImplementation((async (
      doc: Record<string, unknown>,
    ) => {
      const k = `${String(doc.userId)}::${String(doc.cacheKey)}`;
      if (store.has(k)) {
        throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
      }
      const row = { _id: new Types.ObjectId(), ...doc };
      store.set(k, row);
      return row;
    }) as never);
    vi.spyOn(StructuringStageCache, 'updateOne').mockResolvedValue({
      acknowledged: true,
      modifiedCount: 1,
    } as never);
    vi.spyOn(StructuringStageCache, 'countDocuments').mockResolvedValue(1);

    const cache = new StageCacheService({ ttlDays: 7, maxEntries: 100 });
    const computeA = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 25));
      return { topics: [{ slug: 't1', title: 'Topic 1' }] };
    });

    const paramsA = makeKeyParams({ userId: USER_A });
    const [res1, res2] = await Promise.all([
      cache.getOrCompute(paramsA, (raw) => raw as { topics: Array<{ slug: string; title: string }> }, computeA),
      cache.getOrCompute(paramsA, (raw) => raw as { topics: Array<{ slug: string; title: string }> }, computeA),
    ]);

    expect(computeA).toHaveBeenCalledTimes(1);
    expect(res1.value).toEqual(res2.value);
    expect([res1.cacheHit, res2.cacheHit].sort()).toEqual([false, true]);

    // User B requesting the exact same content must NOT hit User A's cache
    const computeB = vi.fn(async () => ({
      topics: [{ slug: 't-b', title: 'User B Topic' }],
    }));
    const resB = await cache.getOrCompute(
      makeKeyParams({ userId: USER_B }),
      (raw) => raw as { topics: Array<{ slug: string; title: string }> },
      computeB,
    );
    expect(computeB).toHaveBeenCalledTimes(1);
    expect(resB.cacheHit).toBe(false);
    expect(resB.value.topics[0].slug).toBe('t-b');
  });

  it('converges on the winning valid payload across two independent instances on E11000 and replaces corrupt/expired winners safely', async () => {
    const now = new Date('2026-12-06T00:00:00.000Z');
    const store = new Map<string, Record<string, unknown>>();

    vi.spyOn(StructuringStageCache, 'findOne').mockImplementation((async (
      filter: { userId: Types.ObjectId; cacheKey: string },
    ) => {
      return store.get(`${String(filter.userId)}::${filter.cacheKey}`) ?? null;
    }) as never);
    vi.spyOn(StructuringStageCache, 'create').mockImplementation((async (
      doc: Record<string, unknown>,
    ) => {
      const k = `${String(doc.userId)}::${String(doc.cacheKey)}`;
      if (store.has(k)) {
        throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
      }
      const row = { _id: new Types.ObjectId(), ...doc };
      store.set(k, row);
      return row;
    }) as never);
    vi.spyOn(StructuringStageCache, 'findOneAndUpdate').mockImplementation((async (
      filter: { userId: Types.ObjectId; cacheKey: string },
      update: { $set: Record<string, unknown> },
    ) => {
      const k = `${String(filter.userId)}::${filter.cacheKey}`;
      const row = { _id: new Types.ObjectId(), userId: filter.userId, cacheKey: filter.cacheKey, ...update.$set };
      store.set(k, row);
      return row;
    }) as never);
    vi.spyOn(StructuringStageCache, 'updateOne').mockResolvedValue({
      acknowledged: true,
      modifiedCount: 1,
    } as never);
    vi.spyOn(StructuringStageCache, 'countDocuments').mockResolvedValue(1);

    const validator = (raw: unknown) => {
      if (!raw || typeof raw !== 'object' || typeof (raw as { tag?: unknown }).tag !== 'string') {
        throw new Error('invalid payload');
      }
      return raw as { tag: string };
    };

    const instanceA = new StageCacheService({ clock: () => now });
    const instanceB = new StageCacheService({ clock: () => now });
    const params = makeKeyParams();

    // Instance A wins initial write
    const writeA = await instanceA.set(params, { tag: 'winner-A' }, validator);
    expect(writeA.wonWrite).toBe(true);
    expect(writeA.value).toEqual({ tag: 'winner-A' });

    // Instance B hits E11000 -> must return winner-A without overwriting it!
    const writeB = await instanceB.set(params, { tag: 'loser-B' }, validator);
    expect(writeB.wonWrite).toBe(false);
    expect(writeB.value).toEqual({ tag: 'winner-A' });

    // Corrupt existing winner -> losing instance safely replaces it
    const key = `${USER_A}::${writeA.cacheKey}`;
    store.set(key, {
      _id: new Types.ObjectId(),
      expiresAt: new Date('2026-12-20T00:00:00.000Z'),
      payload: { broken: true },
    });
    const recoverCorrupt = await instanceB.set(params, { tag: 'clean-replacement' }, validator);
    expect(recoverCorrupt.wonWrite).toBe(true);
    expect(recoverCorrupt.value).toEqual({ tag: 'clean-replacement' });

    // Expired existing winner -> losing instance safely replaces it
    store.set(key, {
      _id: new Types.ObjectId(),
      expiresAt: new Date('2020-01-01T00:00:00.000Z'),
      payload: { tag: 'stale-expired' },
    });
    const recoverExpired = await instanceB.set(params, { tag: 'fresh-replacement' }, validator);
    expect(recoverExpired.wonWrite).toBe(true);
    expect(recoverExpired.value).toEqual({ tag: 'fresh-replacement' });
  });

  it('purges corrupt or expired cache entries safely and enforces maxEntries retention eviction', async () => {
    const deleteOneSpy = vi
      .spyOn(StructuringStageCache, 'deleteOne')
      .mockResolvedValue({ acknowledged: true, deletedCount: 1 } as never);

    vi.spyOn(StructuringStageCache, 'findOne')
      .mockResolvedValueOnce({
        _id: new Types.ObjectId(),
        expiresAt: new Date('2020-01-01T00:00:00.000Z'),
        payload: { valid: true },
      } as never)
      .mockResolvedValueOnce({
        _id: new Types.ObjectId(),
        expiresAt: new Date('2099-01-01T00:00:00.000Z'),
        payload: { broken: true },
      } as never);

    const cache = new StageCacheService({
      maxEntries: 2,
      clock: () => new Date('2026-12-06T00:00:00.000Z'),
    });

    const validator = (raw: unknown) => {
      if (!raw || typeof raw !== 'object' || !('valid' in raw)) {
        throw new Error('corrupt payload');
      }
      return raw as { valid: boolean };
    };

    expect((await cache.get(makeKeyParams(), validator)).hit).toBe(false);
    expect((await cache.get(makeKeyParams(), validator)).hit).toBe(false);
    expect(deleteOneSpy).toHaveBeenCalledTimes(2);

    // Retention eviction when countDocuments exceeds maxEntries (2)
    const oldestId = new Types.ObjectId();
    vi.spyOn(StructuringStageCache, 'create').mockResolvedValue({} as never);
    vi.spyOn(StructuringStageCache, 'countDocuments').mockResolvedValue(3);
    vi.spyOn(StructuringStageCache, 'find').mockReturnValue({
      sort: vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          select: vi.fn().mockResolvedValue([{ _id: oldestId }]),
        }),
      }),
    } as never);
    const deleteManySpy = vi
      .spyOn(StructuringStageCache, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 1 } as never);

    await cache.set(makeKeyParams({ inputContentHash: 'c'.repeat(64) }), { valid: true });
    expect(deleteManySpy).toHaveBeenCalledWith({ _id: { $in: [oldestId] } });
  });
});
