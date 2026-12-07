import type { NextFunction, Request, Response } from 'express';
import {
  deleteUserMaterial,
  getUserMaterial,
  getUserMaterialDownload,
  getUserMaterialPages,
  listUserMaterials,
  processUserMaterial,
  uploadMaterial,
} from '../services/material.service.js';
import { AppError } from '../utils/appError.js';
import { buildContentDispositionHeader } from '../utils/fileValidation.js';

function requireUserId(req: Request): string {
  if (!req.userId) {
    throw new AppError(401, 'Authentication required');
  }
  return req.userId;
}

export async function uploadMaterialHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const rawSubjectId =
    req.body && typeof req.body === 'object' && typeof (req.body as Record<string, unknown>).subjectId === 'string'
      ? ((req.body as Record<string, unknown>).subjectId as string)
      : undefined;
  const material = await uploadMaterial(userId, req.file, undefined, rawSubjectId);
  res.status(201).json({ material });
}

export async function listMaterialsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materials = await listUserMaterials(userId);
  res.status(200).json({ materials });
}

export async function getMaterialHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const material = await getUserMaterial(userId, materialId);
  res.status(200).json({ material });
}

export async function downloadMaterialHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const download = await getUserMaterialDownload(userId, materialId);

  res.setHeader('Content-Type', download.mimeType);
  res.setHeader('Content-Length', String(download.sizeBytes));
  res.setHeader(
    'Content-Disposition',
    buildContentDispositionHeader(download.originalFileName),
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');

  download.stream.on('error', (error) => {
    if (!res.headersSent) {
      next(error);
    } else {
      res.destroy();
    }
  });
  download.stream.pipe(res);
}

const DEFAULT_PAGES_LIMIT = 10;
const MAX_PAGES_LIMIT = 50;

function parsePositiveQueryInt(
  raw: unknown,
  fallback: number,
  fieldName: string,
): number {
  if (raw === undefined || raw === '') {
    return fallback;
  }

  const value = Array.isArray(raw) ? raw[0] : raw;
  const numeric = Number(value);
  if (
    typeof value !== 'string' ||
    !/^\d+$/.test(value.trim()) ||
    !Number.isSafeInteger(numeric) ||
    numeric < 1
  ) {
    throw new AppError(400, `Query parameter "${fieldName}" must be a positive integer`);
  }

  return numeric;
}

export async function processMaterialHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const outcome = await processUserMaterial(userId, materialId);

  if (outcome.failure) {
    res.status(outcome.failure.statusCode).json({
      error: outcome.failure.message,
      code: outcome.failure.code,
      material: outcome.material,
    });
    return;
  }

  res.status(200).json({ material: outcome.material });
}

export async function getMaterialPagesHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const page = parsePositiveQueryInt(req.query.page, 1, 'page');
  const requestedLimit = parsePositiveQueryInt(
    req.query.limit,
    DEFAULT_PAGES_LIMIT,
    'limit',
  );
  const limit = Math.min(requestedLimit, MAX_PAGES_LIMIT);

  const result = await getUserMaterialPages(userId, materialId, { page, limit });
  res.status(200).json(result);
}

export async function deleteMaterialHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  await deleteUserMaterial(userId, materialId);
  res.status(200).json({ message: 'Material deleted' });
}
