import type { NextFunction, Request, Response } from 'express';
import { logger } from '../utils/logger.js';

export function errorMiddleware(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  logger.error('Unhandled request error', error);
  res.status(500).json({ error: 'Internal server error' });
}
