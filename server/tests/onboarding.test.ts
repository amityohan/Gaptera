import type { HydratedDocument } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { LearningSession } from '../src/models/learningSession.model.js';
import { Material } from '../src/models/material.model.js';
import { PalaceAssignment } from '../src/models/palaceAssignment.model.js';
import {
  CURRENT_TUTORIAL_VERSION,
  User,
  type IUser,
  type IUserOnboarding,
} from '../src/models/user.model.js';
import { signAuthToken } from '../src/utils/jwt.js';

const USER_A_ID = '507f1f77bcf86cd799439011';
const USER_B_ID = '507f1f77bcf86cd799439022';

function makeMockUser(
  id: string,
  onboarding?: IUserOnboarding,
): HydratedDocument<IUser> {
  const now = new Date('2026-12-07T00:00:00.000Z');
  return {
    _id: id,
    name: 'Test Learner',
    email: `${id}@gaptera.dev`,
    passwordHash: '$2a$04$placeholder',
    onboarding,
    createdAt: now,
    updatedAt: now,
  } as unknown as HydratedDocument<IUser>;
}

describe('Onboarding API (/api/onboarding)', () => {
  const app = createApp();
  const validOrigin = 'http://localhost:5173';
  const authCookieA = `gaptera_token=${signAuthToken(USER_A_ID)}`;
  const authCookieB = `gaptera_token=${signAuthToken(USER_B_ID)}`;

  beforeEach(() => {
    vi.spyOn(Material, 'exists').mockResolvedValue(null);
    vi.spyOn(LearningSession, 'exists').mockResolvedValue(null);
    vi.spyOn(PalaceAssignment, 'exists').mockResolvedValue(null);
    vi.spyOn(User, 'updateOne').mockResolvedValue({
      acknowledged: true,
      matchedCount: 1,
      modifiedCount: 1,
      upsertedCount: 0,
      upsertedId: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated access with 401', async () => {
    const getRes = await request(app).get('/api/onboarding');
    expect(getRes.status).toBe(401);

    const patchRes = await request(app)
      .patch('/api/onboarding')
      .set('Origin', validOrigin)
      .send({ tutorialStatus: 'skipped' });
    expect(patchRes.status).toBe(401);
  });

  it('defaults legacy/existing users without onboarding subdocument to completed so they are not forced into onboarding', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(makeMockUser(USER_A_ID, undefined));

    const res = await request(app)
      .get('/api/onboarding')
      .set('Cookie', authCookieA);

    expect(res.status).toBe(200);
    expect(res.body.onboarding.tutorialStatus).toBe('completed');
    expect(res.body.onboarding.checklistDismissed).toBe(false);
  });

  it('returns not_started for newly registered users and syncs genuine milestones without counting ordinary Feynman sessions as revision', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(
      makeMockUser(USER_A_ID, {
        tutorialStatus: 'not_started',
        currentStep: 0,
        tutorialCompletedAt: null,
        completedMilestones: [],
        checklistDismissed: false,
        tutorialVersion: CURRENT_TUTORIAL_VERSION,
      }),
    );

    vi.spyOn(Material, 'exists').mockImplementation((rawFilter: unknown) => {
      const filter = (rawFilter ?? {}) as Record<string, unknown>;
      if (filter.structuringStatus === 'ready') {
        return Promise.resolve({ _id: 'm1' }) as never;
      }
      return Promise.resolve({ _id: 'm1' }) as never;
    });

    vi.spyOn(LearningSession, 'exists').mockImplementation(
      (rawFilter: unknown) => {
        const filter = (rawFilter ?? {}) as Record<string, unknown>;
        if (filter.sessionPurpose === 'revision') {
          return Promise.resolve(null) as never;
        }
        return Promise.resolve({ _id: 's1' }) as never;
      },
    );

    const updateSpy = vi.spyOn(User, 'updateOne');

    const res = await request(app)
      .get('/api/onboarding')
      .set('Cookie', authCookieA);

    expect(res.status).toBe(200);
    expect(res.body.onboarding.tutorialStatus).toBe('not_started');
    expect(res.body.onboarding.completedMilestones).toEqual([
      'upload_material',
      'generate_structure',
      'complete_feynman_session',
    ]);
    expect(res.body.onboarding.completedMilestones).not.toContain(
      'complete_revision_session',
    );
    expect(updateSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps previously earned milestones sticky even if the original material is later deleted', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(
      makeMockUser(USER_A_ID, {
        tutorialStatus: 'completed',
        currentStep: 8,
        tutorialCompletedAt: new Date('2026-12-07T00:00:00.000Z'),
        completedMilestones: ['upload_material', 'generate_structure'],
        checklistDismissed: false,
        tutorialVersion: CURRENT_TUTORIAL_VERSION,
      }),
    );

    // Simulate all materials deleted
    vi.spyOn(Material, 'exists').mockResolvedValue(null);

    const res = await request(app)
      .get('/api/onboarding')
      .set('Cookie', authCookieA);

    expect(res.status).toBe(200);
    expect(res.body.onboarding.completedMilestones).toEqual([
      'upload_material',
      'generate_structure',
    ]);
  });

  it('updates tutorial progress, checklist dismissal, and replayTutorial without resetting earned milestones, scoped to authenticated user', async () => {
    vi.spyOn(User, 'findById').mockImplementation((id: unknown) => {
      const idStr = String(id);
      if (idStr === USER_B_ID) {
        return Promise.resolve(
          makeMockUser(USER_B_ID, {
            tutorialStatus: 'completed',
            currentStep: 8,
            tutorialCompletedAt: new Date('2026-12-07T00:00:00.000Z'),
            completedMilestones: ['upload_material'],
            checklistDismissed: true,
            tutorialVersion: CURRENT_TUTORIAL_VERSION,
          }),
        ) as never;
      }
      return Promise.resolve(null) as never;
    });

    const updateSpy = vi.spyOn(User, 'updateOne');

    const res = await request(app)
      .patch('/api/onboarding')
      .set('Origin', validOrigin)
      .set('Cookie', authCookieB)
      .send({ replayTutorial: true, checklistDismissed: false });

    expect(res.status).toBe(200);
    expect(res.body.onboarding.tutorialStatus).toBe('in_progress');
    expect(res.body.onboarding.currentStep).toBe(0);
    expect(res.body.onboarding.checklistDismissed).toBe(false);
    expect(res.body.onboarding.completedMilestones).toEqual(['upload_material']);

    const [filterArg] = updateSpy.mock.calls[0];
    expect(String((filterArg as { _id: unknown })._id)).toBe(USER_B_ID);
  });

  it('rejects invalid PATCH payloads with 400', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(makeMockUser(USER_A_ID));

    const res = await request(app)
      .patch('/api/onboarding')
      .set('Origin', validOrigin)
      .set('Cookie', authCookieA)
      .send({ currentStep: 99 });

    expect(res.status).toBe(400);
  });
});
