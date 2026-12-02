import type { Request, Response } from 'express';
import {
  StructuringConfirmationRequiredError,
  StructuringFailureOutcomeError,
  contentStructuringService,
} from '../services/structuring/contentStructuring.service.js';
import { ContentStructuringError } from '../services/structuring/structuring.types.js';
import { AppError } from '../utils/appError.js';

function requireUserId(req: Request): string {
  if (!req.userId) {
    throw new AppError(401, 'Authentication required');
  }
  return req.userId;
}

function asObjectBody(rawBody: unknown): Record<string, unknown> {
  if (rawBody === undefined || rawBody === null) {
    return {};
  }
  if (typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new AppError(400, 'Request body must be a JSON object');
  }
  return rawBody as Record<string, unknown>;
}

function parseOptionalBooleanFlag(
  value: unknown,
  fieldName: string,
): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'boolean') {
    throw new AppError(400, `"${fieldName}" must be a boolean`);
  }
  return value;
}

export async function structureMaterialHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const body = asObjectBody(req.body);
  const regenerate = parseOptionalBooleanFlag(body.regenerate, 'regenerate');
  const confirmOverwriteUserEdits = parseOptionalBooleanFlag(
    body.confirmOverwriteUserEdits,
    'confirmOverwriteUserEdits',
  );

  try {
    const result = await contentStructuringService.structureMaterial(
      userId,
      materialId,
      {
        regenerate,
        confirmOverwriteUserEdits,
      },
    );
    res.status(200).json(result);
  } catch (error) {
    if (error instanceof StructuringConfirmationRequiredError) {
      res.status(error.statusCode).json({
        error: error.message,
        code: error.code,
        requiresConfirmation: error.requiresConfirmation,
        editedCount: error.editedCount,
        material: error.material,
      });
      return;
    }

    if (error instanceof StructuringFailureOutcomeError) {
      res.status(error.statusCode).json({
        error: error.message,
        code: error.code,
        material: error.material,
      });
      return;
    }

    if (error instanceof ContentStructuringError) {
      res.status(error.statusCode).json({
        error: error.message,
        code: error.code,
      });
      return;
    }

    throw error;
  }
}

export async function getStructuringStatusHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const status = await contentStructuringService.getMaterialStructuringStatus(
    userId,
    materialId,
  );
  res.status(200).json(status);
}

export async function getMaterialStructureHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');

  let includeRelationships = true;
  if (req.query.includeRelationships !== undefined) {
    const raw = String(req.query.includeRelationships).trim().toLowerCase();
    if (raw === 'false') {
      includeRelationships = false;
    } else if (raw === 'true') {
      includeRelationships = true;
    } else {
      throw new AppError(
        400,
        'Query parameter "includeRelationships" must be true or false',
      );
    }
  }

  const result = await contentStructuringService.getMaterialStructure(
    userId,
    materialId,
    includeRelationships,
  );
  res.status(200).json(result);
}

export async function getMaterialTopicHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const topicId = String(req.params.topicId ?? '');

  const result = await contentStructuringService.getMaterialTopic(
    userId,
    materialId,
    topicId,
  );
  res.status(200).json(result);
}

export async function getMaterialConceptHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const conceptId = String(req.params.conceptId ?? '');

  const result = await contentStructuringService.getMaterialConcept(
    userId,
    materialId,
    conceptId,
  );
  res.status(200).json(result);
}

export async function updateMaterialTopicHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const topicId = String(req.params.topicId ?? '');
  const body = asObjectBody(req.body);

  const topic = await contentStructuringService.updateMaterialTopic(
    userId,
    materialId,
    topicId,
    body,
  );
  res.status(200).json({ topic });
}

export async function updateMaterialConceptHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const conceptId = String(req.params.conceptId ?? '');
  const body = asObjectBody(req.body);

  const concept = await contentStructuringService.updateMaterialConcept(
    userId,
    materialId,
    conceptId,
    body,
  );
  res.status(200).json({ concept });
}
