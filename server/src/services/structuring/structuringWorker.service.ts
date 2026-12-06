import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { getDatabaseStatus } from '../../config/database.js';
import { Material } from '../../models/material.model.js';
import {
  MaterialStructuringJob,
  type IMaterialStructuringJob,
} from '../../models/materialStructuringJob.model.js';
import { logger } from '../../utils/logger.js';
import {
  cleanupAbandonedGeneration,
  contentStructuringService,
  type ContentStructuringService,
} from './contentStructuring.service.js';

export interface StructuringWorkerOptions {
  concurrency?: number;
  pollIntervalMs?: number;
  leaseMs?: number;
}

export interface StructuringWorkerMetrics {
  running: boolean;
  shuttingDown: boolean;
  activeJobCount: number;
  concurrency: number;
}

export interface StructuringWorkerStopResult {
  drained: boolean;
  remainingActiveJobs: number;
}

/**
 * Durable MongoDB-backed background worker for Phase 5C.3 async structuring.
 *
 * - Generates a unique per-claim `claimToken` on every atomic claim/reclaim so
 *   stale attempts can never overwrite, complete, fail, or delete a newer claim.
 * - Polls `material_structuring_jobs` and wakes immediately when jobs are enqueued.
 * - Enforces bounded concurrency (`STRUCTURING_WORKER_CONCURRENCY`).
 * - Recovers `queued` jobs and expired-lease `running` jobs across server restarts.
 * - Fails exhausted expired-lease jobs safely, releases their fenced Material lock,
 *   and cleans up abandoned non-active generation documents idempotently.
 * - Propagates `AbortSignal` on graceful shutdown so in-progress jobs cancel cleanly
 *   before MongoDB disconnects, leaving interrupted jobs reclaimable after lease expiry.
 */
export class StructuringWorkerService {
  private readonly concurrency: number;
  private readonly pollIntervalMs: number;
  private readonly leaseMs: number;
  private readonly activeJobs = new Map<string, Promise<void>>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private shutdownController = new AbortController();
  private running = false;
  private shuttingDown = false;
  private polling = false;

  constructor(
    private readonly service: ContentStructuringService = contentStructuringService,
    options: StructuringWorkerOptions = {},
  ) {
    this.concurrency = Math.max(
      1,
      options.concurrency ?? env.structuringWorkerConcurrency,
    );
    this.pollIntervalMs = Math.max(
      50,
      options.pollIntervalMs ?? env.structuringWorkerPollMs,
    );
    this.leaseMs = Math.max(1_000, options.leaseMs ?? env.structuringLeaseMs);

    this.service.setOnJobEnqueued(() => {
      this.triggerPoll();
    });
  }

  start(): void {
    if (this.running) {
      return;
    }
    this.shuttingDown = false;
    this.running = true;
    this.shutdownController = new AbortController();

    this.pollTimer = setInterval(() => {
      void this.pollOnce();
    }, this.pollIntervalMs);
    this.pollTimer.unref?.();

    // Immediate startup recovery pass for interrupted/queued jobs
    void this.pollOnce();
  }

  triggerPoll(): void {
    if (!this.running || this.shuttingDown) {
      return;
    }
    queueMicrotask(() => {
      void this.pollOnce();
    });
  }

  async stop(timeoutMs = 15_000): Promise<StructuringWorkerStopResult> {
    this.shuttingDown = true;
    this.running = false;
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    // Signal cancellation to all in-flight jobs and provider requests
    if (!this.shutdownController.signal.aborted) {
      this.shutdownController.abort();
    }

    if (this.activeJobs.size === 0) {
      return { drained: true, remainingActiveJobs: 0 };
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.allSettled([...this.activeJobs.values()]),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, Math.max(0, timeoutMs));
        }),
      ]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }

    return {
      drained: this.activeJobs.size === 0,
      remainingActiveJobs: this.activeJobs.size,
    };
  }

  getMetrics(): StructuringWorkerMetrics {
    return {
      running: this.running,
      shuttingDown: this.shuttingDown,
      activeJobCount: this.activeJobs.size,
      concurrency: this.concurrency,
    };
  }

  /**
   * Fails any running jobs whose lease expired and that have exhausted retries,
   * cleans up their abandoned non-active generation documents, then claims
   * eligible queued or recoverable expired-lease jobs up to `concurrency`.
   */
  async pollOnce(): Promise<number> {
    if (this.shuttingDown || this.polling || getDatabaseStatus() !== 1) {
      return 0;
    }

    this.polling = true;
    let claimedCount = 0;

    try {
      await this.failExhaustedExpiredJobs();

      while (!this.shuttingDown && this.activeJobs.size < this.concurrency) {
        const claimed = await this.claimNextEligibleJob();
        if (!claimed) {
          break;
        }
        claimedCount += 1;
        this.launchClaimedJob(claimed.job, claimed.claimToken);
      }

      return claimedCount;
    } catch (error) {
      logger.error('Structuring worker poll failed', error);
      return claimedCount;
    } finally {
      this.polling = false;
    }
  }

  async failExhaustedExpiredJobs(): Promise<number> {
    const now = new Date();
    const exhausted = await MaterialStructuringJob.find({
      status: 'running',
      $or: [{ leaseExpiresAt: null }, { leaseExpiresAt: { $lte: now } }],
      $expr: { $gte: ['$attemptCount', '$maxAttempts'] },
    }).limit(20);

    let failedCount = 0;
    for (const job of exhausted) {
      const abandonedClaimToken = job.claimToken ?? null;
      const updated = await MaterialStructuringJob.findOneAndUpdate(
        {
          _id: job._id,
          status: 'running',
          claimToken: abandonedClaimToken,
          $or: [{ leaseExpiresAt: null }, { leaseExpiresAt: { $lte: now } }],
          $expr: { $gte: ['$attemptCount', '$maxAttempts'] },
        },
        {
          $set: {
            status: 'failed',
            stage: 'failed',
            completedAt: now,
            leaseExpiresAt: null,
            claimToken: null,
            errorCode: 'STRUCTURING_TIMEOUT',
            errorMessage:
              'Structuring job lease expired after reaching maximum retry attempts',
          },
        },
        { new: true },
      );

      if (!updated) {
        continue;
      }

      failedCount += 1;

      // Release Material lock ONLY if it still belongs to this job and abandoned claim
      await Material.findOneAndUpdate(
        {
          _id: updated.materialId,
          userId: updated.userId,
          structuringJobId: updated.jobId,
          $or: [
            { structuringClaimToken: abandonedClaimToken },
            { structuringClaimToken: null },
          ],
        },
        {
          $set: {
            structuringStatus: 'failed',
            structuringErrorCode: 'STRUCTURING_TIMEOUT',
            structuringJobId: null,
            structuringClaimToken: null,
            structuringStartedAt: null,
            structuringLeaseExpiresAt: null,
          },
        },
        { new: true },
      ).catch(() => {});

      // Clean up partial docs belonging exclusively to this abandoned non-active generation
      await cleanupAbandonedGeneration(
        updated.materialId,
        String(updated.userId),
        updated.generationVersion,
      ).catch((cleanupError) => {
        logger.error(
          `Failed to clean up abandoned generation v${updated.generationVersion} for material ${updated.materialId}`,
          cleanupError,
        );
      });
    }

    return failedCount;
  }

  private async claimNextEligibleJob(): Promise<{
    job: IMaterialStructuringJob;
    claimToken: string;
  } | null> {
    const now = new Date();
    const nextLease = new Date(now.getTime() + this.leaseMs);
    const claimToken = crypto.randomUUID();

    const claimed = await MaterialStructuringJob.findOneAndUpdate(
      {
        $or: [
          { status: 'queued' },
          {
            status: 'running',
            $or: [{ leaseExpiresAt: null }, { leaseExpiresAt: { $lte: now } }],
            $expr: { $lt: ['$attemptCount', '$maxAttempts'] },
          },
        ],
      },
      {
        $set: {
          status: 'running',
          claimToken,
          startedAt: now,
          leaseExpiresAt: nextLease,
        },
        $inc: {
          attemptCount: 1,
        },
      },
      {
        sort: { createdAt: 1 },
        new: true,
      },
    );

    if (!claimed) {
      return null;
    }

    return { job: claimed, claimToken };
  }

  private launchClaimedJob(
    job: IMaterialStructuringJob,
    claimToken: string,
  ): void {
    const activeKey = `${job.jobId}::${claimToken}`;
    const execution = this.service
      .executeStructuringJob(job, claimToken, this.shutdownController.signal)
      .catch((error) => {
        logger.error(
          `Unhandled error in structuring worker for job ${job.jobId}`,
          error,
        );
      })
      .finally(() => {
        this.activeJobs.delete(activeKey);
        if (this.running && !this.shuttingDown) {
          this.triggerPoll();
        }
      });

    this.activeJobs.set(activeKey, execution);
  }
}

export const structuringWorkerService = new StructuringWorkerService(
  contentStructuringService,
);
