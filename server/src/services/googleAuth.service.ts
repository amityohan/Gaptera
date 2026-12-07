import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import type { CookieOptions } from 'express';
import { Types } from 'mongoose';
import { env } from '../config/env.js';
import {
  AuthAttempt,
  type AuthAttemptPurpose,
} from '../models/authAttempt.model.js';
import {
  CURRENT_TUTORIAL_VERSION,
  User,
  toPublicUser,
  type PublicUser,
} from '../models/user.model.js';
import { AppError } from '../utils/appError.js';

const ATTEMPT_TTL_MS = 5 * 60 * 1000; // 5 minutes
const VALID_GOOGLE_ISSUERS = new Set([
  'https://accounts.google.com',
  'accounts.google.com',
]);

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
  nonce?: string;
  aud?: string | string[];
  iss?: string;
  exp?: number;
}

export interface GoogleIdTokenVerifier {
  verifyIdToken(
    idToken: string,
    expectedAudience: string,
  ): Promise<VerifiedGoogleIdentity | null>;
}

const oauthClient = new OAuth2Client();

export const defaultGoogleIdTokenVerifier: GoogleIdTokenVerifier = {
  async verifyIdToken(
    idToken: string,
    expectedAudience: string,
  ): Promise<VerifiedGoogleIdentity | null> {
    const ticket = await oauthClient.verifyIdToken({
      idToken,
      audience: expectedAudience,
    });
    const payload = ticket.getPayload();
    if (!payload) {
      return null;
    }
    return {
      sub: payload.sub ?? '',
      email: payload.email ?? '',
      emailVerified: Boolean(payload.email_verified),
      name: payload.name,
      picture: payload.picture,
      nonce: payload.nonce,
      aud: payload.aud,
      iss: payload.iss,
      exp: payload.exp,
    };
  },
};

export function getConfiguredGoogleClientId(): string {
  const fromProcess = process.env.GOOGLE_CLIENT_ID?.trim();
  if (fromProcess !== undefined) {
    return fromProcess;
  }
  return env.googleClientId;
}

export function getOAuthAttemptCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    path: '/api/auth',
    maxAge: ATTEMPT_TTL_MS,
  };
}

export function getClearOAuthAttemptCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    path: '/api/auth',
  };
}

function signAttemptId(attemptId: string): string {
  const sig = crypto
    .createHmac('sha256', env.jwtSecret)
    .update(attemptId)
    .digest('base64url');
  return `${attemptId}.${sig}`;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function extractVerifiedAttemptId(rawCookie: unknown): string {
  if (typeof rawCookie !== 'string' || !rawCookie.includes('.')) {
    throw new AppError(
      401,
      'Missing or invalid Google authentication session. Please try again.',
      undefined,
      'GOOGLE_ATTEMPT_INVALID',
    );
  }

  const [attemptId, providedSig, extra] = rawCookie.split('.');
  if (!attemptId || !providedSig || extra !== undefined) {
    throw new AppError(
      401,
      'Invalid Google authentication session. Please try again.',
      undefined,
      'GOOGLE_ATTEMPT_INVALID',
    );
  }

  const expectedSig = crypto
    .createHmac('sha256', env.jwtSecret)
    .update(attemptId)
    .digest('base64url');

  if (!timingSafeStringEqual(providedSig, expectedSig)) {
    throw new AppError(
      401,
      'Invalid Google authentication session. Please try again.',
      undefined,
      'GOOGLE_ATTEMPT_INVALID',
    );
  }

  return attemptId;
}

function sanitizeGoogleName(rawName: string | undefined, email: string): string {
  const trimmed = (rawName ?? '').trim();
  if (trimmed.length >= 2) {
    return trimmed.slice(0, 80);
  }
  const localPart = email.split('@')[0]?.replace(/[._+-]+/g, ' ').trim() ?? '';
  if (localPart.length >= 2) {
    return localPart.slice(0, 80);
  }
  return 'Gaptera Learner';
}

function sanitizeAvatarUrl(rawPicture: string | undefined): string | null {
  if (!rawPicture) return null;
  const trimmed = rawPicture.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function isDuplicateKeyOnField(error: unknown, field: string): boolean {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('code' in error) ||
    (error as { code?: number }).code !== 11000
  ) {
    return false;
  }
  const keyPattern = (error as { keyPattern?: Record<string, unknown> })
    .keyPattern;
  if (keyPattern && field in keyPattern) {
    return true;
  }
  const keyValue = (error as { keyValue?: Record<string, unknown> }).keyValue;
  return Boolean(keyValue && field in keyValue);
}

export async function createGoogleAuthAttempt(params: {
  purpose: AuthAttemptPurpose;
  userId?: string;
}): Promise<{
  nonce: string;
  signedCookieValue: string;
  expiresInSeconds: number;
}> {
  const clientId = getConfiguredGoogleClientId();
  if (!clientId) {
    throw new AppError(
      503,
      'Google Sign-In is not configured on this server',
      undefined,
      'GOOGLE_NOT_CONFIGURED',
    );
  }

  const attemptId = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + ATTEMPT_TTL_MS);

  await AuthAttempt.create({
    attemptId,
    nonce,
    purpose: params.purpose,
    userId: params.userId ? new Types.ObjectId(params.userId) : null,
    consumedAt: null,
    expiresAt,
  });

  return {
    nonce,
    signedCookieValue: signAttemptId(attemptId),
    expiresInSeconds: Math.floor(ATTEMPT_TTL_MS / 1000),
  };
}

async function verifyGoogleTokenStrict(
  credential: unknown,
  verifier: GoogleIdTokenVerifier,
): Promise<VerifiedGoogleIdentity & { normalizedEmail: string }> {
  const clientId = getConfiguredGoogleClientId();
  if (!clientId) {
    throw new AppError(
      503,
      'Google Sign-In is not configured on this server',
      undefined,
      'GOOGLE_NOT_CONFIGURED',
    );
  }

  if (typeof credential !== 'string' || credential.trim().length < 20) {
    throw new AppError(
      400,
      'A valid Google ID token is required',
      undefined,
      'GOOGLE_TOKEN_INVALID',
    );
  }

  let payload: VerifiedGoogleIdentity | null;
  try {
    payload = await verifier.verifyIdToken(credential.trim(), clientId);
  } catch {
    throw new AppError(
      401,
      'Unable to verify Google credentials. Please try again.',
      undefined,
      'GOOGLE_TOKEN_INVALID',
    );
  }

  if (!payload) {
    throw new AppError(
      401,
      'Invalid Google token payload',
      undefined,
      'GOOGLE_TOKEN_INVALID',
    );
  }

  // Validate audience
  const audMatches = Array.isArray(payload.aud)
    ? payload.aud.includes(clientId)
    : payload.aud === clientId;
  if (!audMatches) {
    throw new AppError(
      401,
      'Google token audience mismatch',
      undefined,
      'GOOGLE_TOKEN_INVALID',
    );
  }

  // Validate issuer
  if (!payload.iss || !VALID_GOOGLE_ISSUERS.has(payload.iss)) {
    throw new AppError(
      401,
      'Google token issuer is not trusted',
      undefined,
      'GOOGLE_TOKEN_INVALID',
    );
  }

  // Validate expiration
  if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) {
    throw new AppError(
      401,
      'Google sign-in session has expired. Please try again.',
      undefined,
      'GOOGLE_TOKEN_EXPIRED',
    );
  }

  // Validate subject identifier
  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  if (!sub) {
    throw new AppError(
      401,
      'Google account identifier is missing',
      undefined,
      'GOOGLE_TOKEN_INVALID',
    );
  }

  // Validate verified email
  const normalizedEmail =
    typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!normalizedEmail || !payload.emailVerified) {
    throw new AppError(
      401,
      'A verified Google email address is required to sign in',
      undefined,
      'GOOGLE_EMAIL_UNVERIFIED',
    );
  }

  // Validate nonce presence
  if (typeof payload.nonce !== 'string' || payload.nonce.trim().length === 0) {
    throw new AppError(
      401,
      'Google authentication nonce is missing. Please try again.',
      undefined,
      'GOOGLE_NONCE_INVALID',
    );
  }

  return {
    ...payload,
    sub,
    normalizedEmail,
  };
}

async function consumeAndVerifyAttempt(params: {
  attemptId: string;
  purpose: AuthAttemptPurpose;
  expectedUserId?: string;
  tokenNonce: string;
}): Promise<void> {
  const now = new Date();
  const filter: Record<string, unknown> = {
    attemptId: params.attemptId,
    purpose: params.purpose,
    consumedAt: null,
    expiresAt: { $gt: now },
  };
  if (params.expectedUserId) {
    filter.userId = new Types.ObjectId(params.expectedUserId);
  }

  // Atomic one-time consumption defeats replay attacks
  const consumed = await AuthAttempt.findOneAndUpdate(
    filter,
    { $set: { consumedAt: now } },
    { new: true },
  );

  if (!consumed) {
    throw new AppError(
      401,
      'Google authentication attempt has expired or was already used. Please try again.',
      undefined,
      'GOOGLE_ATTEMPT_INVALID',
    );
  }

  if (!timingSafeStringEqual(params.tokenNonce, consumed.nonce)) {
    throw new AppError(
      401,
      'Google authentication verification failed. Please try again.',
      undefined,
      'GOOGLE_NONCE_INVALID',
    );
  }
}

export async function authenticateWithGoogle(params: {
  credential: unknown;
  signedAttemptCookie: unknown;
  verifier?: GoogleIdTokenVerifier;
}): Promise<PublicUser> {
  const verifier = params.verifier ?? defaultGoogleIdTokenVerifier;

  // Bind request to initiating browser session first (login CSRF protection)
  const attemptId = extractVerifiedAttemptId(params.signedAttemptCookie);

  // Cryptographically verify Google ID token & claims
  const identity = await verifyGoogleTokenStrict(params.credential, verifier);

  // Atomically consume attempt and verify nonce match (replay protection)
  await consumeAndVerifyAttempt({
    attemptId,
    purpose: 'login',
    tokenNonce: identity.nonce!,
  });

  // 1. Returning Google user
  const existingByGoogleId = await User.findOne({
    googleId: identity.sub,
  }).select('+passwordHash');

  if (existingByGoogleId) {
    let changed = false;
    if (!existingByGoogleId.emailVerified) {
      existingByGoogleId.emailVerified = true;
      changed = true;
    }
    const nextAvatar = sanitizeAvatarUrl(identity.picture);
    if (nextAvatar && existingByGoogleId.avatarUrl !== nextAvatar) {
      existingByGoogleId.avatarUrl = nextAvatar;
      changed = true;
    }
    if (changed) {
      await existingByGoogleId.save();
    }
    return toPublicUser(existingByGoogleId);
  }

  // 2. Existing email/password user without linked Google identity -> refuse silent linking
  const existingByEmail = await User.findOne({
    email: identity.normalizedEmail,
  });
  if (existingByEmail) {
    throw new AppError(
      409,
      'An account with this email already exists. Sign in with your email and password, then link Google from Settings → Connected Accounts.',
      undefined,
      'GOOGLE_ACCOUNT_LINK_REQUIRED',
    );
  }

  // 3. New Google user (no dummy password, consistent onboarding initialization)
  try {
    const created = await User.create({
      name: sanitizeGoogleName(identity.name, identity.normalizedEmail),
      email: identity.normalizedEmail,
      googleId: identity.sub,
      avatarUrl: sanitizeAvatarUrl(identity.picture),
      emailVerified: true,
      onboarding: {
        tutorialStatus: 'not_started',
        currentStep: 0,
        tutorialCompletedAt: null,
        completedMilestones: [],
        checklistDismissed: false,
        tutorialVersion: CURRENT_TUTORIAL_VERSION,
      },
    });
    return toPublicUser(created);
  } catch (error) {
    // Handle concurrent creation races safely via unique indexes
    if (isDuplicateKeyOnField(error, 'googleId')) {
      const concurrent = await User.findOne({
        googleId: identity.sub,
      }).select('+passwordHash');
      if (concurrent) {
        return toPublicUser(concurrent);
      }
    }
    if (isDuplicateKeyOnField(error, 'email')) {
      throw new AppError(
        409,
        'An account with this email already exists. Sign in with your email and password, then link Google from Settings → Connected Accounts.',
        undefined,
        'GOOGLE_ACCOUNT_LINK_REQUIRED',
      );
    }
    throw error;
  }
}

export async function linkGoogleAccount(params: {
  userId: string;
  currentPassword: unknown;
  credential: unknown;
  signedAttemptCookie: unknown;
  verifier?: GoogleIdTokenVerifier;
}): Promise<PublicUser> {
  const verifier = params.verifier ?? defaultGoogleIdTokenVerifier;

  if (typeof params.currentPassword !== 'string' || !params.currentPassword) {
    throw new AppError(
      400,
      'Current password is required to verify account ownership before linking Google',
      { currentPassword: 'Enter your current password to continue' },
      'PASSWORD_REAUTH_REQUIRED',
    );
  }

  const user = await User.findById(params.userId).select('+passwordHash');
  if (!user) {
    throw new AppError(401, 'User account is no longer available');
  }

  if (user.googleId) {
    throw new AppError(
      409,
      'A Google account is already connected to this Gaptera account',
      undefined,
      'GOOGLE_ALREADY_LINKED',
    );
  }

  if (!user.passwordHash) {
    throw new AppError(
      400,
      'Password reauthentication is not available for this account',
      undefined,
      'PASSWORD_REAUTH_UNAVAILABLE',
    );
  }

  const passwordValid = await bcrypt.compare(
    params.currentPassword,
    user.passwordHash,
  );
  if (!passwordValid) {
    throw new AppError(
      401,
      'Current password is incorrect',
      { currentPassword: 'Current password is incorrect' },
      'INVALID_PASSWORD',
    );
  }

  const attemptId = extractVerifiedAttemptId(params.signedAttemptCookie);
  const identity = await verifyGoogleTokenStrict(params.credential, verifier);

  await consumeAndVerifyAttempt({
    attemptId,
    purpose: 'link',
    expectedUserId: params.userId,
    tokenNonce: identity.nonce!,
  });

  // Require matching normalized email for initial account linking
  if (identity.normalizedEmail !== user.email.toLowerCase()) {
    throw new AppError(
      400,
      `Your Google account email (${identity.normalizedEmail}) must match your Gaptera account email (${user.email}) to link.`,
      undefined,
      'GOOGLE_EMAIL_MISMATCH',
    );
  }

  const existingOwner = await User.exists({
    googleId: identity.sub,
    _id: { $ne: user._id },
  });
  if (existingOwner) {
    throw new AppError(
      409,
      'This Google account is already linked to another Gaptera account',
      undefined,
      'GOOGLE_ACCOUNT_CONFLICT',
    );
  }

  user.googleId = identity.sub;
  user.emailVerified = true;
  const avatar = sanitizeAvatarUrl(identity.picture);
  if (avatar && !user.avatarUrl) {
    user.avatarUrl = avatar;
  }

  try {
    await user.save();
  } catch (error) {
    if (isDuplicateKeyOnField(error, 'googleId')) {
      throw new AppError(
        409,
        'This Google account is already linked to another Gaptera account',
        undefined,
        'GOOGLE_ACCOUNT_CONFLICT',
      );
    }
    throw error;
  }

  return toPublicUser(user);
}
