import { Router } from 'express';
import { createAuthController } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireDatabase } from '../middleware/database.middleware.js';
import { verifyOrigin } from '../middleware/origin.middleware.js';
import { createRateLimiter } from '../middleware/rateLimit.middleware.js';
import type { GoogleIdTokenVerifier } from '../services/googleAuth.service.js';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export function createAuthRoutes(
  googleVerifier?: GoogleIdTokenVerifier,
): Router {
  const authRoutes = Router();
  const controller = createAuthController(googleVerifier);

  const authRateLimit = createRateLimiter({
    windowMs: FIFTEEN_MINUTES_MS,
    maxRequests: 25,
    keyPrefix: 'auth',
  });

  const attemptRateLimit = createRateLimiter({
    windowMs: FIFTEEN_MINUTES_MS,
    maxRequests: 40,
    keyPrefix: 'google-attempt',
  });

  authRoutes.post(
    '/register',
    verifyOrigin,
    authRateLimit,
    requireDatabase,
    controller.register,
  );
  authRoutes.post(
    '/login',
    verifyOrigin,
    authRateLimit,
    requireDatabase,
    controller.login,
  );
  authRoutes.post(
    '/google/attempt',
    verifyOrigin,
    attemptRateLimit,
    requireDatabase,
    controller.googleAttempt,
  );
  authRoutes.post(
    '/google',
    verifyOrigin,
    authRateLimit,
    requireDatabase,
    controller.googleAuth,
  );
  authRoutes.post(
    '/google/link/attempt',
    verifyOrigin,
    attemptRateLimit,
    requireAuth,
    requireDatabase,
    controller.googleLinkAttempt,
  );
  authRoutes.post(
    '/google/link',
    verifyOrigin,
    authRateLimit,
    requireAuth,
    requireDatabase,
    controller.googleLink,
  );
  authRoutes.post('/logout', verifyOrigin, controller.logout);
  authRoutes.get('/me', requireAuth, requireDatabase, controller.me);

  return authRoutes;
}

export default createAuthRoutes();
