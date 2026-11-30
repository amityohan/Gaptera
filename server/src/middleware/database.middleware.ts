import type { NextFunction, Request, Response } from 'express';
import { getDatabaseStatus } from '../config/database.js';
import { AppError } from '../utils/appError.js';

export function requireDatabase(
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (getDatabaseStatus() !== 1) {
    next(new AppError(503, 'Database service unavailable'));
    return;
  }

  next();
}
