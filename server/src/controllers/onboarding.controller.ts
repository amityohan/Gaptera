import type { Request, Response } from 'express';
import {
  getOnboardingState,
  updateOnboardingState,
} from '../services/onboarding.service.js';
import { AppError } from '../utils/appError.js';

function requireUserId(req: Request): string {
  if (!req.userId) {
    throw new AppError(401, 'Authentication required');
  }
  return req.userId;
}

export async function getOnboardingHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const onboarding = await getOnboardingState(userId);
  res.status(200).json({ onboarding });
}

export async function updateOnboardingHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    throw new AppError(400, 'Request body must be a JSON object');
  }
  const onboarding = await updateOnboardingState(
    userId,
    req.body as Record<string, unknown>,
  );
  res.status(200).json({ onboarding });
}
