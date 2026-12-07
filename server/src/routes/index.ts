import { Router } from 'express';
import type { LearningSessionService } from '../services/learning/learningSession.service.js';
import type { ContentStructuringService } from '../services/structuring/contentStructuring.service.js';
import authRoutes from './auth.routes.js';
import healthRoutes from './health.routes.js';
import { createLearningRoutes } from './learning.routes.js';
import { createLearningSessionRoutes } from './learningSession.routes.js';
import { createMaterialRoutes } from './material.routes.js';
import onboardingRoutes from './onboarding.routes.js';
import subjectRoutes from './subject.routes.js';

export interface ApiRouterDependencies {
  structuringService?: ContentStructuringService;
  learningSessionService?: LearningSessionService;
}

export function createApiRouter(
  deps: ApiRouterDependencies = {},
): Router {
  const apiRouter = Router();

  apiRouter.use('/health', healthRoutes);
  apiRouter.use('/auth', authRoutes);
  apiRouter.use(
    '/materials',
    createMaterialRoutes(deps.structuringService, deps.learningSessionService),
  );
  apiRouter.use(
    '/learning-sessions',
    createLearningSessionRoutes(deps.learningSessionService),
  );
  apiRouter.use('/learning', createLearningRoutes());
  apiRouter.use('/onboarding', onboardingRoutes);
  apiRouter.use('/subjects', subjectRoutes);

  return apiRouter;
}

export default createApiRouter();
