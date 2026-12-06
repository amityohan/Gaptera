import { Router } from 'express';
import { createLearningSessionController } from '../controllers/learningSession.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireDatabase } from '../middleware/database.middleware.js';
import { verifyOrigin } from '../middleware/origin.middleware.js';
import {
  learningSessionService,
  type LearningSessionService,
} from '../services/learning/learningSession.service.js';

export function createLearningSessionRoutes(
  service: LearningSessionService = learningSessionService,
): Router {
  const router = Router();
  const controller = createLearningSessionController(service);

  router.get(
    '/:sessionId',
    requireAuth,
    requireDatabase,
    controller.getLearningSessionHandler,
  );
  router.post(
    '/:sessionId/submit',
    verifyOrigin,
    requireAuth,
    requireDatabase,
    controller.submitLearningExplanationHandler,
  );

  return router;
}

export default createLearningSessionRoutes();
