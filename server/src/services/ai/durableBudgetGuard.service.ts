import crypto from 'node:crypto';
import { Types } from 'mongoose';
import { getDatabaseStatus } from '../../config/database.js';
import type { StructuringProfileConfig } from '../../config/structuringProfiles.js';
import { AiUsageRecord } from '../../models/aiUsageRecord.model.js';
import {
  GenerationBudgetLedger,
  type IGenerationBudgetLedger,
} from '../../models/generationBudgetLedger.model.js';
import { ContentStructuringError } from '../structuring/structuring.types.js';
import {
  computeReconciledUsage,
  computeReservationAmounts,
  computeUncertainTimeoutUsage,
  DEFAULT_TIMEOUT_UNCERTAIN_OUTPUT_FRACTION,
  roundUsd,
  type BudgetGuard,
  type BudgetReservation,
  type BudgetSnapshot,
  type RawGeminiUsageMetadata,
  type ReconciledUsageResult,
} from './budgetGuard.service.js';

export interface DurableBudgetGuardOptions {
  materialId: string;
  userId: string;
  generationVersion: number;
  profile: StructuringProfileConfig;
  asOf?: Date;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

/**
 * MongoDB-backed durable budget guard scoped to `(materialId, generationVersion)`.
 *
 * Enforces cumulative request, token, and USD ceilings atomically across:
 * - multiple chunks within one attempt
 * - worker retries and reclaimed jobs
 * - server restarts
 * - concurrent worker / server instances
 *
 * Fails closed if the durable budget ledger cannot be safely established or updated.
 */
export class DurableMaterialBudgetGuard implements BudgetGuard {
  private readonly materialId: string;
  private readonly userId: string;
  private readonly generationVersion: number;
  private readonly profile: StructuringProfileConfig;
  private readonly asOf: Date;

  constructor(options: DurableBudgetGuardOptions) {
    this.materialId = options.materialId;
    this.userId = options.userId;
    this.generationVersion = options.generationVersion;
    this.profile = options.profile;
    this.asOf = options.asOf ?? new Date();
  }

  private assertDurableScopeReady(): {
    materialObjectId: Types.ObjectId;
    userObjectId: Types.ObjectId;
  } {
    if (getDatabaseStatus() !== 1) {
      throw new ContentStructuringError(
        'STRUCTURING_FAILED',
        503,
        'Durable generation budget ledger is unavailable (database disconnected); failing closed before AI dispatch',
      );
    }
    if (
      !Types.ObjectId.isValid(this.materialId) ||
      !Types.ObjectId.isValid(this.userId) ||
      !Number.isInteger(this.generationVersion) ||
      this.generationVersion < 1
    ) {
      throw new ContentStructuringError(
        'STRUCTURING_FAILED',
        500,
        'Cannot establish durable generation budget without valid materialId, userId, and generationVersion',
      );
    }

    return {
      materialObjectId: new Types.ObjectId(this.materialId),
      userObjectId: new Types.ObjectId(this.userId),
    };
  }

  /**
   * Ensures the `(materialId, generationVersion)` ledger exists in MongoDB.
   * If no ledger exists yet, seeds initial counters from any pre-existing
   * `AiUsageRecord` documents for that generation inside `$setOnInsert` so
   * historical spend is never lost and concurrent upserts never double-count.
   */
  private async ensureLedgerExists(): Promise<IGenerationBudgetLedger> {
    const { materialObjectId, userObjectId } = this.assertDurableScopeReady();

    try {
      const existing = await GenerationBudgetLedger.findOne({
        materialId: materialObjectId,
        generationVersion: this.generationVersion,
      });
      if (existing) {
        return existing;
      }

      // Hydrate any pre-existing persisted AiUsageRecord spend for this generation
      const priorUsage = await AiUsageRecord.find({
        materialId: materialObjectId,
        generationVersion: this.generationVersion,
      }).select(
        'outcome cacheStatus estimatedCostUsd uncertainCostUsd inputTokens outputTokens thinkingTokens cachedTokens',
      );

      let seedSpentUsd = 0;
      let seedUncertainUsd = 0;
      let seedRequests = 0;
      let seedInputTokens = 0;
      let seedOutputTokens = 0;
      let seedThinkingTokens = 0;
      let seedCachedTokens = 0;

      for (const rec of priorUsage) {
        if (rec.outcome === 'cache_hit' || rec.cacheStatus === 'hit') {
          continue;
        }
        if (rec.outcome === 'budget_rejected') {
          continue;
        }
        // Released pre-dispatch failures have zero cost and zero tokens
        if (
          rec.outcome === 'failed' &&
          rec.estimatedCostUsd === 0 &&
          rec.uncertainCostUsd === 0 &&
          rec.inputTokens === 0 &&
          rec.outputTokens === 0
        ) {
          continue;
        }

        seedRequests += 1;
        if (rec.uncertainCostUsd > 0) {
          seedUncertainUsd = roundUsd(seedUncertainUsd + rec.uncertainCostUsd);
        } else {
          seedSpentUsd = roundUsd(seedSpentUsd + rec.estimatedCostUsd);
        }
        seedInputTokens += rec.inputTokens;
        seedOutputTokens += rec.outputTokens;
        seedThinkingTokens += rec.thinkingTokens;
        seedCachedTokens += rec.cachedTokens;
      }

      try {
        const created = await GenerationBudgetLedger.findOneAndUpdate(
          {
            materialId: materialObjectId,
            generationVersion: this.generationVersion,
          },
          {
            $setOnInsert: {
              userId: userObjectId,
              materialId: materialObjectId,
              generationVersion: this.generationVersion,
              profile: this.profile.name,
              maxCostUsd: this.profile.maxCostUsd,
              maxRequests: this.profile.maxRequests,
              maxInputTokens: this.profile.maxInputTokens,
              maxOutputTokens: this.profile.maxOutputTokens,
              spentEstimatedUsd: seedSpentUsd,
              uncertainCostUsd: seedUncertainUsd,
              activeReservedUsd: 0,
              activeReservedInputTokens: 0,
              activeReservedOutputTokens: 0,
              requestsMade: seedRequests,
              totalInputTokens: seedInputTokens,
              totalOutputTokens: seedOutputTokens,
              totalThinkingTokens: seedThinkingTokens,
              totalCachedTokens: seedCachedTokens,
              activeReservations: [],
            },
          },
          { upsert: true, new: true },
        );
        if (created) {
          return created;
        }
      } catch (upsertError) {
        if (isDuplicateKeyError(upsertError)) {
          const raced = await GenerationBudgetLedger.findOne({
            materialId: materialObjectId,
            generationVersion: this.generationVersion,
          });
          if (raced) {
            return raced;
          }
        }
        throw upsertError;
      }

      throw new ContentStructuringError(
        'STRUCTURING_FAILED',
        503,
        'Failed to initialize durable generation budget ledger',
      );
    } catch (error) {
      if (error instanceof ContentStructuringError) {
        throw error;
      }
      throw new ContentStructuringError(
        'STRUCTURING_FAILED',
        503,
        'Durable generation budget ledger error; failing closed before AI dispatch',
      );
    }
  }

  /**
   * Atomically checks all cumulative ceilings and records a new active
   * reservation in MongoDB using a single conditional `findOneAndUpdate`.
   * MongoDB's document-level write lock guarantees two concurrent server
   * instances cannot both reserve the same remaining budget.
   */
  async reserveAtomically(params: {
    stage: string;
    modelId: string;
    countInputTokens: () => Promise<number>;
    maxOutputTokens: number;
    schemaOverheadTokens?: number;
  }): Promise<BudgetReservation> {
    const { materialObjectId } = this.assertDurableScopeReady();
    await this.ensureLedgerExists();

    const countedInputTokens = await params.countInputTokens();
    const amounts = computeReservationAmounts(this.profile, this.asOf, {
      modelId: params.modelId,
      countedInputTokens,
      maxOutputTokens: params.maxOutputTokens,
      schemaOverheadTokens: params.schemaOverheadTokens,
    });

    const reservationId = `res-${crypto.randomUUID()}`;

    let updated: IGenerationBudgetLedger | null;
    try {
      updated = await GenerationBudgetLedger.findOneAndUpdate(
        {
          materialId: materialObjectId,
          generationVersion: this.generationVersion,
          $expr: {
            $and: [
              { $lte: [{ $add: ['$requestsMade', 1] }, '$maxRequests'] },
              {
                $lte: [
                  {
                    $add: [
                      '$totalInputTokens',
                      '$activeReservedInputTokens',
                      amounts.estimatedInputTokens,
                    ],
                  },
                  '$maxInputTokens',
                ],
              },
              {
                $lte: [
                  {
                    $add: [
                      '$totalOutputTokens',
                      '$totalThinkingTokens',
                      '$activeReservedOutputTokens',
                      amounts.maxOutputTokens,
                    ],
                  },
                  '$maxOutputTokens',
                ],
              },
              {
                $lte: [
                  {
                    $round: [
                      {
                        $add: [
                          '$spentEstimatedUsd',
                          '$uncertainCostUsd',
                          '$activeReservedUsd',
                          amounts.totalReservedCostUsd,
                        ],
                      },
                      8,
                    ],
                  },
                  '$maxCostUsd',
                ],
              },
            ],
          },
        },
        {
          $inc: {
            requestsMade: 1,
            activeReservedUsd: amounts.totalReservedCostUsd,
            activeReservedInputTokens: amounts.estimatedInputTokens,
            activeReservedOutputTokens: amounts.maxOutputTokens,
          },
          $push: {
            activeReservations: {
              reservationId,
              stage: params.stage,
              modelId: params.modelId,
              estimatedInputTokens: amounts.estimatedInputTokens,
              maxOutputTokens: amounts.maxOutputTokens,
              estimatedInputCostUsd: amounts.estimatedInputCostUsd,
              reservedOutputCostUsd: amounts.reservedOutputCostUsd,
              totalReservedCostUsd: amounts.totalReservedCostUsd,
              createdAt: this.asOf,
            },
          },
        },
        { new: true },
      );
    } catch (error) {
      if (error instanceof ContentStructuringError) {
        throw error;
      }
      throw new ContentStructuringError(
        'STRUCTURING_FAILED',
        503,
        'Failed to atomically reserve durable generation budget; failing closed',
      );
    }

    if (!updated) {
      // Inspect current ledger state to report the specific exceeded ceiling
      const current = await GenerationBudgetLedger.findOne({
        materialId: materialObjectId,
        generationVersion: this.generationVersion,
      }).catch(() => null);

      if (!current) {
        throw new ContentStructuringError(
          'STRUCTURING_FAILED',
          503,
          'Durable generation budget ledger missing during reservation; failing closed',
        );
      }

      if (current.requestsMade + 1 > current.maxRequests) {
        throw new ContentStructuringError(
          'BUDGET_EXCEEDED',
          422,
          `Structuring request limit exceeded for ${this.profile.name} profile (${current.maxRequests} requests)`,
        );
      }
      if (
        current.totalInputTokens +
          current.activeReservedInputTokens +
          amounts.estimatedInputTokens >
        current.maxInputTokens
      ) {
        throw new ContentStructuringError(
          'BUDGET_EXCEEDED',
          422,
          `Estimated input tokens exceed the ${this.profile.name} profile limit (${current.maxInputTokens})`,
        );
      }
      if (
        current.totalOutputTokens +
          current.totalThinkingTokens +
          current.activeReservedOutputTokens +
          amounts.maxOutputTokens >
        current.maxOutputTokens
      ) {
        throw new ContentStructuringError(
          'BUDGET_EXCEEDED',
          422,
          `Reserved output tokens exceed the ${this.profile.name} profile limit (${current.maxOutputTokens})`,
        );
      }
      throw new ContentStructuringError(
        'BUDGET_EXCEEDED',
        422,
        `Estimated structuring cost exceeds the ${this.profile.name} profile ceiling (\$${current.maxCostUsd.toFixed(2)})`,
      );
    }

    return {
      id: reservationId,
      stage: params.stage,
      modelId: params.modelId,
      pricingRate: amounts.rate,
      estimatedInputTokens: amounts.estimatedInputTokens,
      schemaOverheadTokens: amounts.schemaOverheadTokens,
      maxOutputTokens: amounts.maxOutputTokens,
      estimatedInputCostUsd: amounts.estimatedInputCostUsd,
      reservedOutputCostUsd: amounts.reservedOutputCostUsd,
      totalReservedCostUsd: amounts.totalReservedCostUsd,
      settled: false,
    };
  }

  /**
   * Atomically settles an active reservation with actual reconciled usage.
   * Conditioned on `'activeReservations.reservationId': reservation.id` so a
   * reservation can never be settled or double-counted twice.
   */
  async reconcile(
    reservation: BudgetReservation,
    usageMetadata?: RawGeminiUsageMetadata,
    actualBilledCostUsd: number | null = null,
  ): Promise<ReconciledUsageResult> {
    if (reservation.settled) {
      throw new Error(`Budget reservation "${reservation.id}" already settled`);
    }
    const { materialObjectId } = this.assertDurableScopeReady();

    const result = computeReconciledUsage(
      reservation,
      usageMetadata,
      actualBilledCostUsd,
    );

    const updated = await GenerationBudgetLedger.findOneAndUpdate(
      {
        materialId: materialObjectId,
        generationVersion: this.generationVersion,
        'activeReservations.reservationId': reservation.id,
      },
      [
        {
          $set: {
            activeReservations: {
              $filter: {
                input: '$activeReservations',
                as: 'r',
                cond: { $ne: ['$$r.reservationId', reservation.id] },
              },
            },
            activeReservedUsd: {
              $round: [
                {
                  $max: [
                    0,
                    {
                      $subtract: [
                        '$activeReservedUsd',
                        reservation.totalReservedCostUsd,
                      ],
                    },
                  ],
                },
                8,
              ],
            },
            activeReservedInputTokens: {
              $max: [
                0,
                {
                  $subtract: [
                    '$activeReservedInputTokens',
                    reservation.estimatedInputTokens,
                  ],
                },
              ],
            },
            activeReservedOutputTokens: {
              $max: [
                0,
                {
                  $subtract: [
                    '$activeReservedOutputTokens',
                    reservation.maxOutputTokens,
                  ],
                },
              ],
            },
            spentEstimatedUsd: {
              $round: [
                { $add: ['$spentEstimatedUsd', result.estimatedCostUsd] },
                8,
              ],
            },
            totalInputTokens: {
              $add: ['$totalInputTokens', result.inputTokens],
            },
            totalOutputTokens: {
              $add: ['$totalOutputTokens', result.outputTokens],
            },
            totalThinkingTokens: {
              $add: ['$totalThinkingTokens', result.thinkingTokens],
            },
            totalCachedTokens: {
              $add: ['$totalCachedTokens', result.cachedTokens],
            },
          },
        },
      ],
      { new: true },
    );

    reservation.settled = true;
    if (!updated) {
      throw new Error(`Budget reservation "${reservation.id}" already settled`);
    }

    return result;
  }

  /**
   * Atomically converts an active reservation into conservative uncertain cost
   * when a dispatched request times out or fails with uncertain execution.
   */
  async recordUncertainTimeout(
    reservation: BudgetReservation,
    outputRiskFraction: number = DEFAULT_TIMEOUT_UNCERTAIN_OUTPUT_FRACTION,
  ): Promise<ReconciledUsageResult> {
    if (reservation.settled) {
      throw new Error(`Budget reservation "${reservation.id}" already settled`);
    }
    const { materialObjectId } = this.assertDurableScopeReady();

    const result = computeUncertainTimeoutUsage(
      reservation,
      outputRiskFraction,
    );

    const updated = await GenerationBudgetLedger.findOneAndUpdate(
      {
        materialId: materialObjectId,
        generationVersion: this.generationVersion,
        'activeReservations.reservationId': reservation.id,
      },
      [
        {
          $set: {
            activeReservations: {
              $filter: {
                input: '$activeReservations',
                as: 'r',
                cond: { $ne: ['$$r.reservationId', reservation.id] },
              },
            },
            activeReservedUsd: {
              $round: [
                {
                  $max: [
                    0,
                    {
                      $subtract: [
                        '$activeReservedUsd',
                        reservation.totalReservedCostUsd,
                      ],
                    },
                  ],
                },
                8,
              ],
            },
            activeReservedInputTokens: {
              $max: [
                0,
                {
                  $subtract: [
                    '$activeReservedInputTokens',
                    reservation.estimatedInputTokens,
                  ],
                },
              ],
            },
            activeReservedOutputTokens: {
              $max: [
                0,
                {
                  $subtract: [
                    '$activeReservedOutputTokens',
                    reservation.maxOutputTokens,
                  ],
                },
              ],
            },
            uncertainCostUsd: {
              $round: [
                { $add: ['$uncertainCostUsd', result.uncertainCostUsd] },
                8,
              ],
            },
            totalInputTokens: {
              $add: ['$totalInputTokens', result.inputTokens],
            },
            totalOutputTokens: {
              $add: ['$totalOutputTokens', result.outputTokens],
            },
          },
        },
      ],
      { new: true },
    );

    reservation.settled = true;
    if (!updated) {
      throw new Error(`Budget reservation "${reservation.id}" already settled`);
    }

    return result;
  }

  /**
   * Atomically releases a reservation that failed before request dispatch.
   * Idempotent: calling twice or after settlement is a safe no-op.
   */
  async releasePreDispatch(reservation: BudgetReservation): Promise<void> {
    if (reservation.settled) {
      return;
    }
    const { materialObjectId } = this.assertDurableScopeReady();

    await GenerationBudgetLedger.findOneAndUpdate(
      {
        materialId: materialObjectId,
        generationVersion: this.generationVersion,
        'activeReservations.reservationId': reservation.id,
      },
      [
        {
          $set: {
            activeReservations: {
              $filter: {
                input: '$activeReservations',
                as: 'r',
                cond: { $ne: ['$$r.reservationId', reservation.id] },
              },
            },
            requestsMade: {
              $max: [0, { $subtract: ['$requestsMade', 1] }],
            },
            activeReservedUsd: {
              $round: [
                {
                  $max: [
                    0,
                    {
                      $subtract: [
                        '$activeReservedUsd',
                        reservation.totalReservedCostUsd,
                      ],
                    },
                  ],
                },
                8,
              ],
            },
            activeReservedInputTokens: {
              $max: [
                0,
                {
                  $subtract: [
                    '$activeReservedInputTokens',
                    reservation.estimatedInputTokens,
                  ],
                },
              ],
            },
            activeReservedOutputTokens: {
              $max: [
                0,
                {
                  $subtract: [
                    '$activeReservedOutputTokens',
                    reservation.maxOutputTokens,
                  ],
                },
              ],
            },
          },
        },
      ],
      { new: true },
    );

    reservation.settled = true;
  }

  async getSnapshot(): Promise<BudgetSnapshot> {
    const ledger = await this.ensureLedgerExists();
    const committed = roundUsd(
      ledger.spentEstimatedUsd +
        ledger.uncertainCostUsd +
        ledger.activeReservedUsd,
    );
    return {
      profile: ledger.profile,
      maxCostUsd: ledger.maxCostUsd,
      spentEstimatedUsd: ledger.spentEstimatedUsd,
      uncertainCostUsd: ledger.uncertainCostUsd,
      activeReservedUsd: ledger.activeReservedUsd,
      remainingBudgetUsd: roundUsd(Math.max(0, ledger.maxCostUsd - committed)),
      requestsMade: ledger.requestsMade,
      maxRequests: ledger.maxRequests,
      totalInputTokens: ledger.totalInputTokens,
      totalOutputTokens: ledger.totalOutputTokens,
      totalThinkingTokens: ledger.totalThinkingTokens,
      totalCachedTokens: ledger.totalCachedTokens,
    };
  }
}
