import { Router } from 'express';
import type { GoogleIdTokenVerifier } from '../services/googleAuth.service.js';
import type { LearningSessionService } from '../services/learning/learningSession.service.js';
import type { ContentStructuringService } from '../services/structuring/contentStructuring.service.js';
import { createAuthRoutes } from './auth.routes.js';
import healthRoutes from './health.routes.js';
import { createLearningRoutes } from './learning.routes.js';
import { createLearningSessionRoutes } from './learningSession.routes.js';
import { createMaterialRoutes } from './material.routes.js';
import onboardingRoutes from './onboarding.routes.js';
import subjectRoutes from './subject.routes.js';

export interface ApiRouterDependencies {
  structuringService?: ContentStructuringService;
  learningSessionService?: LearningSessionService;
  googleIdTokenVerifier?: GoogleIdTokenVerifier;
}

export function createApiRouter(
  deps: ApiRouterDependencies = {},
): Router {
  const apiRouter = Router();

  apiRouter.use('/health', healthRoutes);
  apiRouter.use('/auth', createAuthRoutes(deps.googleIdTokenVerifier));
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
