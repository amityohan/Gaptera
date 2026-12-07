import { resolve } from 'node:path';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  connectDatabase,
  disconnectDatabase,
  getDatabaseStatus,
} from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';

dotenv.config({ path: resolve(process.cwd(), '.env') });

const REQUIRED_TEST_DB = 'gaptera_test';
const TEST_EMAIL_PREFIX = 'phase3e-';
const TEST_EMAIL_DOMAIN = '@gaptera-test.example';
const VALID_ORIGIN = 'http://localhost:5173';

function assertSafeTestUriPath(uri: string): void {
  const pathMatch = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/);
  const pathDbName = pathMatch?.[1]?.trim();
  if (pathDbName && pathDbName !== REQUIRED_TEST_DB) {
    throw new Error(
      `Refusing to run integration tests: configured test URI targets database "${pathDbName}" instead of "${REQUIRED_TEST_DB}".`,
    );
  }
}

function makeTestEmail(tag: string): string {
  return `${TEST_EMAIL_PREFIX}${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${TEST_EMAIL_DOMAIN}`;
}

function getSetCookieHeaders(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

function extractAuthCookiePair(res: request.Response): string {
  const cookies = getSetCookieHeaders(res);
  const match = cookies.find((cookie) =>
    cookie.startsWith(`${env.authCookieName}=`),
  );
  if (!match) {
    throw new Error('Expected authentication Set-Cookie header');
  }
  return match.split(';')[0];
}

describe('Authentication real-MongoDB integration', () => {
  const app = createApp();

  beforeAll(async () => {
    const testUri = process.env.MONGODB_TEST_URI;
    const uri = testUri || process.env.MONGODB_URI;
    if (!uri) {
      throw new Error(
        'MONGODB_TEST_URI or MONGODB_URI must be configured in server/.env to run integration tests.',
      );
    }

    if (testUri) {
      assertSafeTestUriPath(testUri);
    }

    await connectDatabase({ uri, dbName: REQUIRED_TEST_DB });

    if (getDatabaseStatus() !== 1) {
      throw new Error('Failed to connect to MongoDB test database.');
    }

    if (mongoose.connection.name !== REQUIRED_TEST_DB) {
      await disconnectDatabase();
      throw new Error(
        `Refusing to run integration tests against database "${mongoose.connection.name}"; expected "${REQUIRED_TEST_DB}".`,
      );
    }

    await User.syncIndexes();
  });

  afterEach(async () => {
    if (
      getDatabaseStatus() === 1 &&
      mongoose.connection.name === REQUIRED_TEST_DB
    ) {
      await User.deleteMany({
        email: { $regex: `^${TEST_EMAIL_PREFIX}.*${TEST_EMAIL_DOMAIN}$` },
      });
    }
  });

  afterAll(async () => {
    if (
      getDatabaseStatus() === 1 &&
      mongoose.connection.name === REQUIRED_TEST_DB
    ) {
      await User.deleteMany({
        email: { $regex: `^${TEST_EMAIL_PREFIX}.*${TEST_EMAIL_DOMAIN}$` },
      });
    }
    await disconnectDatabase();
  });

  it('persists a registered user with a bcrypt hash, omits passwordHash from API responses, and issues an HttpOnly cookie', async () => {
    const email = makeTestEmail('register');
    const password = 'StrongPassword123!';

    const response = await request(app)
      .post('/api/auth/register')
      .set('Origin', VALID_ORIGIN)
      .send({
        name: '  Ada Lovelace  ',
        email: `  ${email.toUpperCase()}  `,
        password,
        confirmPassword: password,
      });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      name: 'Ada Lovelace',
      email,
    });
    expect(response.body.user.id).toEqual(expect.any(String));
    expect(response.body.user.passwordHash).toBeUndefined();
    expect(response.body.token).toBeUndefined();

    const cookies = getSetCookieHeaders(response);
    expect(cookies[0]).toContain(`${env.authCookieName}=`);
    expect(cookies[0]).toContain('HttpOnly');
    expect(cookies[0]).toContain('SameSite=Lax');
    expect(cookies[0]).toContain('Path=/');

    const stored = await User.findById(response.body.user.id).select(
      '+passwordHash',
    );
    expect(stored).not.toBeNull();
    expect(stored?.email).toBe(email);
    expect(stored?.passwordHash).toBeTruthy();
    expect(stored?.passwordHash).not.toBe(password);
    expect(await bcrypt.compare(password, stored!.passwordHash!)).toBe(true);
  });

  it('enforces MongoDB unique email index and returns HTTP 409 on duplicate registration', async () => {
    const email = makeTestEmail('dup');
    const password = 'StrongPassword123!';

    const first = await request(app)
      .post('/api/auth/register')
      .set('Origin', VALID_ORIGIN)
      .send({
        name: 'Grace Hopper',
        email,
        password,
        confirmPassword: password,
      });
    expect(first.status).toBe(201);

    const duplicate = await request(app)
      .post('/api/auth/register')
      .set('Origin', VALID_ORIGIN)
      .send({
        name: 'Grace Duplicate',
        email: email.toUpperCase(),
        password,
        confirmPassword: password,
      });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body).toEqual({
      error: 'An account with this email already exists',
    });
  });

  it('authenticates valid credentials, rejects invalid credentials, restores session via /me, and clears cookie on logout', async () => {
    const email = makeTestEmail('flow');
    const password = 'StrongPassword123!';

    const registerRes = await request(app)
      .post('/api/auth/register')
      .set('Origin', VALID_ORIGIN)
      .send({
        name: 'Alan Turing',
        email,
        password,
        confirmPassword: password,
      });
    expect(registerRes.status).toBe(201);

    const badPassRes = await request(app)
      .post('/api/auth/login')
      .set('Origin', VALID_ORIGIN)
      .send({ email, password: 'WrongPassword123!' });
    expect(badPassRes.status).toBe(401);
    expect(badPassRes.body).toEqual({ error: 'Invalid email or password' });
    expect(getSetCookieHeaders(badPassRes)).toHaveLength(0);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .set('Origin', VALID_ORIGIN)
      .send({ email: email.toUpperCase(), password });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.email).toBe(email);
    expect(loginRes.body.user.passwordHash).toBeUndefined();

    const cookiePair = extractAuthCookiePair(loginRes);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookiePair);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user).toMatchObject({
      id: loginRes.body.user.id,
      name: 'Alan Turing',
      email,
    });

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Origin', VALID_ORIGIN)
      .set('Cookie', cookiePair);
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body).toEqual({ message: 'Logged out' });

    const clearedCookies = getSetCookieHeaders(logoutRes);
    expect(clearedCookies[0]).toContain(`${env.authCookieName}=;`);
    expect(clearedCookies[0]).toContain('HttpOnly');
    expect(clearedCookies[0]).toContain('SameSite=Lax');
    expect(clearedCookies[0]).toContain('Path=/');
    expect(clearedCookies[0]).toContain('Expires=Thu, 01 Jan 1970 00:00:00 GMT');

    const postLogoutMeRes = await request(app).get('/api/auth/me');
    expect(postLogoutMeRes.status).toBe(401);
  });

  it('rejects invalid tokens, expired tokens, and disallowed request origins', async () => {
    const invalidTokenRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${env.authCookieName}=invalid-jwt-token`);
    expect(invalidTokenRes.status).toBe(401);

    const expiredToken = jwt.sign(
      { sub: new mongoose.Types.ObjectId().toString() },
      env.jwtSecret,
      { expiresIn: '-1s' },
    );
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${env.authCookieName}=${expiredToken}`);
    expect(expiredRes.status).toBe(401);

    const badOriginRes = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'http://evil.example.com')
      .send({ email: 'a@b.com', password: 'Password123!' });
    expect(badOriginRes.status).toBe(403);
    expect(badOriginRes.body).toEqual({ error: 'Invalid request origin' });
  });

  it('returns HTTP 503 when MongoDB connection is unavailable', async () => {
    await disconnectDatabase();
    expect(getDatabaseStatus()).toBe(0);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .set('Origin', VALID_ORIGIN)
      .send({ email: 'any@gaptera.dev', password: 'Password123!' });
    expect(loginRes.status).toBe(503);
    expect(loginRes.body).toEqual({ error: 'Database service unavailable' });
  });
});
