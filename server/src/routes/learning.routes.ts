import { Router } from 'express';
import {
  getDashboardHandler,
  getGlobalProgressHandler,
  getRevisionsHandler,
} from '../controllers/globalLearning.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireDatabase } from '../middleware/database.middleware.js';

export function createLearningRoutes(): Router {
  const router = Router();

  router.get('/revisions', requireAuth, requireDatabase, getRevisionsHandler);
  router.get('/dashboard', requireAuth, requireDatabase, getDashboardHandler);
  router.get(
    '/progress',
    requireAuth,
    requireDatabase,
    getGlobalProgressHandler,
  );

  return router;
}

export default createLearningRoutes();
