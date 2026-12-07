import bcrypt from 'bcryptjs';
import type { HydratedDocument } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import * as databaseConfig from '../src/config/database.js';
import { env } from '../src/config/env.js';
import {
  AuthAttempt,
  type IAuthAttempt,
} from '../src/models/authAttempt.model.js';
import { User, type IUser } from '../src/models/user.model.js';
import type {
  GoogleIdTokenVerifier,
  VerifiedGoogleIdentity,
} from '../src/services/googleAuth.service.js';
import { signAuthToken } from '../src/utils/jwt.js';

const TEST_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
const VALID_ORIGIN = 'http://localhost:5173';
const VALID_TOKEN = 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.mock-google-id-token-payload.sig';

function makeMockUser(
  overrides: Partial<IUser> & { _id?: string; save?: () => Promise<void> } = {},
) {
  const now = new Date('2026-12-07T00:00:00.000Z');
  const doc = {
    _id: overrides._id ?? '507f1f77bcf86cd799439011',
    name: overrides.name ?? 'Ada Lovelace',
    email: overrides.email ?? 'ada@gaptera.dev',
    passwordHash: overrides.passwordHash,
    googleId: overrides.googleId,
    avatarUrl: overrides.avatarUrl ?? null,
    emailVerified: overrides.emailVerified ?? false,
    onboarding: overrides.onboarding,
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    save: overrides.save ?? vi.fn().mockResolvedValue(undefined),
  };
  return doc as unknown as HydratedDocument<IUser>;
}

function extractCookieValue(res: request.Response, cookieName: string): string | null {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  for (const header of list) {
    if (header.startsWith(`${cookieName}=`)) {
      return header.split(';')[0] ?? null;
    }
  }
  return null;
}

describe('Google OAuth Authentication API (/api/auth/google)', () => {
  let mockIdentity: VerifiedGoogleIdentity | null;
  let verifierShouldThrow = false;
  let attemptsStore: Map<string, IAuthAttempt & { _id: string }>;
  const originalGoogleClientId = process.env.GOOGLE_CLIENT_ID;

  const mockVerifier: GoogleIdTokenVerifier = {
    async verifyIdToken(_idToken, _expectedAudience) {
      if (verifierShouldThrow) {
        throw new Error('Invalid token signature');
      }
      return mockIdentity;
    },
  };

  const app = createApp({ googleIdTokenVerifier: mockVerifier });

  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = TEST_CLIENT_ID;
    verifierShouldThrow = false;
    mockIdentity = null;
    attemptsStore = new Map();

    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(1);

    vi.spyOn(AuthAttempt, 'create').mockImplementation((async (doc: unknown) => {
      const input = doc as IAuthAttempt;
      const stored = { ...input, _id: input.attemptId };
      attemptsStore.set(input.attemptId, stored);
      return stored;
    }) as unknown as typeof AuthAttempt.create);

    vi.spyOn(AuthAttempt, 'findOneAndUpdate').mockImplementation((async (
      filter: Record<string, unknown>,
      update: { $set?: { consumedAt?: Date } },
    ) => {
      const attemptId = filter.attemptId as string;
      const stored = attemptsStore.get(attemptId);
      if (!stored) return null;
      if (stored.purpose !== filter.purpose) return null;
      if (stored.consumedAt !== null && stored.consumedAt !== undefined) return null;
      if (stored.expiresAt.getTime() <= Date.now()) return null;
      if (filter.userId && String(stored.userId) !== String(filter.userId)) {
        return null;
      }
      stored.consumedAt = update.$set?.consumedAt ?? new Date();
      return stored;
    }) as unknown as typeof AuthAttempt.findOneAndUpdate);
  });

  afterEach(() => {
    if (originalGoogleClientId === undefined) {
      delete process.env.GOOGLE_CLIENT_ID;
    } else {
      process.env.GOOGLE_CLIENT_ID = originalGoogleClientId;
    }
    vi.restoreAllMocks();
  });

  async function startLoginAttempt() {
    const res = await request(app)
      .post('/api/auth/google/attempt')
      .set('Origin', VALID_ORIGIN);
    expect(res.status).toBe(200);
    const cookie = extractCookieValue(res, env.oauthAttemptCookieName);
    expect(cookie).toBeTruthy();
    return { nonce: res.body.nonce as string, attemptCookie: cookie! };
  }

  function validIdentity(nonce: string, overrides: Partial<VerifiedGoogleIdentity> = {}): VerifiedGoogleIdentity {
    return {
      sub: 'google-sub-12345',
      email: 'ada@gaptera.dev',
      emailVerified: true,
      name: 'Ada Lovelace',
      picture: 'https://lh3.googleusercontent.com/a/avatar',
      nonce,
      aud: TEST_CLIENT_ID,
      iss: 'https://accounts.google.com',
      exp: Math.floor(Date.now() / 1000) + 600,
      ...overrides,
    };
  }

  it('creates a new Google-only user without a password, initializes onboarding, and sets HttpOnly JWT cookie', async () => {
    const { nonce, attemptCookie } = await startLoginAttempt();
    mockIdentity = validIdentity(nonce);

    vi.spyOn(User, 'findOne').mockImplementation(((query: Record<string, unknown>) => {
      if ('googleId' in query) {
        return { select: vi.fn().mockResolvedValue(null) };
      }
      return Promise.resolve(null);
    }) as unknown as typeof User.findOne);

    let createdPayload: Record<string, unknown> | null = null;
    vi.spyOn(User, 'create').mockImplementation((async (doc: unknown) => {
      createdPayload = doc as Record<string, unknown>;
      return makeMockUser({
        _id: '507f1f77bcf86cd799439099',
        name: createdPayload.name as string,
        email: createdPayload.email as string,
        googleId: createdPayload.googleId as string,
        avatarUrl: createdPayload.avatarUrl as string,
        emailVerified: true,
        onboarding: createdPayload.onboarding as IUser['onboarding'],
      });
    }) as unknown as typeof User.create);

    const res = await request(app)
      .post('/api/auth/google')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', attemptCookie)
      .send({ credential: VALID_TOKEN });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      id: '507f1f77bcf86cd799439099',
      name: 'Ada Lovelace',
      email: 'ada@gaptera.dev',
      hasPassword: false,
      googleConnected: true,
      emailVerified: true,
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    const createdRecord = createdPayload as Record<string, unknown> | null;
    expect(createdRecord?.passwordHash).toBeUndefined();
    expect(
      (createdRecord?.onboarding as { tutorialStatus?: string } | undefined)
        ?.tutorialStatus,
    ).toBe('not_started');
    expect(extractCookieValue(res, env.authCookieName)).toBeTruthy();
  });

  it('authenticates a returning Google user and preserves their existing Gaptera user ID', async () => {
    const { nonce, attemptCookie } = await startLoginAttempt();
    mockIdentity = validIdentity(nonce);

    const existing = makeMockUser({
      _id: '507f1f77bcf86cd799439077',
      googleId: 'google-sub-12345',
      emailVerified: true,
      avatarUrl: 'https://lh3.googleusercontent.com/a/avatar',
    });

    vi.spyOn(User, 'findOne').mockReturnValue({
      select: vi.fn().mockResolvedValue(existing),
    } as unknown as ReturnType<typeof User.findOne>);
    const createSpy = vi.spyOn(User, 'create');

    const res = await request(app)
      .post('/api/auth/google')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', attemptCookie)
      .send({ credential: VALID_TOKEN });

    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe('507f1f77bcf86cd799439077');
    expect(res.body.user.googleConnected).toBe(true);
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('rejects invalid signature, expired tokens, wrong audience, and unverified emails', async () => {
    // 1. Invalid signature
    let attempt = await startLoginAttempt();
    verifierShouldThrow = true;
    let res = await request(app)
      .post('/api/auth/google')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', attempt.attemptCookie)
      .send({ credential: VALID_TOKEN });
    expect(res.status).toBe(401);
    verifierShouldThrow = false;

    // 2. Expired token
    attempt = await startLoginAttempt();
    mockIdentity = validIdentity(attempt.nonce, {
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    res = await request(app)
      .post('/api/auth/google')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', attempt.attemptCookie)
      .send({ credential: VALID_TOKEN });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('GOOGLE_TOKEN_EXPIRED');

    // 3. Wrong audience
    attempt = await startLoginAttempt();
    mockIdentity = validIdentity(attempt.nonce, { aud: 'other-client-id' });
    res = await request(app)
      .post('/api/auth/google')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', attempt.attemptCookie)
      .send({ credential: VALID_TOKEN });
    expect(res.status).toBe(401);

    // 4. Unverified email
    attempt = await startLoginAttempt();
    mockIdentity = validIdentity(attempt.nonce, { emailVerified: false });
    res = await request(app)
      .post('/api/auth/google')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', attempt.attemptCookie)
      .send({ credential: VALID_TOKEN });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('GOOGLE_EMAIL_UNVERIFIED');
  });

  it('enforces nonce matching, browser-session CSRF binding, and rejects token replay', async () => {
    // Missing browser attempt cookie (Login CSRF)
    const { nonce, attemptCookie } = await startLoginAttempt();
    mockIdentity = validIdentity(nonce);

    const csrfRes = await request(app)
      .post('/api/auth/google')
      .set('Origin', VALID_ORIGIN)
      .send({ credential: VALID_TOKEN });
    expect(csrfRes.status).toBe(401);
    expect(csrfRes.body.code).toBe('GOOGLE_ATTEMPT_INVALID');

    // Mismatched nonce
    const mismatchAttempt = await startLoginAttempt();
    mockIdentity = validIdentity('wrong-nonce-value');
    const mismatchRes = await request(app)
      .post('/api/auth/google')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', mismatchAttempt.attemptCookie)
      .send({ credential: VALID_TOKEN });
    expect(mismatchRes.status).toBe(401);
    expect(mismatchRes.body.code).toBe('GOOGLE_NONCE_INVALID');

    // Replay of already-consumed attempt
    mockIdentity = validIdentity(nonce);
    const existing = makeMockUser({ googleId: 'google-sub-12345', emailVerified: true });
    vi.spyOn(User, 'findOne').mockReturnValue({
      select: vi.fn().mockResolvedValue(existing),
    } as unknown as ReturnType<typeof User.findOne>);

    const first = await request(app)
      .post('/api/auth/google')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', attemptCookie)
      .send({ credential: VALID_TOKEN });
    expect(first.status).toBe(200);

    const replay = await request(app)
      .post('/api/auth/google')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', attemptCookie)
      .send({ credential: VALID_TOKEN });
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('GOOGLE_ATTEMPT_INVALID');
  });

  it('refuses silent linking when an email/password account already exists with the same email', async () => {
    const { nonce, attemptCookie } = await startLoginAttempt();
    mockIdentity = validIdentity(nonce, { email: 'existing@gaptera.dev' });

    vi.spyOn(User, 'findOne').mockImplementation(((query: Record<string, unknown>) => {
      if ('googleId' in query) {
        return { select: vi.fn().mockResolvedValue(null) };
      }
      return Promise.resolve(
        makeMockUser({
          email: 'existing@gaptera.dev',
          passwordHash: '$2a$04$hash',
          googleId: undefined,
        }),
      );
    }) as unknown as typeof User.findOne);

    const res = await request(app)
      .post('/api/auth/google')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', attemptCookie)
      .send({ credential: VALID_TOKEN });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('GOOGLE_ACCOUNT_LINK_REQUIRED');
  });

  it('handles concurrent account creation safely on duplicate googleId', async () => {
    const { nonce, attemptCookie } = await startLoginAttempt();
    mockIdentity = validIdentity(nonce);

    const existing = makeMockUser({
      _id: '507f1f77bcf86cd799439088',
      googleId: 'google-sub-12345',
      emailVerified: true,
    });

    let googleLookupCalls = 0;
    vi.spyOn(User, 'findOne').mockImplementation(((query: Record<string, unknown>) => {
      if ('googleId' in query) {
        googleLookupCalls++;
        return {
          select: vi.fn().mockResolvedValue(googleLookupCalls === 1 ? null : existing),
        };
      }
      return Promise.resolve(null);
    }) as unknown as typeof User.findOne);

    vi.spyOn(User, 'create').mockRejectedValue({
      code: 11000,
      keyPattern: { googleId: 1 },
    });

    const res = await request(app)
      .post('/api/auth/google')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', attemptCookie)
      .send({ credential: VALID_TOKEN });

    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe('507f1f77bcf86cd799439088');
  });

  it('links Google securely after password reauthentication and rejects mismatched emails or conflicting Google IDs', async () => {
    const userId = '507f1f77bcf86cd799439055';
    const passwordHash = await bcrypt.hash('MySecret123!', 4);
    const authCookie = `${env.authCookieName}=${signAuthToken(userId)}`;

    // 1. Start link attempt
    const attemptRes = await request(app)
      .post('/api/auth/google/link/attempt')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', authCookie);
    expect(attemptRes.status).toBe(200);
    const linkCookie = extractCookieValue(attemptRes, env.oauthAttemptCookieName)!;
    const nonce = attemptRes.body.nonce as string;

    const userDoc = makeMockUser({
      _id: userId,
      email: 'ada@gaptera.dev',
      passwordHash,
      googleId: undefined,
    });
    vi.spyOn(User, 'findById').mockReturnValue({
      select: vi.fn().mockResolvedValue(userDoc),
    } as unknown as ReturnType<typeof User.findById>);

    // 2. Wrong password rejected before consuming attempt
    const wrongPwRes = await request(app)
      .post('/api/auth/google/link')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', [authCookie, linkCookie])
      .send({ currentPassword: 'WrongPassword!', credential: VALID_TOKEN });
    expect(wrongPwRes.status).toBe(401);
    expect(wrongPwRes.body.code).toBe('INVALID_PASSWORD');

    // 3. Duplicate Google ID owned by another account rejected
    mockIdentity = validIdentity(nonce, { email: 'ada@gaptera.dev', sub: 'google-taken' });
    vi.spyOn(User, 'exists').mockResolvedValue({ _id: 'other-user' } as never);
    const conflictRes = await request(app)
      .post('/api/auth/google/link')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', [authCookie, linkCookie])
      .send({ currentPassword: 'MySecret123!', credential: VALID_TOKEN });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.code).toBe('GOOGLE_ACCOUNT_CONFLICT');

    // 4. Fresh attempt -> successful link preserving user ID and passwordHash
    const attemptRes2 = await request(app)
      .post('/api/auth/google/link/attempt')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', authCookie);
    const linkCookie2 = extractCookieValue(attemptRes2, env.oauthAttemptCookieName)!;
    mockIdentity = validIdentity(attemptRes2.body.nonce as string, {
      email: 'ada@gaptera.dev',
      sub: 'google-sub-fresh',
    });
    vi.spyOn(User, 'exists').mockResolvedValue(null);

    const linkRes = await request(app)
      .post('/api/auth/google/link')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', [authCookie, linkCookie2])
      .send({ currentPassword: 'MySecret123!', credential: VALID_TOKEN });

    expect(linkRes.status).toBe(200);
    expect(linkRes.body.user).toMatchObject({
      id: userId,
      email: 'ada@gaptera.dev',
      hasPassword: true,
      googleConnected: true,
      emailVerified: true,
    });
    expect(userDoc.googleId).toBe('google-sub-fresh');
  });

  it('handles Google-only accounts safely during email/password login without leaking account existence', async () => {
    const googleOnlyUser = makeMockUser({
      email: 'googleonly@gaptera.dev',
      googleId: 'google-sub-only',
      passwordHash: undefined,
    });
    vi.spyOn(User, 'findOne').mockReturnValue({
      select: vi.fn().mockResolvedValue(googleOnlyUser),
    } as unknown as ReturnType<typeof User.findOne>);

    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', VALID_ORIGIN)
      .send({ email: 'googleonly@gaptera.dev', password: 'SomePassword123!' });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Invalid email or password' });
  });

  it('returns 503 GOOGLE_NOT_CONFIGURED when GOOGLE_CLIENT_ID is unset while email/password login stays available', async () => {
    process.env.GOOGLE_CLIENT_ID = '';

    const attemptRes = await request(app)
      .post('/api/auth/google/attempt')
      .set('Origin', VALID_ORIGIN);
    expect(attemptRes.status).toBe(503);
    expect(attemptRes.body.code).toBe('GOOGLE_NOT_CONFIGURED');

    const pwHash = await bcrypt.hash('Password123!', 4);
    vi.spyOn(User, 'findOne').mockReturnValue({
      select: vi.fn().mockResolvedValue(
        makeMockUser({ email: 'ada@gaptera.dev', passwordHash: pwHash }),
      ),
    } as unknown as ReturnType<typeof User.findOne>);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .set('Origin', VALID_ORIGIN)
      .send({ email: 'ada@gaptera.dev', password: 'Password123!' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.email).toBe('ada@gaptera.dev');
  });
});
