import { Router } from 'express';
import type { ContentStructuringService } from '../services/structuring/contentStructuring.service.js';
import authRoutes from './auth.routes.js';
import healthRoutes from './health.routes.js';
import { createMaterialRoutes } from './material.routes.js';

export interface ApiRouterDependencies {
  structuringService?: ContentStructuringService;
}

export function createApiRouter(
  deps: ApiRouterDependencies = {},
): Router {
  const apiRouter = Router();

  apiRouter.use('/health', healthRoutes);
  apiRouter.use('/auth', authRoutes);
  apiRouter.use('/materials', createMaterialRoutes(deps.structuringService));

  return apiRouter;
}

export default createApiRouter();
