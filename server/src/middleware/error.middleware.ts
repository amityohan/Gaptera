import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/appError.js';
import { logger } from '../utils/logger.js';

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

export function errorMiddleware(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      error: error.message,
      ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
      ...(error.code ? { code: error.code } : {}),
    });
    return;
  }

  if (isDuplicateKeyError(error)) {
    const keyPattern = (error as { keyPattern?: Record<string, unknown> })
      .keyPattern;
    if (keyPattern && 'googleId' in keyPattern) {
      res.status(409).json({
        error: 'This Google account is already linked to another Gaptera account',
        code: 'GOOGLE_ACCOUNT_CONFLICT',
      });
      return;
    }
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  if (error instanceof Error && error.name === 'ValidationError') {
    res.status(400).json({ error: 'Validation failed' });
    return;
  }

  logger.error('Unhandled request error', error);
  res.status(500).json({ error: 'Internal server error' });
}
