import type { Request, Response } from 'express';
import {
  PalaceAssignmentConflictError,
  PalaceRoomChangeConfirmationError,
  palaceAssignmentService,
  type PalaceAssignmentService,
} from '../services/palace/palaceAssignment.service.js';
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

export function createPalaceAssignmentController(
  service: PalaceAssignmentService = palaceAssignmentService,
) {
  return {
    async listPalaceAssignmentsHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? '');
      const result = await service.listMaterialAssignments(userId, materialId);
      res.status(200).json(result);
    },

    async upsertPalaceAssignmentHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? '');
      const body = asObjectBody(req.body);

      try {
        const result = await service.upsertAssignment(userId, materialId, {
          topicId: body.topicId,
          roomSectionId: body.roomSectionId,
          objectId: body.objectId,
          conceptId: body.conceptId,
          personalMemoryAssociation: body.personalMemoryAssociation,
          confirmReassign: body.confirmReassign,
        });
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof PalaceAssignmentConflictError) {
          res.status(error.statusCode).json({
            error: error.message,
            code: error.code,
            existingAssignment: error.existingAssignment,
          });
          return;
        }
        throw error;
      }
    },

    async deletePalaceAssignmentHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? '');
      const assignmentId = String(req.params.assignmentId ?? '');
      const result = await service.deleteAssignment(
        userId,
        materialId,
        assignmentId,
      );
      res.status(200).json(result);
    },

    async setPalaceRoomEnvironmentHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? '');
      const topicId = String(req.params.topicId ?? '');
      const body = asObjectBody(req.body);

      try {
        const result = await service.setTopicRoomEnvironment(
          userId,
          materialId,
          topicId,
          {
            environmentId: body.environmentId,
            confirmClearAssignments: body.confirmClearAssignments,
          },
        );
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof PalaceRoomChangeConfirmationError) {
          res.status(error.statusCode).json({
            error: error.message,
            code: error.code,
            assignmentCount: error.assignmentCount,
            currentEnvironmentId: error.currentEnvironmentId,
            targetEnvironmentId: error.targetEnvironmentId,
          });
          return;
        }
        throw error;
      }
    },
  };
}
