import { Router } from 'express';
import {
  getOnboardingHandler,
  updateOnboardingHandler,
} from '../controllers/onboarding.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { verifyOrigin } from '../middleware/origin.middleware.js';

const onboardingRoutes = Router();

onboardingRoutes.get('/', requireAuth, getOnboardingHandler);
onboardingRoutes.patch('/', verifyOrigin, requireAuth, updateOnboardingHandler);

export default onboardingRoutes;
