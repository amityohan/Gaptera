import type { Request, Response } from 'express';
import {
  ContentStructuringService,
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

export function createStructuringController(
  service: ContentStructuringService = contentStructuringService,
) {
  return {
    async structureMaterialHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? '');
      const body = asObjectBody(req.body);
      const regenerate = parseOptionalBooleanFlag(
        body.regenerate,
        'regenerate',
      );
      const confirmOverwriteUserEdits = parseOptionalBooleanFlag(
        body.confirmOverwriteUserEdits,
        'confirmOverwriteUserEdits',
      );
      const profile = body.profile;

      try {
        const result = await service.enqueueStructuring(userId, materialId, {
          regenerate,
          confirmOverwriteUserEdits,
          profile,
        });
        res.status(result.skipped ? 200 : 202).json(result);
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
    },

    async getStructuringStatusHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? '');
      const status = await service.getMaterialStructuringStatus(
        userId,
        materialId,
      );
      res.status(200).json(status);
    },

    async getMaterialStructureHandler(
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

      const result = await service.getMaterialStructure(
        userId,
        materialId,
        includeRelationships,
      );
      res.status(200).json(result);
    },

    async getMaterialTopicHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? '');
      const topicId = String(req.params.topicId ?? '');

      const result = await service.getMaterialTopic(
        userId,
        materialId,
        topicId,
      );
      res.status(200).json(result);
    },

    async getMaterialConceptHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? '');
      const conceptId = String(req.params.conceptId ?? '');

      const result = await service.getMaterialConcept(
        userId,
        materialId,
        conceptId,
      );
      res.status(200).json(result);
    },

    async updateMaterialTopicHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? '');
      const topicId = String(req.params.topicId ?? '');
      const body = asObjectBody(req.body);

      const topic = await service.updateMaterialTopic(
        userId,
        materialId,
        topicId,
        body,
      );
      res.status(200).json({ topic });
    },

    async updateMaterialConceptHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? '');
      const conceptId = String(req.params.conceptId ?? '');
      const body = asObjectBody(req.body);

      const concept = await service.updateMaterialConcept(
        userId,
        materialId,
        conceptId,
        body,
      );
      res.status(200).json({ concept });
    },
  };
}

const defaultController = createStructuringController();

export const structureMaterialHandler =
  defaultController.structureMaterialHandler;
export const getStructuringStatusHandler =
  defaultController.getStructuringStatusHandler;
export const getMaterialStructureHandler =
  defaultController.getMaterialStructureHandler;
export const getMaterialTopicHandler =
  defaultController.getMaterialTopicHandler;
export const getMaterialConceptHandler =
  defaultController.getMaterialConceptHandler;
export const updateMaterialTopicHandler =
  defaultController.updateMaterialTopicHandler;
export const updateMaterialConceptHandler =
  defaultController.updateMaterialConceptHandler;
