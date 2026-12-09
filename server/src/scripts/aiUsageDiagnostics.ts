import 'dotenv/config';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { AiUsageRecord } from '../models/aiUsageRecord.model.js';
import { StructuringStageCache } from '../models/structuringStageCache.model.js';

export interface AiUsageDiagnosticsReport {
  generatedAt: string;
  windowDays: number;
  totals: {
    actualProviderRequests: number;
    measuredInputTokens: number;
    measuredOutputTokens: number;
    measuredThinkingTokens: number;
    providerCachedInputTokens: number;
    applicationCacheHits: number;
    applicationCacheMisses: number;
    deduplicatedRequests: number;
    failedRequests: number;
    totalRetries: number;
    estimatedTokensAvoided: number;
    measuredEstimatedCostUsd: number;
  };
  byStage: Array<{
    stage: string;
    providerRequests: number;
    cacheHits: number;
    deduplicated: number;
    failed: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    providerCachedTokens: number;
    estimatedTokensAvoided: number;
  }>;
  byModel: Array<{
    modelId: string;
    providerRequests: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    providerCachedTokens: number;
  }>;
  cacheStorage: {
    activeEntries: number;
    totalRecordedHits: number;
  };
}

/**
 * Aggregates privacy-safe AI usage and cache effectiveness metrics from MongoDB.
 * Never returns user emails, explanations, prompts, or credentials.
 */
export async function buildAiUsageDiagnosticsReport(
  windowDays = 30,
): Promise<AiUsageDiagnosticsReport> {
  const safeDays = Math.max(1, Math.min(365, Math.floor(windowDays)));
  const since = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);

  const [stageRows, modelRows, cacheRows] = await Promise.all([
    AiUsageRecord.aggregate<{
      _id: string;
      providerRequests: number;
      cacheHits: number;
      cacheMisses: number;
      deduplicated: number;
      failed: number;
      retries: number;
      inputTokens: number;
      outputTokens: number;
      thinkingTokens: number;
      providerCachedTokens: number;
      estimatedTokensAvoided: number;
      estimatedCostUsd: number;
    }>([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: '$stage',
          providerRequests: {
            $sum: {
              $cond: [
                { $in: ['$outcome', ['succeeded', 'failed', 'timeout_uncertain']] },
                1,
                0,
              ],
            },
          },
          cacheHits: {
            $sum: { $cond: [{ $eq: ['$outcome', 'cache_hit'] }, 1, 0] },
          },
          cacheMisses: {
            $sum: { $cond: [{ $eq: ['$cacheStatus', 'miss'] }, 1, 0] },
          },
          deduplicated: {
            $sum: { $cond: [{ $eq: ['$outcome', 'deduplicated'] }, 1, 0] },
          },
          failed: {
            $sum: {
              $cond: [
                { $in: ['$outcome', ['failed', 'timeout_uncertain']] },
                1,
                0,
              ],
            },
          },
          retries: { $sum: { $ifNull: ['$retryCount', 0] } },
          inputTokens: { $sum: '$inputTokens' },
          outputTokens: { $sum: '$outputTokens' },
          thinkingTokens: { $sum: '$thinkingTokens' },
          providerCachedTokens: { $sum: '$cachedTokens' },
          estimatedTokensAvoided: {
            $sum: { $ifNull: ['$estimatedTokensAvoided', 0] },
          },
          estimatedCostUsd: { $sum: '$estimatedCostUsd' },
        },
      },
      { $sort: { inputTokens: -1 } },
    ]),
    AiUsageRecord.aggregate<{
      _id: string;
      providerRequests: number;
      inputTokens: number;
      outputTokens: number;
      thinkingTokens: number;
      providerCachedTokens: number;
    }>([
      {
        $match: {
          createdAt: { $gte: since },
          outcome: { $in: ['succeeded', 'failed', 'timeout_uncertain'] },
        },
      },
      {
        $group: {
          _id: '$modelId',
          providerRequests: { $sum: 1 },
          inputTokens: { $sum: '$inputTokens' },
          outputTokens: { $sum: '$outputTokens' },
          thinkingTokens: { $sum: '$thinkingTokens' },
          providerCachedTokens: { $sum: '$cachedTokens' },
        },
      },
      { $sort: { inputTokens: -1 } },
    ]),
    StructuringStageCache.aggregate<{
      activeEntries: number;
      totalRecordedHits: number;
    }>([
      {
        $group: {
          _id: null,
          activeEntries: { $sum: 1 },
          totalRecordedHits: { $sum: '$hitCount' },
        },
      },
    ]),
  ]);

  const totals = {
    actualProviderRequests: 0,
    measuredInputTokens: 0,
    measuredOutputTokens: 0,
    measuredThinkingTokens: 0,
    providerCachedInputTokens: 0,
    applicationCacheHits: 0,
    applicationCacheMisses: 0,
    deduplicatedRequests: 0,
    failedRequests: 0,
    totalRetries: 0,
    estimatedTokensAvoided: 0,
    measuredEstimatedCostUsd: 0,
  };

  for (const row of stageRows) {
    totals.actualProviderRequests += row.providerRequests;
    totals.measuredInputTokens += row.inputTokens;
    totals.measuredOutputTokens += row.outputTokens;
    totals.measuredThinkingTokens += row.thinkingTokens;
    totals.providerCachedInputTokens += row.providerCachedTokens;
    totals.applicationCacheHits += row.cacheHits;
    totals.applicationCacheMisses += row.cacheMisses;
    totals.deduplicatedRequests += row.deduplicated;
    totals.failedRequests += row.failed;
    totals.totalRetries += row.retries;
    totals.estimatedTokensAvoided += row.estimatedTokensAvoided;
    totals.measuredEstimatedCostUsd += row.estimatedCostUsd;
  }

  return {
    generatedAt: new Date().toISOString(),
    windowDays: safeDays,
    totals: {
      ...totals,
      measuredEstimatedCostUsd: Number(
        totals.measuredEstimatedCostUsd.toFixed(6),
      ),
    },
    byStage: stageRows.map((r) => ({
      stage: r._id,
      providerRequests: r.providerRequests,
      cacheHits: r.cacheHits,
      deduplicated: r.deduplicated,
      failed: r.failed,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      thinkingTokens: r.thinkingTokens,
      providerCachedTokens: r.providerCachedTokens,
      estimatedTokensAvoided: r.estimatedTokensAvoided,
    })),
    byModel: modelRows.map((r) => ({
      modelId: r._id,
      providerRequests: r.providerRequests,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      thinkingTokens: r.thinkingTokens,
      providerCachedTokens: r.providerCachedTokens,
    })),
    cacheStorage: {
      activeEntries: cacheRows[0]?.activeEntries ?? 0,
      totalRecordedHits: cacheRows[0]?.totalRecordedHits ?? 0,
    },
  };
}

async function runCli() {
  if (!env.mongodbUri) {
    console.error('MONGODB_URI is required to run AI usage diagnostics.');
    process.exit(1);
  }
  const daysArg = Number(process.argv[2] ?? 30);
  await mongoose.connect(env.mongodbUri);
  try {
    const report = await buildAiUsageDiagnosticsReport(
      Number.isFinite(daysArg) ? daysArg : 30,
    );
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

const isDirectExecution =
  process.argv[1]?.endsWith('aiUsageDiagnostics.ts') ||
  process.argv[1]?.endsWith('aiUsageDiagnostics.js');
if (isDirectExecution) {
  void runCli();
}
