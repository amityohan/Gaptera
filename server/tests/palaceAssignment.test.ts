import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import * as databaseConfig from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { Concept } from '../src/models/concept.model.js';
import { Material } from '../src/models/material.model.js';
import { PalaceAssignment } from '../src/models/palaceAssignment.model.js';
import { PalaceRoomPreference } from '../src/models/palaceRoomPreference.model.js';
import { Topic } from '../src/models/topic.model.js';
import { signAuthToken } from '../src/utils/jwt.js';

const USER_A = new Types.ObjectId().toString();
const USER_B = new Types.ObjectId().toString();
const MATERIAL_ID = new Types.ObjectId().toString();
const TOPIC_ID = new Types.ObjectId().toString();
const CONCEPT_1 = new Types.ObjectId().toString();
const CONCEPT_2 = new Types.ObjectId().toString();
const VALID_ORIGIN = env.clientOrigin;

function makeAuthCookie(userId: string): string {
  const token = signAuthToken(userId);
  return `${env.authCookieName}=${token}`;
}

function makeLean<T>(val: T) {
  return { lean: vi.fn().mockResolvedValue(val) } as never;
}

describe('PalaceAssignment API — ownership, uniqueness, reassignment, and persistence', () => {
  const app = createApp();

  beforeEach(() => {
    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(1);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enforces material ownership (404 for non-owners) and isolates active generation', async () => {
    vi.spyOn(Material, 'findOne').mockImplementation((filter?: unknown) => {
      const f = filter as Record<string, unknown> | undefined;
      if (f?.userId === USER_A) {
        return makeLean({
          _id: new Types.ObjectId(MATERIAL_ID),
          userId: USER_A,
          structuringStatus: 'ready',
          activeStructuringVersion: 2,
        });
      }
      return makeLean(null);
    });

    const findSpy = vi.spyOn(PalaceAssignment, 'find').mockReturnValue({
      sort: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([]),
      }),
    } as never);
    vi.spyOn(PalaceRoomPreference, 'find').mockReturnValue({
      sort: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([]),
      }),
    } as never);

    const forbiddenRes = await request(app)
      .get(`/api/materials/${MATERIAL_ID}/palace/assignments`)
      .set('Cookie', makeAuthCookie(USER_B));
    expect(forbiddenRes.status).toBe(404);

    const ownerRes = await request(app)
      .get(`/api/materials/${MATERIAL_ID}/palace/assignments`)
      .set('Cookie', makeAuthCookie(USER_A));
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body).toEqual({
      materialId: MATERIAL_ID,
      activeGenerationVersion: 2,
      assignments: [],
      roomPreferences: [],
    });
    expect(findSpy).toHaveBeenCalledWith(
      expect.objectContaining({ generationVersion: 2 }),
    );
  });

  it('rejects invalid physical object IDs and prevents silent overwrites (409) until confirmReassign=true', async () => {
    vi.spyOn(Material, 'findOne').mockReturnValue(
      makeLean({
        _id: new Types.ObjectId(MATERIAL_ID),
        userId: USER_A,
        structuringStatus: 'ready',
        activeStructuringVersion: 1,
      }),
    );
    vi.spyOn(Topic, 'findOne').mockReturnValue(
      makeLean({ _id: new Types.ObjectId(TOPIC_ID), generationVersion: 1 }),
    );
    vi.spyOn(Concept, 'findOne').mockReturnValue(
      makeLean({ _id: new Types.ObjectId(CONCEPT_1), topicId: new Types.ObjectId(TOPIC_ID) }),
    );
    vi.spyOn(PalaceRoomPreference, 'findOne').mockReturnValue(makeLean(null));

    // Invalid physical objectId -> 400
    const badObjectRes = await request(app)
      .put(`/api/materials/${MATERIAL_ID}/palace/assignments`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', makeAuthCookie(USER_A))
      .send({
        topicId: TOPIC_ID,
        roomSectionId: 'section-0',
        objectId: 'floating_orb_99',
        conceptId: CONCEPT_1,
      });
    expect(badObjectRes.status).toBe(400);

    // Existing assignment for CONCEPT_1 on 'bookshelf' -> 409 without confirmReassign
    const existingId = new Types.ObjectId();
    const now = new Date();
    const existingDoc = {
      _id: existingId,
      userId: new Types.ObjectId(USER_A),
      materialId: new Types.ObjectId(MATERIAL_ID),
      generationVersion: 1,
      topicId: new Types.ObjectId(TOPIC_ID),
      roomSectionId: 'section-0',
      objectId: 'bookshelf' as const,
      conceptId: new Types.ObjectId(CONCEPT_1),
      personalMemoryAssociation: 'Shelves = OSI layers',
      createdAt: now,
      updatedAt: now,
    };

    vi.spyOn(PalaceAssignment, 'findOne')
      .mockResolvedValueOnce(existingDoc as never) // existingForConcept
      .mockResolvedValueOnce(null as never); // existingForObject ('sofa')

    const conflictRes = await request(app)
      .put(`/api/materials/${MATERIAL_ID}/palace/assignments`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', makeAuthCookie(USER_A))
      .send({
        topicId: TOPIC_ID,
        roomSectionId: 'section-0',
        objectId: 'sofa',
        conceptId: CONCEPT_1,
        personalMemoryAssociation: 'Cushions = layers',
      });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.code).toBe('CONCEPT_ALREADY_ASSIGNED');
    expect(conflictRes.body.existingAssignment.objectId).toBe('bookshelf');

    // Explicit confirmReassign=true deletes old location and creates new one
    vi.spyOn(PalaceAssignment, 'findOne')
      .mockResolvedValueOnce(existingDoc as never)
      .mockResolvedValueOnce(null as never);
    const deleteManySpy = vi
      .spyOn(PalaceAssignment, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 1 } as never);
    const newId = new Types.ObjectId();
    vi.spyOn(PalaceAssignment, 'create').mockResolvedValue({
      ...existingDoc,
      _id: newId,
      objectId: 'sofa',
      personalMemoryAssociation: 'Cushions = layers',
    } as never);

    const movedRes = await request(app)
      .put(`/api/materials/${MATERIAL_ID}/palace/assignments`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', makeAuthCookie(USER_A))
      .send({
        topicId: TOPIC_ID,
        roomSectionId: 'section-0',
        objectId: 'sofa',
        conceptId: CONCEPT_1,
        personalMemoryAssociation: 'Cushions = layers',
        confirmReassign: true,
      });
    expect(movedRes.status).toBe(200);
    expect(deleteManySpy).toHaveBeenCalledWith({ _id: { $in: [existingId] } });
    expect(movedRes.body.assignment.objectId).toBe('sofa');
    expect(movedRes.body.assignment.personalMemoryAssociation).toBe(
      'Cushions = layers',
    );
  });

  it('deletes an assignment without affecting other concepts or progress', async () => {
    const assignmentId = new Types.ObjectId();
    vi.spyOn(Material, 'findOne').mockReturnValue(
      makeLean({
        _id: new Types.ObjectId(MATERIAL_ID),
        userId: USER_A,
        structuringStatus: 'ready',
        activeStructuringVersion: 1,
      }),
    );
    vi.spyOn(PalaceAssignment, 'findOneAndDelete').mockResolvedValue({
      _id: assignmentId,
      conceptId: new Types.ObjectId(CONCEPT_2),
    } as never);

    const res = await request(app)
      .delete(`/api/materials/${MATERIAL_ID}/palace/assignments/${assignmentId.toString()}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', makeAuthCookie(USER_A));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deletedId: assignmentId.toString() });
  });

  it('requires confirmation (409) before changing room environment when assignments exist, then clears assignments on confirm', async () => {
    vi.spyOn(Material, 'findOne').mockReturnValue(
      makeLean({
        _id: new Types.ObjectId(MATERIAL_ID),
        userId: USER_A,
        structuringStatus: 'ready',
        activeStructuringVersion: 1,
      }),
    );
    vi.spyOn(Topic, 'findOne').mockReturnValue(
      makeLean({ _id: new Types.ObjectId(TOPIC_ID), generationVersion: 1 }),
    );
    vi.spyOn(PalaceRoomPreference, 'findOne').mockReturnValue(
      makeLean({ environmentId: 'living_room' }),
    );
    vi.spyOn(PalaceAssignment, 'countDocuments').mockResolvedValue(2 as never);

    const conflictRes = await request(app)
      .put(`/api/materials/${MATERIAL_ID}/palace/rooms/${TOPIC_ID}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', makeAuthCookie(USER_A))
      .send({ environmentId: 'library' });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.code).toBe('ROOM_CHANGE_CONFIRMATION_REQUIRED');
    expect(conflictRes.body.assignmentCount).toBe(2);

    const deleteManySpy = vi
      .spyOn(PalaceAssignment, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 2 } as never);
    const now = new Date();
    vi.spyOn(PalaceRoomPreference, 'findOneAndUpdate').mockResolvedValue({
      _id: new Types.ObjectId(),
      userId: new Types.ObjectId(USER_A),
      materialId: new Types.ObjectId(MATERIAL_ID),
      generationVersion: 1,
      topicId: new Types.ObjectId(TOPIC_ID),
      environmentId: 'library',
      createdAt: now,
      updatedAt: now,
    } as never);

    const confirmedRes = await request(app)
      .put(`/api/materials/${MATERIAL_ID}/palace/rooms/${TOPIC_ID}`)
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', makeAuthCookie(USER_A))
      .send({ environmentId: 'library', confirmClearAssignments: true });
    expect(confirmedRes.status).toBe(200);
    expect(deleteManySpy).toHaveBeenCalledTimes(1);
    expect(confirmedRes.body.preference.environmentId).toBe('library');
    expect(confirmedRes.body.clearedAssignmentsCount).toBe(2);
  });
});
