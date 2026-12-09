import crypto from 'node:crypto';
import { Types } from 'mongoose';
import { env } from '../../config/env.js';
import type { AvailableStructuringProfile } from '../../config/structuringProfiles.js';
import { StructuringStageCache } from '../../models/structuringStageCache.model.js';

export interface StageCacheKeyParams {
  userId: string;
  materialId?: string;
  inputContentHash: string;
  stage: string;
  promptVersion: string;
  schemaVersion: string;
  modelId: string;
  profile: AvailableStructuringProfile;
  configAffectingOutput: Record<string, unknown>;
}

export interface StageCacheOptions {
  ttlDays?: number;
  maxEntries?: number;
  clock?: () => Date;
}

export interface StageCacheResolution<T> {
  value: T;
  cacheHit: boolean;
  cacheKey: string;
}

export interface StageCacheWriteResult<T> {
  cacheKey: string;
  value: T;
  wonWrite: boolean;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
    .join(',')}}`;
}

export function computeConfigHash(
  configAffectingOutput: Record<string, unknown>,
): string {
  return crypto
    .createHash('sha256')
    .update(stableStringify(configAffectingOutput))
    .digest('hex');
}

/**
 * Computes a deterministic content-addressed cache key scoped to the user and
 * every processing dimension that can affect structured output.
 */
export function buildStageCacheKey(params: StageCacheKeyParams): {
  cacheKey: string;
  configHash: string;
} {
  const configHash = computeConfigHash(params.configAffectingOutput);
  const cacheKey = crypto
    .createHash('sha256')
    .update(
      stableStringify({
        userId: params.userId,
        inputContentHash: params.inputContentHash,
        stage: params.stage,
        promptVersion: params.promptVersion,
        schemaVersion: params.schemaVersion,
        modelId: params.modelId,
        profile: params.profile,
        configHash,
      }),
    )
    .digest('hex');
  return { cacheKey, configHash };
}

/**
 * User-scoped, content-addressed MongoDB stage cache with in-process
 * single-flight coalescing, cross-instance E11000 winner convergence,
 * strict payload validation on read, TTL expiry, and bounded retention eviction.
 */
export class StageCacheService {
  private readonly inFlight = new Map<
    string,
    Promise<{ value: unknown; cacheHit: boolean }>
  >();
  private readonly ttlDays: number;
  private readonly maxEntries: number;
  private readonly clock: () => Date;

  constructor(options: StageCacheOptions = {}) {
    this.ttlDays = Math.max(1, options.ttlDays ?? env.structuringCacheTtlDays);
    this.maxEntries = Math.max(
      1,
      options.maxEntries ?? env.structuringCacheMaxEntries,
    );
    this.clock = options.clock ?? (() => new Date());
  }

  async get<T>(
    params: StageCacheKeyParams,
    validatePayload: (raw: unknown) => T,
  ): Promise<{ hit: true; value: T; cacheKey: string } | { hit: false; cacheKey: string }> {
    const { cacheKey } = buildStageCacheKey(params);
    if (!Types.ObjectId.isValid(params.userId)) {
      return { hit: false, cacheKey };
    }

    const userObjectId = new Types.ObjectId(params.userId);
    const now = this.clock();

    const doc = await StructuringStageCache.findOne({
      userId: userObjectId,
      cacheKey,
    });

    if (!doc) {
      return { hit: false, cacheKey };
    }

    if (!doc.expiresAt || doc.expiresAt.getTime() <= now.getTime()) {
      await StructuringStageCache.deleteOne({ _id: doc._id }).catch(() => {});
      return { hit: false, cacheKey };
    }

    try {
      const validated = validatePayload(doc.payload);
      await StructuringStageCache.updateOne(
        { _id: doc._id },
        {
          $set: { lastAccessedAt: now },
          $inc: { hitCount: 1 },
        },
      ).catch(() => {});
      return { hit: true, value: validated, cacheKey };
    } catch {
      // Corrupt or schema-incompatible cached payload -> purge and treat as miss
      await StructuringStageCache.deleteOne({ _id: doc._id }).catch(() => {});
      return { hit: false, cacheKey };
    }
  }

  /**
   * Inserts a validated cache entry without overwriting an existing valid winner.
   * On `E11000` duplicate-key conflict (cross-instance race), reads and validates
   * the existing winning entry:
   * - If valid & unexpired: returns the winning payload (`wonWrite: false`).
   * - If expired or corrupt: replaces the invalid entry safely (`wonWrite: true`).
   */
  async set<T extends Record<string, unknown>>(
    params: StageCacheKeyParams,
    payload: T,
    validatePayload?: (raw: unknown) => T,
  ): Promise<StageCacheWriteResult<T>> {
    const { cacheKey, configHash } = buildStageCacheKey(params);
    if (!Types.ObjectId.isValid(params.userId)) {
      return { cacheKey, value: payload, wonWrite: true };
    }

    const userObjectId = new Types.ObjectId(params.userId);
    const materialObjectId =
      params.materialId && Types.ObjectId.isValid(params.materialId)
        ? new Types.ObjectId(params.materialId)
        : null;
    const now = this.clock();
    const expiresAt = new Date(
      now.getTime() + this.ttlDays * 24 * 60 * 60 * 1000,
    );

    try {
      await StructuringStageCache.create({
        userId: userObjectId,
        materialId: materialObjectId,
        cacheKey,
        stage: params.stage,
        inputContentHash: params.inputContentHash,
        promptVersion: params.promptVersion,
        schemaVersion: params.schemaVersion,
        modelId: params.modelId,
        profile: params.profile,
        configHash,
        payload,
        expiresAt,
        lastAccessedAt: now,
        hitCount: 0,
      });

      await this.enforceRetentionLimit().catch(() => {});
      return { cacheKey, value: payload, wonWrite: true };
    } catch (error) {
      const mongoCode = (error as { code?: number } | undefined)?.code;
      if (mongoCode !== 11000) {
        throw error;
      }

      // Cross-instance duplicate-key conflict: inspect and validate the winning entry
      const existing = await StructuringStageCache.findOne({
        userId: userObjectId,
        cacheKey,
      });

      if (
        existing &&
        existing.expiresAt &&
        existing.expiresAt.getTime() > now.getTime()
      ) {
        try {
          const validatedWinner = validatePayload
            ? validatePayload(existing.payload)
            : (existing.payload as T);

          await StructuringStageCache.updateOne(
            { _id: existing._id },
            {
              $set: { lastAccessedAt: now },
              $inc: { hitCount: 1 },
            },
          ).catch(() => {});

          return {
            cacheKey,
            value: validatedWinner,
            wonWrite: false,
          };
        } catch {
          // Existing winner payload is corrupt -> replace it below
        }
      }

      // Existing entry is missing, expired, or corrupt -> replace safely with our validated payload
      await StructuringStageCache.findOneAndUpdate(
        { userId: userObjectId, cacheKey },
        {
          $set: {
            materialId: materialObjectId,
            stage: params.stage,
            inputContentHash: params.inputContentHash,
            promptVersion: params.promptVersion,
            schemaVersion: params.schemaVersion,
            modelId: params.modelId,
            profile: params.profile,
            configHash,
            payload,
            expiresAt,
            lastAccessedAt: now,
            hitCount: 0,
          },
        },
        { upsert: true, new: true },
      );

      await this.enforceRetentionLimit().catch(() => {});
      return { cacheKey, value: payload, wonWrite: true };
    }
  }

  /**
   * Resolves a cache entry with in-process single-flight coalescing and
   * cross-instance winner convergence.
   */
  async getOrCompute<T extends Record<string, unknown>>(
    params: StageCacheKeyParams,
    validatePayload: (raw: unknown) => T,
    compute: () => Promise<T>,
  ): Promise<StageCacheResolution<T>> {
    const existing = await this.get(params, validatePayload);
    if (existing.hit) {
      return {
        value: existing.value,
        cacheHit: true,
        cacheKey: existing.cacheKey,
      };
    }

    const flightKey = `${params.userId}::${existing.cacheKey}`;
    const pending = this.inFlight.get(flightKey) as
      | Promise<{ value: T; cacheHit: boolean }>
      | undefined;
    if (pending) {
      const resolved = await pending;
      return {
        value: resolved.value,
        cacheHit: true,
        cacheKey: existing.cacheKey,
      };
    }

    const promise = (async (): Promise<{ value: T; cacheHit: boolean }> => {
      // Double-check DB once inside single-flight in case another instance just wrote it
      const rechecked = await this.get(params, validatePayload);
      if (rechecked.hit) {
        return { value: rechecked.value, cacheHit: true };
      }
      const computed = await compute();
      const validated = validatePayload(computed);
      const writeResult = await this.set(params, validated, validatePayload);
      return {
        value: writeResult.value,
        cacheHit: !writeResult.wonWrite,
      };
    })();

    this.inFlight.set(flightKey, promise);
    try {
      const resolved = await promise;
      return {
        value: resolved.value,
        cacheHit: resolved.cacheHit,
        cacheKey: existing.cacheKey,
      };
    } finally {
      this.inFlight.delete(flightKey);
    }
  }

  async purgeMaterialCache(userId: string, materialId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(materialId)) {
      return 0;
    }
    const res = await StructuringStageCache.deleteMany({
      userId: new Types.ObjectId(userId),
      materialId: new Types.ObjectId(materialId),
    });
    return res.deletedCount ?? 0;
  }

  async purgeUserCache(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) {
      return 0;
    }
    const res = await StructuringStageCache.deleteMany({
      userId: new Types.ObjectId(userId),
    });
    return res.deletedCount ?? 0;
  }

  private async enforceRetentionLimit(): Promise<void> {
    const total = await StructuringStageCache.countDocuments({});
    if (total <= this.maxEntries) {
      return;
    }

    const excess = total - this.maxEntries;
    const oldest = await StructuringStageCache.find({})
      .sort({ lastAccessedAt: 1, createdAt: 1 })
      .limit(excess)
      .select('_id');

    if (oldest.length > 0) {
      await StructuringStageCache.deleteMany({
        _id: { $in: oldest.map((doc) => doc._id) },
      });
    }
  }
}

export const stageCacheService = new StageCacheService();
