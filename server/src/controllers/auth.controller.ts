import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import {
  getCurrentUser,
  loginUser,
  registerUser,
} from '../services/auth.service.js';
import {
  authenticateWithGoogle,
  createGoogleAuthAttempt,
  getClearOAuthAttemptCookieOptions,
  getOAuthAttemptCookieOptions,
  linkGoogleAccount,
  type GoogleIdTokenVerifier,
} from '../services/googleAuth.service.js';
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

export function logout(req: Request, res: Response): void {
  res.clearCookie(env.authCookieName, getClearAuthCookieOptions());
  const cookies = req.cookies as Record<string, unknown> | undefined;
  if (cookies && cookies[env.oauthAttemptCookieName]) {
    res.clearCookie(
      env.oauthAttemptCookieName,
      getClearOAuthAttemptCookieOptions(),
    );
  }
  res.status(200).json({ message: 'Logged out' });
}

export async function me(req: Request, res: Response): Promise<void> {
  if (!req.userId) {
    throw new AppError(401, 'Authentication required');
  }

  const user = await getCurrentUser(req.userId);
  res.status(200).json({ user });
}

export function createAuthController(googleVerifier?: GoogleIdTokenVerifier) {
  return {
    register,
    login,
    logout,
    me,

    async googleAttempt(_req: Request, res: Response): Promise<void> {
      const attempt = await createGoogleAuthAttempt({ purpose: 'login' });
      res.cookie(
        env.oauthAttemptCookieName,
        attempt.signedCookieValue,
        getOAuthAttemptCookieOptions(),
      );
      res.status(200).json({
        nonce: attempt.nonce,
        expiresInSeconds: attempt.expiresInSeconds,
      });
    },

    async googleAuth(req: Request, res: Response): Promise<void> {
      const body = getRequestBody(req);
      const signedAttemptCookie = (
        req.cookies as Record<string, unknown> | undefined
      )?.[env.oauthAttemptCookieName];

      try {
        const user = await authenticateWithGoogle({
          credential: body.credential,
          signedAttemptCookie,
          verifier: googleVerifier,
        });
        const token = signAuthToken(user.id);
        res.clearCookie(
          env.oauthAttemptCookieName,
          getClearOAuthAttemptCookieOptions(),
        );
        res.cookie(env.authCookieName, token, getAuthCookieOptions());
        res.status(200).json({ user });
      } catch (error) {
        res.clearCookie(
          env.oauthAttemptCookieName,
          getClearOAuthAttemptCookieOptions(),
        );
        throw error;
      }
    },

    async googleLinkAttempt(req: Request, res: Response): Promise<void> {
      if (!req.userId) {
        throw new AppError(401, 'Authentication required');
      }
      const attempt = await createGoogleAuthAttempt({
        purpose: 'link',
        userId: req.userId,
      });
      res.cookie(
        env.oauthAttemptCookieName,
        attempt.signedCookieValue,
        getOAuthAttemptCookieOptions(),
      );
      res.status(200).json({
        nonce: attempt.nonce,
        expiresInSeconds: attempt.expiresInSeconds,
      });
    },

    async googleLink(req: Request, res: Response): Promise<void> {
      if (!req.userId) {
        throw new AppError(401, 'Authentication required');
      }
      const body = getRequestBody(req);
      const signedAttemptCookie = (
        req.cookies as Record<string, unknown> | undefined
      )?.[env.oauthAttemptCookieName];

      try {
        const user = await linkGoogleAccount({
          userId: req.userId,
          currentPassword: body.currentPassword,
          credential: body.credential,
          signedAttemptCookie,
          verifier: googleVerifier,
        });
        res.clearCookie(
          env.oauthAttemptCookieName,
          getClearOAuthAttemptCookieOptions(),
        );
        res.status(200).json({ user });
      } catch (error) {
        res.clearCookie(
          env.oauthAttemptCookieName,
          getClearOAuthAttemptCookieOptions(),
        );
        throw error;
      }
    },
  };
}
