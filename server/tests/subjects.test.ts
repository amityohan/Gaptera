import type { HydratedDocument } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { Concept } from '../src/models/concept.model.js';
import { ConceptProgress } from '../src/models/conceptProgress.model.js';
import { LearningSession } from '../src/models/learningSession.model.js';
import { Material } from '../src/models/material.model.js';
import { Subject, type ISubject } from '../src/models/subject.model.js';
import { signAuthToken } from '../src/utils/jwt.js';

const USER_A = '507f1f77bcf86cd799439011';
const USER_B = '507f1f77bcf86cd799439022';
const SUBJ_1 = '507f1f77bcf86cd799439101';
const MAT_1 = '507f1f77bcf86cd799439201';
const MAT_2 = '507f1f77bcf86cd799439202';

function makeSubjectDoc(
  id: string,
  userId: string,
  overrides: Partial<ISubject> = {},
): HydratedDocument<ISubject> {
  const now = new Date('2026-12-07T00:00:00.000Z');
  return {
    _id: id,
    userId,
    name: overrides.name ?? 'Operating Systems',
    description: overrides.description ?? 'Kernel, memory, and scheduling',
    color: overrides.color ?? 'violet',
    icon: overrides.icon ?? 'code',
    createdAt: now,
    updatedAt: now,
  } as unknown as HydratedDocument<ISubject>;
}

describe('Subjects API (/api/subjects)', () => {
  const app = createApp();
  const origin = 'http://localhost:5173';
  const cookieA = `gaptera_token=${signAuthToken(USER_A)}`;
  const cookieB = `gaptera_token=${signAuthToken(USER_B)}`;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/subjects');
    expect(res.status).toBe(401);
  });

  it('validates subject name, color, and icon on create', async () => {
    const badName = await request(app)
      .post('/api/subjects')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ name: 'A', color: 'violet', icon: 'book' });
    expect(badName.status).toBe(400);

    const badColor = await request(app)
      .post('/api/subjects')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ name: 'Algorithms', color: 'neon-pink', icon: 'book' });
    expect(badColor.status).toBe(400);
  });

  it('enforces ownership when adding materials to another user subject', async () => {
    vi.spyOn(Subject, 'exists').mockResolvedValue(null);

    const res = await request(app)
      .post(`/api/subjects/${SUBJ_1}/materials`)
      .set('Origin', origin)
      .set('Cookie', cookieB)
      .send({ materialIds: [MAT_1] });

    expect(res.status).toBe(404);
  });

  it('deleting a subject unassigns its materials without deleting them', async () => {
    vi.spyOn(Subject, 'findOne').mockResolvedValue(makeSubjectDoc(SUBJ_1, USER_A));
    const matUpdateSpy = vi.spyOn(Material, 'updateMany').mockResolvedValue({
      acknowledged: true,
      matchedCount: 2,
      modifiedCount: 2,
      upsertedCount: 0,
      upsertedId: null,
    });
    const matDeleteSpy = vi.spyOn(Material, 'deleteMany');
    const subjDeleteSpy = vi.spyOn(Subject, 'deleteOne').mockResolvedValue({
      acknowledged: true,
      deletedCount: 1,
    });

    const res = await request(app)
      .delete(`/api/subjects/${SUBJ_1}`)
      .set('Origin', origin)
      .set('Cookie', cookieA);

    expect(res.status).toBe(200);
    expect(res.body.unassignedMaterialsCount).toBe(2);
    expect(matUpdateSpy).toHaveBeenCalledTimes(1);
    expect(matDeleteSpy).not.toHaveBeenCalled();
    expect(subjDeleteSpy).toHaveBeenCalledTimes(1);
  });

  it('aggregates covered percentage from actual active-generation concept counts rather than averaging material percentages', async () => {
    vi.spyOn(Subject, 'find').mockReturnValue({
      sort: vi.fn().mockResolvedValue([makeSubjectDoc(SUBJ_1, USER_A)]),
    } as never);

    // Material 1 has 1 concept (100% covered); Material 2 has 3 active concepts (0% covered) + 1 obsolete v1 concept
    // Weighted actual coveredPercent = 1 / 4 = 25% (NOT average of 100% and 0% = 50%!)
    vi.spyOn(Material, 'find').mockReturnValue({
      sort: vi.fn().mockResolvedValue([
        {
          _id: MAT_1,
          userId: USER_A,
          subjectId: SUBJ_1,
          structuringStatus: 'ready',
          activeStructuringVersion: 1,
        },
        {
          _id: MAT_2,
          userId: USER_A,
          subjectId: SUBJ_1,
          structuringStatus: 'ready',
          activeStructuringVersion: 2,
        },
      ]),
    } as never);

    vi.spyOn(Concept, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([
        { _id: 'c1', materialId: MAT_1, generationVersion: 1 },
        { _id: 'c2', materialId: MAT_2, generationVersion: 2 },
        { _id: 'c3', materialId: MAT_2, generationVersion: 2 },
        { _id: 'c4', materialId: MAT_2, generationVersion: 2 },
        // Obsolete generation v1 for MAT_2 must be excluded
        { _id: 'c_old', materialId: MAT_2, generationVersion: 1 },
      ]),
    } as never);

    vi.spyOn(ConceptProgress, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([
        {
          conceptId: 'c1',
          materialId: MAT_1,
          generationVersion: 1,
          latestStatus: 'covered',
          lastAssessedAt: new Date(),
          nextRevisionAt: new Date(Date.now() + 3 * 86_400_000),
          revisionIntervalMinutes: 4320,
          consecutiveCoveredCount: 2,
          coveredCount: 2,
        },
        {
          conceptId: 'c_old',
          materialId: MAT_2,
          generationVersion: 1,
          latestStatus: 'covered',
          lastAssessedAt: new Date(),
        },
      ]),
    } as never);

    vi.spyOn(LearningSession, 'aggregate').mockResolvedValue([
      { _id: MAT_1, count: 2 },
    ] as never);

    const res = await request(app)
      .get('/api/subjects')
      .set('Cookie', cookieA);

    expect(res.status).toBe(200);
    expect(res.body.subjects).toHaveLength(1);
    expect(res.body.subjects[0].stats.totalActiveConcepts).toBe(4);
    expect(res.body.subjects[0].stats.coveredCount).toBe(1);
    expect(res.body.subjects[0].stats.notAssessedCount).toBe(3);
    expect(res.body.subjects[0].stats.coveredPercent).toBe(25);
    expect(res.body.subjects[0].stats.completedSessionsCount).toBe(2);
  });
});
