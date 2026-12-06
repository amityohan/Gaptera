import type { Request, Response } from 'express';
import {
  getGlobalLearningProgress,
  getGlobalRevisionQueue,
  getLearningDashboard,
} from '../services/learning/globalLearning.service.js';
import { AppError } from '../utils/appError.js';

function requireUserId(req: Request): string {
  if (!req.userId) {
    throw new AppError(401, 'Authentication required');
  }
  return req.userId;
}

function parseOptionalInt(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.trunc(n) : undefined;
}

export async function getRevisionsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const result = await getGlobalRevisionQueue(userId, {
    tzOffsetMinutes: parseOptionalInt(req.query.tzOffsetMinutes),
    materialId:
      typeof req.query.materialId === 'string'
        ? req.query.materialId
        : undefined,
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    category:
      typeof req.query.category === 'string' ? req.query.category : undefined,
    limit: parseOptionalInt(req.query.limit),
  });
  res.status(200).json(result);
}

export async function getDashboardHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const result = await getLearningDashboard(userId, {
    tzOffsetMinutes: parseOptionalInt(req.query.tzOffsetMinutes),
  });
  res.status(200).json(result);
}

export async function getGlobalProgressHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const result = await getGlobalLearningProgress(userId, {
    tzOffsetMinutes: parseOptionalInt(req.query.tzOffsetMinutes),
    historyLimit: parseOptionalInt(req.query.historyLimit),
  });
  res.status(200).json(result);
}
