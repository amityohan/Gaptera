import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../utils/appError.js';

function extractRequestOrigin(req: Request): string | null {
  const originHeader = req.get('origin');
  if (originHeader) {
    return originHeader;
  }

  const refererHeader = req.get('referer');
  if (!refererHeader) {
    return null;
  }

  try {
    return new URL(refererHeader).origin;
  } catch {
    return null;
  }
}

export function verifyOrigin(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const requestOrigin = extractRequestOrigin(req);

  if (requestOrigin && requestOrigin !== env.clientOrigin) {
    next(new AppError(403, 'Invalid request origin'));
    return;
  }

  next();
}
