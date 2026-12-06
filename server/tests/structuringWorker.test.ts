import { Types } from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as databaseConfig from '../src/config/database.js';
import { Concept } from '../src/models/concept.model.js';
import { ConceptRelationship } from '../src/models/conceptRelationship.model.js';
import { Material } from '../src/models/material.model.js';
import {
  MaterialStructuringJob,
  type IMaterialStructuringJob,
} from '../src/models/materialStructuringJob.model.js';
import { Subtopic } from '../src/models/subtopic.model.js';
import { Topic } from '../src/models/topic.model.js';
import { VisualInterpretation } from '../src/models/visualInterpretation.model.js';
import type { ContentStructuringService } from '../src/services/structuring/contentStructuring.service.js';
import { StructuringWorkerService } from '../src/services/structuring/structuringWorker.service.js';

function makeJobDoc(
  overrides: Partial<IMaterialStructuringJob> = {},
): IMaterialStructuringJob {
  const now = new Date('2026-12-06T00:00:00.000Z');
  return {
    jobId: overrides.jobId ?? 'job-1',
    claimToken: overrides.claimToken ?? 'claim-token-1',
    materialId: overrides.materialId ?? new Types.ObjectId(),
    userId: overrides.userId ?? new Types.ObjectId(),
    generationVersion: overrides.generationVersion ?? 1,
    profile: overrides.profile ?? 'balanced',
    regenerate: overrides.regenerate ?? false,
    status: overrides.status ?? 'running',
    stage: overrides.stage ?? 'queued',
    attemptCount: overrides.attemptCount ?? 1,
    maxAttempts: overrides.maxAttempts ?? 2,
    leaseExpiresAt: overrides.leaseExpiresAt ?? new Date(Date.now() + 60_000),
    startedAt: overrides.startedAt ?? now,
    completedAt: overrides.completedAt ?? null,
    errorCode: overrides.errorCode ?? null,
    errorMessage: overrides.errorMessage ?? null,
    totalPages: overrides.totalPages ?? 2,
    totalChunks: overrides.totalChunks ?? 0,
    completedChunks: overrides.completedChunks ?? 0,
    cacheHits: overrides.cacheHits ?? 0,
    cacheMisses: overrides.cacheMisses ?? 0,
    incompleteCoverage: overrides.incompleteCoverage ?? false,
    coveredPageNumbers: overrides.coveredPageNumbers ?? [],
    uncoveredPageNumbers: overrides.uncoveredPageNumbers ?? [],
    coverageReason: overrides.coverageReason ?? null,
    visualReferences: overrides.visualReferences ?? [],
    createdAt: now,
    updatedAt: now,
  };
}

describe('StructuringWorkerService (Phase 5C.3 async worker)', () => {
  beforeEach(() => {
    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(1);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enforces bounded concurrency, propagates AbortSignal on shutdown, and reports drained status', async () => {
    const receivedSignals: AbortSignal[] = [];
    const receivedTokens: string[] = [];

    const executeMock = vi.fn(
      (_job: IMaterialStructuringJob, claimToken: string, signal?: AbortSignal) => {
        receivedTokens.push(claimToken);
        if (signal) receivedSignals.push(signal);
        return new Promise<void>((resolve) => {
          signal?.addEventListener('abort', () => resolve(), { once: true });
        });
      },
    );
    const serviceStub = {
      setOnJobEnqueued: vi.fn(),
      executeStructuringJob: executeMock,
    } as unknown as ContentStructuringService;

    vi.spyOn(MaterialStructuringJob, 'find').mockReturnValue({
      limit: vi.fn().mockResolvedValue([]),
    } as never);
    const claimSpy = vi
      .spyOn(MaterialStructuringJob, 'findOneAndUpdate')
      .mockResolvedValueOnce(makeJobDoc({ jobId: 'job-1' }) as never)
      .mockResolvedValueOnce(makeJobDoc({ jobId: 'job-2' }) as never)
      .mockResolvedValueOnce(makeJobDoc({ jobId: 'job-3' }) as never);

    const worker = new StructuringWorkerService(serviceStub, {
      concurrency: 2,
      pollIntervalMs: 60_000,
    });

    const claimed = await worker.pollOnce();
    expect(claimed).toBe(2);
    expect(claimSpy).toHaveBeenCalledTimes(2);
    expect(worker.getMetrics().activeJobCount).toBe(2);
    expect(receivedTokens).toHaveLength(2);
    expect(receivedTokens[0]).not.toBe(receivedTokens[1]);
    expect(receivedSignals.every((s) => !s.aborted)).toBe(true);

    // Graceful shutdown must stop accepting new jobs, abort signal, and wait for active tasks to settle
    const stopResult = await worker.stop(5_000);
    expect(stopResult).toEqual({ drained: true, remainingActiveJobs: 0 });
    expect(worker.getMetrics().shuttingDown).toBe(true);
    expect(receivedSignals.every((s) => s.aborted)).toBe(true);
    expect(await worker.pollOnce()).toBe(0);
  });

  it('reports drained=false when an in-progress task exceeds the shutdown deadline so DB is not disconnected prematurely', async () => {
    let releaseHung!: () => void;
    const hungPromise = new Promise<void>((r) => {
      releaseHung = r;
    });
    const serviceStub = {
      setOnJobEnqueued: vi.fn(),
      executeStructuringJob: vi.fn(() => hungPromise),
    } as unknown as ContentStructuringService;

    vi.spyOn(MaterialStructuringJob, 'find').mockReturnValue({
      limit: vi.fn().mockResolvedValue([]),
    } as never);
    vi.spyOn(MaterialStructuringJob, 'findOneAndUpdate')
      .mockResolvedValueOnce(makeJobDoc({ jobId: 'hung-job' }) as never)
      .mockResolvedValueOnce(null);

    const worker = new StructuringWorkerService(serviceStub, { concurrency: 1 });
    await worker.pollOnce();

    const stopResult = await worker.stop(25);
    expect(stopResult).toEqual({ drained: false, remainingActiveJobs: 1 });
    releaseHung();
    await hungPromise;
  });

  it('fails exhausted expired-lease jobs, releases fenced Material lock, and cleans up abandoned non-active generation docs', async () => {
    const matId = new Types.ObjectId();
    const userId = new Types.ObjectId();
    const expiredJob = {
      _id: new Types.ObjectId(),
      ...makeJobDoc({
        jobId: 'expired-job-1',
        claimToken: 'abandoned-claim-1',
        materialId: matId,
        userId,
        generationVersion: 2,
        attemptCount: 2,
        maxAttempts: 2,
        leaseExpiresAt: new Date(Date.now() - 10_000),
      }),
    };

    vi.spyOn(MaterialStructuringJob, 'find').mockReturnValue({
      limit: vi.fn().mockResolvedValue([expiredJob]),
    } as never);
    vi.spyOn(MaterialStructuringJob, 'findOneAndUpdate')
      .mockResolvedValueOnce({ ...expiredJob, status: 'failed', claimToken: null } as never)
      .mockResolvedValueOnce(null);
    const matUpdateSpy = vi
      .spyOn(Material, 'findOneAndUpdate')
      .mockResolvedValue({
        _id: matId,
        activeStructuringVersion: 1,
      } as never);
    vi.spyOn(Material, 'findOne').mockReturnValue({
      select: vi.fn().mockResolvedValue({ activeStructuringVersion: 1 }),
    } as never);
    vi.spyOn(VisualInterpretation, 'deleteMany').mockResolvedValue({
      acknowledged: true,
      deletedCount: 0,
    } as never);
    const delRelSpy = vi
      .spyOn(ConceptRelationship, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 });
    const delConceptSpy = vi
      .spyOn(Concept, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 1 });
    const delSubtopicSpy = vi
      .spyOn(Subtopic, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 0 });
    const delTopicSpy = vi
      .spyOn(Topic, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 1 });

    const serviceStub = {
      setOnJobEnqueued: vi.fn(),
      executeStructuringJob: vi.fn(),
    } as unknown as ContentStructuringService;

    const worker = new StructuringWorkerService(serviceStub, { concurrency: 1 });
    const claimed = await worker.pollOnce();

    expect(claimed).toBe(0);
    expect(matUpdateSpy).toHaveBeenCalledWith(
      {
        _id: matId,
        userId,
        structuringJobId: 'expired-job-1',
        $or: [
          { structuringClaimToken: 'abandoned-claim-1' },
          { structuringClaimToken: null },
        ],
      },
      {
        $set: expect.objectContaining({
          structuringStatus: 'failed',
          structuringErrorCode: 'STRUCTURING_TIMEOUT',
          structuringJobId: null,
          structuringClaimToken: null,
        }),
      },
      { new: true },
    );
    const abandonedFilter = {
      materialId: matId,
      userId: String(userId),
      generationVersion: 2,
    };
    expect(delRelSpy).toHaveBeenCalledWith(abandonedFilter);
    expect(delConceptSpy).toHaveBeenCalledWith(abandonedFilter);
    expect(delSubtopicSpy).toHaveBeenCalledWith(abandonedFilter);
    expect(delTopicSpy).toHaveBeenCalledWith(abandonedFilter);
  });
});
