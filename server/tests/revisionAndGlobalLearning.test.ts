import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import * as databaseConfig from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { Concept } from '../src/models/concept.model.js';
import { ConceptProgress } from '../src/models/conceptProgress.model.js';
import { LearningSession } from '../src/models/learningSession.model.js';
import { Material } from '../src/models/material.model.js';
import { PalaceAssignment } from '../src/models/palaceAssignment.model.js';
import { PalaceRoomPreference } from '../src/models/palaceRoomPreference.model.js';
import { Topic } from '../src/models/topic.model.js';
import { recordCompletedSessionProgress } from '../src/services/learning/conceptProgress.service.js';
import {
  classifyRevisionCategory,
  computeNextRevisionSchedule,
  COVERED_INTERVAL_DAYS,
  MINUTES_MS,
  MINUTES_PER_DAY,
} from '../src/services/learning/revisionScheduler.js';
import { signAuthToken } from '../src/utils/jwt.js';

const USER_A = new Types.ObjectId().toString();

function makeAuthCookie(userId: string): string {
  return `${env.authCookieName}=${signAuthToken(userId)}`;
}

describe('Phase 9 Spaced Repetition Scheduler & Global Learning APIs', () => {
  const app = createApp();

  beforeEach(() => {
    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(1);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes deterministic revision intervals for incorrect, missing, partial, and covered progression capped at 60d', () => {
    const base = new Date('2026-12-06T10:00:00.000Z');

    // Incorrect & Missing -> 30 minutes, reset streak
    const inc = computeNextRevisionSchedule('incorrect', 4, base);
    expect(inc.revisionIntervalMinutes).toBe(30);
    expect(inc.consecutiveCoveredCount).toBe(0);
    expect(inc.nextRevisionAt.toISOString()).toBe('2026-12-06T10:30:00.000Z');

    const miss = computeNextRevisionSchedule('missing', 3, base);
    expect(miss.revisionIntervalMinutes).toBe(30);
    expect(miss.consecutiveCoveredCount).toBe(0);

    // Partial -> 1 day, reset streak
    const part = computeNextRevisionSchedule('partial', 2, base);
    expect(part.revisionIntervalMinutes).toBe(MINUTES_PER_DAY);
    expect(part.consecutiveCoveredCount).toBe(0);
    expect(part.nextRevisionAt.toISOString()).toBe('2026-12-07T10:00:00.000Z');

    // Covered progression: 1 -> 3 -> 7 -> 14 -> 30 -> 60 -> capped at 60
    let streak = 0;
    for (const expectedDays of [...COVERED_INTERVAL_DAYS, 60]) {
      const next = computeNextRevisionSchedule('covered', streak, base);
      expect(next.revisionIntervalMinutes).toBe(expectedDays * MINUTES_PER_DAY);
      expect(next.consecutiveCoveredCount).toBe(streak + 1);
      streak = next.consecutiveCoveredCount;
    }
  });

  it('classifies overdue, due_today, and upcoming mutually exclusively with timezone awareness', () => {
    const now = new Date('2026-12-06T12:00:00.000Z');
    // UTC (offset 0): end of today is 2026-12-06T23:59:59.999Z
    expect(
      classifyRevisionCategory(new Date(now.getTime() - 1000), now, 0),
    ).toBe('overdue');
    expect(
      classifyRevisionCategory(new Date(now.getTime() + 30 * MINUTES_MS), now, 0),
    ).toBe('due_today');
    expect(
      classifyRevisionCategory(new Date('2026-12-07T01:00:00.000Z'), now, 0),
    ).toBe('upcoming');
  });

  it('keeps schedule updates idempotent when the same completed session is processed twice', async () => {
    const sessionId = new Types.ObjectId();
    const conceptId = new Types.ObjectId();
    const findOneAndUpdateSpy = vi
      .spyOn(ConceptProgress, 'findOneAndUpdate')
      .mockResolvedValue(null as never);
    vi.spyOn(ConceptProgress, 'findOne').mockReturnValue({
      select: vi.fn().mockResolvedValue({
        _id: new Types.ObjectId(),
        processedSessionIds: [sessionId],
      }),
    } as never);
    const createSpy = vi.spyOn(ConceptProgress, 'create');

    await recordCompletedSessionProgress({
      _id: sessionId,
      userId: new Types.ObjectId(USER_A),
      materialId: new Types.ObjectId(),
      generationVersion: 1,
      topicId: new Types.ObjectId(),
      topicTitle: 'Memory',
      status: 'completed',
      conceptTargets: [{ conceptId, slug: 'active-recall', title: 'Active Recall' }],
      evaluation: {
        evaluatedAt: new Date(),
        conceptAssessments: [
          {
            conceptId,
            conceptTitle: 'Active Recall',
            status: 'covered',
            confidence: 'high',
          },
        ],
      },
    } as never);

    // Guarded by processedSessionIds: { $ne: sessionId } and did not create duplicate
    expect(findOneAndUpdateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        processedSessionIds: { $ne: sessionId },
      }),
      expect.any(Array),
      { new: true },
    );
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('aggregates active-generation revision queue with priority ordering and accurate progress counts', async () => {
    const matId = new Types.ObjectId();
    const topicId = new Types.ObjectId();
    const cIncorrect = new Types.ObjectId();
    const cPartial = new Types.ObjectId();
    const cCovered = new Types.ObjectId();
    const cUnassessed = new Types.ObjectId();
    const now = new Date();
    const past = new Date(now.getTime() - 60 * MINUTES_MS);
    const futureDays = new Date(now.getTime() + 3 * MINUTES_PER_DAY * MINUTES_MS);

    vi.spyOn(Material, 'find').mockReturnValue({
      select: vi.fn().mockReturnValue({
        sort: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue([
            {
              _id: matId,
              originalFileName: 'neuroscience.pdf',
              status: 'ready',
              structuringStatus: 'ready',
              activeStructuringVersion: 2,
              topicCount: 1,
              conceptCount: 4,
              updatedAt: now,
            },
          ]),
        }),
      }),
    } as never);

    vi.spyOn(LearningSession, 'find').mockReturnValue({
      sort: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([]),
      }),
    } as never);
    vi.spyOn(LearningSession, 'findOne').mockReturnValue({
      sort: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue(null),
      }),
    } as never);

    vi.spyOn(Topic, 'find').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([
          { _id: topicId, materialId: matId, title: 'Synapses', order: 0 },
        ]),
      }),
    } as never);

    vi.spyOn(Concept, 'find').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([
          { _id: cIncorrect, materialId: matId, topicId, title: 'Action Potential', order: 0, sourcePages: [{ pageNumber: 1 }] },
          { _id: cPartial, materialId: matId, topicId, title: 'Myelin Sheath', order: 1, sourcePages: [{ pageNumber: 2 }] },
          { _id: cCovered, materialId: matId, topicId, title: 'Resting Potential', order: 2, sourcePages: [{ pageNumber: 1 }] },
          { _id: cUnassessed, materialId: matId, topicId, title: 'Neurotransmitters', order: 3, sourcePages: [{ pageNumber: 3 }] },
        ]),
      }),
    } as never);

    vi.spyOn(ConceptProgress, 'find').mockReturnValue({
      lean: vi.fn().mockResolvedValue([
        {
          conceptId: cPartial,
          latestStatus: 'partial',
          attemptCount: 1,
          lastAssessedAt: past,
          nextRevisionAt: past,
          revisionIntervalMinutes: MINUTES_PER_DAY,
          consecutiveCoveredCount: 0,
          processedSessionIds: [],
        },
        {
          conceptId: cIncorrect,
          latestStatus: 'incorrect',
          attemptCount: 1,
          lastAssessedAt: past,
          nextRevisionAt: past,
          revisionIntervalMinutes: 30,
          consecutiveCoveredCount: 0,
          processedSessionIds: [],
        },
        {
          conceptId: cCovered,
          latestStatus: 'covered',
          attemptCount: 2,
          lastAssessedAt: past,
          nextRevisionAt: futureDays,
          revisionIntervalMinutes: 3 * MINUTES_PER_DAY,
          consecutiveCoveredCount: 2,
          processedSessionIds: [],
        },
      ]),
    } as never);

    vi.spyOn(PalaceAssignment, 'find').mockReturnValue({
      lean: vi.fn().mockResolvedValue([]),
    } as never);
    vi.spyOn(PalaceRoomPreference, 'find').mockReturnValue({
      lean: vi.fn().mockResolvedValue([]),
    } as never);

    const revRes = await request(app)
      .get('/api/learning/revisions?tzOffsetMinutes=0')
      .set('Cookie', makeAuthCookie(USER_A));
    expect(revRes.status).toBe(200);
    expect(revRes.body.summary).toEqual({
      overdueCount: 2,
      dueTodayCount: 0,
      upcomingCount: 1,
      notAssessedCount: 1,
      totalDueNow: 2,
    });
    // Incorrect prioritized ahead of Partial in overdue queue
    expect(revRes.body.overdue.map((i: { conceptTitle: string }) => i.conceptTitle)).toEqual([
      'Action Potential',
      'Myelin Sheath',
    ]);

    const progRes = await request(app)
      .get('/api/learning/progress?tzOffsetMinutes=0')
      .set('Cookie', makeAuthCookie(USER_A));
    expect(progRes.status).toBe(200);
    expect(progRes.body.summary).toMatchObject({
      totalConcepts: 4,
      assessedCount: 3,
      notAssessedCount: 1,
      coveredCount: 1,
      partialCount: 1,
      incorrectCount: 1,
      missingCount: 0,
      assessmentCoveragePercent: 75,
      coveredPercent: 25,
      dueForRevisionCount: 2,
    });
  });
});
