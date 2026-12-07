import type { Request, Response } from 'express';
import { LearningEvaluationError } from '../services/learning/learningEvaluation.types.js';
import {
  LearningSessionService,
  learningSessionService,
} from '../services/learning/learningSession.service.js';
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

export function createLearningSessionController(
  service: LearningSessionService = learningSessionService,
) {
  return {
    async createLearningSessionHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? req.params.materialId ?? '');
      const body = asObjectBody(req.body);

      const topicId =
        body.topicId === undefined
          ? undefined
          : typeof body.topicId === 'string'
            ? body.topicId
            : (() => {
                throw new AppError(400, '"topicId" must be a string');
              })();
      const conceptId =
        body.conceptId === undefined
          ? undefined
          : typeof body.conceptId === 'string'
            ? body.conceptId
            : (() => {
                throw new AppError(400, '"conceptId" must be a string');
              })();
      const sessionPurpose =
        body.sessionPurpose === undefined
          ? 'learning'
          : body.sessionPurpose === 'learning' ||
              body.sessionPurpose === 'revision'
            ? body.sessionPurpose
            : (() => {
                throw new AppError(
                  400,
                  '"sessionPurpose" must be "learning" or "revision"',
                );
              })();

      const session = await service.createLearningSession(userId, materialId, {
        topicId,
        conceptId,
        sessionPurpose,
      });
      res.status(201).json({ session });
    },

    async listMaterialLearningSessionsHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? req.params.materialId ?? '');

      const sessions = await service.listMaterialLearningSessions(
        userId,
        materialId,
      );
      res.status(200).json({ sessions });
    },

    async getMaterialLearningProgressHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const materialId = String(req.params.id ?? req.params.materialId ?? '');

      const progress = await service.getMaterialLearningProgress(
        userId,
        materialId,
      );
      res.status(200).json(progress);
    },

    async getLearningSessionHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const sessionId = String(req.params.sessionId ?? '');

      const session = await service.getLearningSession(userId, sessionId);
      res.status(200).json({ session });
    },

    async submitLearningExplanationHandler(
      req: Request,
      res: Response,
    ): Promise<void> {
      const userId = requireUserId(req);
      const sessionId = String(req.params.sessionId ?? '');
      const body = asObjectBody(req.body);

      try {
        const result = await service.submitLearningExplanation(
          userId,
          sessionId,
          {
            explanation: body.explanation as string,
          },
        );
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof LearningEvaluationError) {
          res.status(error.statusCode).json({
            error: error.message,
            code: error.code,
          });
          return;
        }
        throw error;
      }
    },
  };
}
