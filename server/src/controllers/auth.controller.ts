import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import {
  getCurrentUser,
  loginUser,
  registerUser,
} from '../services/auth.service.js';
import { AppError } from '../utils/appError.js';
import {
  getAuthCookieOptions,
  getClearAuthCookieOptions,
  signAuthToken,
} from '../utils/jwt.js';

function getRequestBody(req: Request): Record<string, unknown> {
  if (typeof req.body === 'object' && req.body !== null) {
    return req.body as Record<string, unknown>;
  }
  return {};
}

export async function register(req: Request, res: Response): Promise<void> {
  const user = await registerUser(getRequestBody(req));
  const token = signAuthToken(user.id);

  res.cookie(env.authCookieName, token, getAuthCookieOptions());
  res.status(201).json({ user });
}

export async function login(req: Request, res: Response): Promise<void> {
  const user = await loginUser(getRequestBody(req));
  const token = signAuthToken(user.id);

  res.cookie(env.authCookieName, token, getAuthCookieOptions());
  res.status(200).json({ user });
}

export function logout(_req: Request, res: Response): void {
  res.clearCookie(env.authCookieName, getClearAuthCookieOptions());
  res.status(200).json({ message: 'Logged out' });
}

export async function me(req: Request, res: Response): Promise<void> {
  if (!req.userId) {
    throw new AppError(401, 'Authentication required');
  }

  const user = await getCurrentUser(req.userId);
  res.status(200).json({ user });
}
