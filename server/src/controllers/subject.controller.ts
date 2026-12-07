import type { Request, Response } from 'express';
import {
  addMaterialsToSubject,
  assignMaterialSubject,
  createSubject,
  deleteSubject,
  getSubjectDetail,
  listUserSubjects,
  removeMaterialFromSubject,
  setMaterialRepresentativePalaceTopic,
  updateSubject,
} from '../services/subject.service.js';
import { AppError } from '../utils/appError.js';

function requireUserId(req: Request): string {
  if (!req.userId) {
    throw new AppError(401, 'Authentication required');
  }
  return req.userId;
}

function asObjectBody(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AppError(400, 'Request body must be a JSON object');
  }
  return raw as Record<string, unknown>;
}

function parseTzOffset(raw: unknown): number {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(n) ? n : 0;
}

export async function listSubjectsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const data = await listUserSubjects(userId, parseTzOffset(req.query.tzOffsetMinutes));
  res.status(200).json(data);
}

export async function createSubjectHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const subject = await createSubject(userId, asObjectBody(req.body));
  res.status(201).json({ subject });
}

export async function getSubjectDetailHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const subjectId = String(req.params.id ?? '');
  const data = await getSubjectDetail(
    userId,
    subjectId,
    parseTzOffset(req.query.tzOffsetMinutes),
  );
  res.status(200).json(data);
}

export async function updateSubjectHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const subjectId = String(req.params.id ?? '');
  const subject = await updateSubject(userId, subjectId, asObjectBody(req.body));
  res.status(200).json({ subject });
}

export async function deleteSubjectHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const subjectId = String(req.params.id ?? '');
  const result = await deleteSubject(userId, subjectId);
  res.status(200).json(result);
}

export async function addMaterialsToSubjectHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const subjectId = String(req.params.id ?? '');
  const body = asObjectBody(req.body);
  const result = await addMaterialsToSubject(userId, subjectId, body.materialIds);
  res.status(200).json(result);
}

export async function removeMaterialFromSubjectHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const subjectId = String(req.params.id ?? '');
  const materialId = String(req.params.materialId ?? '');
  const material = await removeMaterialFromSubject(userId, subjectId, materialId);
  res.status(200).json({ material });
}

export async function assignMaterialSubjectHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const body = asObjectBody(req.body);
  const rawSubjectId =
    body.subjectId === null
      ? null
      : typeof body.subjectId === 'string'
        ? body.subjectId
        : (() => {
            throw new AppError(400, '"subjectId" must be a string or null');
          })();

  const material = await assignMaterialSubject(userId, materialId, rawSubjectId);
  res.status(200).json({ material });
}

export async function setMaterialRepresentativePalaceTopicHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const body = asObjectBody(req.body);
  const rawTopicId =
    body.topicId === null
      ? null
      : typeof body.topicId === 'string'
        ? body.topicId
        : (() => {
            throw new AppError(400, '"topicId" must be a string or null');
          })();

  const material = await setMaterialRepresentativePalaceTopic(
    userId,
    materialId,
    rawTopicId,
  );
  res.status(200).json({ material });
}
