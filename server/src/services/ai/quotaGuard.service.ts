import { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { AiDailyQuotaWindow } from '../../models/aiDailyQuotaWindow.model.js';
import { ContentStructuringError } from '../structuring/structuring.types.js';

export interface DailyQuotaLimits {
  maxDailyRequestsPerUser: number;
  maxDailyTokensPerUser: number;
  maxDailyRequestsGlobal: number;
  maxDailyTokensGlobal: number;
}

export interface DailyQuotaReservation {
  reconcile(actualTokens: number, extraRetryRequests?: number): Promise<void>;
  releasePreDispatch(): Promise<void>;
}

const NOOP_RESERVATION: DailyQuotaReservation = {
  async reconcile() {},
  async releasePreDispatch() {},
};

export function getConfiguredDailyQuotaLimits(): DailyQuotaLimits {
  return {
    maxDailyRequestsPerUser: env.aiMaxDailyRequestsPerUser,
    maxDailyTokensPerUser: env.aiMaxDailyTokensPerUser,
    maxDailyRequestsGlobal: env.aiMaxDailyRequestsGlobal,
    maxDailyTokensGlobal: env.aiMaxDailyTokensGlobal,
  };
}

function getUtcDayKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

async function ensureWindowExists(
  scopeKey: string,
  dayKey: string,
  now: Date,
): Promise<void> {
  const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  await AiDailyQuotaWindow.updateOne(
    { scopeKey, dayKey },
    {
      $setOnInsert: {
        scopeKey,
        dayKey,
        requestsUsed: 0,
        tokensUsed: 0,
        expiresAt,
      },
    },
    { upsert: true },
  );
}

async function atomicReserveScope(params: {
  scopeKey: string;
  dayKey: string;
  now: Date;
  maxRequests: number;
  maxTokens: number;
  estimatedTokens: number;
}): Promise<boolean> {
  const { scopeKey, dayKey, now, maxRequests, maxTokens, estimatedTokens } =
    params;
  await ensureWindowExists(scopeKey, dayKey, now);

  const filter: Record<string, unknown> = { scopeKey, dayKey };
  if (maxRequests > 0) {
    filter.requestsUsed = { $lt: maxRequests };
  }
  if (maxTokens > 0) {
    filter.tokensUsed = { $lte: Math.max(0, maxTokens - estimatedTokens) };
  }

  const updated = await AiDailyQuotaWindow.findOneAndUpdate(
    filter,
    {
      $inc: {
        requestsUsed: 1,
        tokensUsed: estimatedTokens,
      },
    },
    { new: true },
  );

  return updated !== null;
}

async function adjustScopeCounters(params: {
  scopeKey: string;
  dayKey: string;
  deltaRequests: number;
  deltaTokens: number;
}): Promise<void> {
  if (params.deltaRequests === 0 && params.deltaTokens === 0) return;
  await AiDailyQuotaWindow.updateOne(
    { scopeKey: params.scopeKey, dayKey: params.dayKey },
    {
      $inc: {
        requestsUsed: params.deltaRequests,
        tokensUsed: params.deltaTokens,
      },
    },
  ).catch(() => {});
}

/**
 * Atomically reserves per-user and/or application-wide daily provider request
 * and token quota in MongoDB before dispatching a live Gemini call.
 *
 * - Eliminates concurrent check-then-call races via conditional MongoDB `findOneAndUpdate`.
 * - Rolls back the user reservation automatically if the global quota rejects.
 * - Reconciles actual billed tokens and retry attempts upon completion, or releases
 *   the reservation if a pre-dispatch check fails before calling Gemini.
 * - Cache hits and deduplicated requests never invoke this guard.
 */
export async function reserveDailyAiQuota(params: {
  userId?: string;
  estimatedTokens?: number;
  limits?: DailyQuotaLimits;
  now?: Date;
}): Promise<DailyQuotaReservation> {
  const limits = params.limits ?? getConfiguredDailyQuotaLimits();
  const hasUserLimits =
    limits.maxDailyRequestsPerUser > 0 || limits.maxDailyTokensPerUser > 0;
  const hasGlobalLimits =
    limits.maxDailyRequestsGlobal > 0 || limits.maxDailyTokensGlobal > 0;

  if (!hasUserLimits && !hasGlobalLimits) {
    return NOOP_RESERVATION;
  }

  const now = params.now ?? new Date();
  const dayKey = getUtcDayKey(now);
  const estimatedTokens = Math.max(0, Math.round(params.estimatedTokens ?? 0));
  const reservedScopes: string[] = [];

  if (hasUserLimits && params.userId && Types.ObjectId.isValid(params.userId)) {
    const userScope = `user:${params.userId}`;
    const ok = await atomicReserveScope({
      scopeKey: userScope,
      dayKey,
      now,
      maxRequests: limits.maxDailyRequestsPerUser,
      maxTokens: limits.maxDailyTokensPerUser,
      estimatedTokens,
    });
    if (!ok) {
      throw new ContentStructuringError(
        'PROVIDER_QUOTA_EXCEEDED',
        429,
        'Daily AI request or token limit reached for your account. Please try again later.',
      );
    }
    reservedScopes.push(userScope);
  }

  if (hasGlobalLimits) {
    const globalScope = 'global';
    const ok = await atomicReserveScope({
      scopeKey: globalScope,
      dayKey,
      now,
      maxRequests: limits.maxDailyRequestsGlobal,
      maxTokens: limits.maxDailyTokensGlobal,
      estimatedTokens,
    });
    if (!ok) {
      // Roll back user-level reservation if global cap rejected
      for (const scopeKey of reservedScopes) {
        await adjustScopeCounters({
          scopeKey,
          dayKey,
          deltaRequests: -1,
          deltaTokens: -estimatedTokens,
        });
      }
      throw new ContentStructuringError(
        'PROVIDER_QUOTA_EXCEEDED',
        503,
        'Application daily AI request or token quota reached. Please try again later.',
      );
    }
    reservedScopes.push(globalScope);
  }

  let settled = false;

  return {
    async reconcile(actualTokens: number, extraRetryRequests = 0) {
      if (settled) return;
      settled = true;
      const safeActual = Math.max(0, Math.round(actualTokens));
      const safeRetries = Math.max(0, Math.round(extraRetryRequests));
      const deltaTokens = safeActual - estimatedTokens;
      for (const scopeKey of reservedScopes) {
        await adjustScopeCounters({
          scopeKey,
          dayKey,
          deltaRequests: safeRetries,
          deltaTokens,
        });
      }
    },
    async releasePreDispatch() {
      if (settled) return;
      settled = true;
      for (const scopeKey of reservedScopes) {
        await adjustScopeCounters({
          scopeKey,
          dayKey,
          deltaRequests: -1,
          deltaTokens: -estimatedTokens,
        });
      }
    },
  };
}

/**
 * Convenience wrapper for callers that only need an atomic pre-dispatch quota check.
 */
export async function assertWithinDailyAiQuotas(params: {
  userId?: string;
  estimatedTokens?: number;
  limits?: DailyQuotaLimits;
  now?: Date;
}): Promise<DailyQuotaReservation> {
  return reserveDailyAiQuota(params);
}
