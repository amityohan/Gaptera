import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { HydratedDocument } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import * as databaseConfig from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { User, type IUser } from '../src/models/user.model.js';
import { signAuthToken } from '../src/utils/jwt.js';

function makeMockUser(overrides: Partial<IUser> & { _id?: string } = {}) {
  const now = new Date('2026-11-29T00:00:00.000Z');
  return {
    _id: overrides._id ?? '507f1f77bcf86cd799439011',
    name: overrides.name ?? 'Sam Miller',
    email: overrides.email ?? 'sam@gaptera.dev',
    passwordHash: overrides.passwordHash ?? '$2a$04$placeholderhashvalue',
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
  } as unknown as HydratedDocument<IUser>;
}

function getSetCookieHeaders(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

describe('Authentication API (/api/auth)', () => {
  const app = createApp();
  const validOrigin = 'http://localhost:5173';

  beforeEach(() => {
    vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(1);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('POST /api/auth/register', () => {
    it('registers a user, hashes the password with bcrypt, and sets an HttpOnly cookie', async () => {
      let savedPasswordHash = '';
      const createSpy = vi
        .spyOn(User, 'create')
        .mockImplementation(async (doc: unknown) => {
          const input = doc as { name: string; email: string; passwordHash: string };
          savedPasswordHash = input.passwordHash;
          return makeMockUser({
            name: input.name,
            email: input.email,
            passwordHash: input.passwordHash,
          }) as unknown as ReturnType<typeof User.create>;
        });

      const response = await request(app)
        .post('/api/auth/register')
        .set('Origin', validOrigin)
        .send({
          name: '  Sam Miller  ',
          email: '  SAM@Gaptera.DEV ',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        user: {
          id: '507f1f77bcf86cd799439011',
          name: 'Sam Miller',
          email: 'sam@gaptera.dev',
          hasPassword: true,
          googleConnected: false,
          emailVerified: false,
          avatarUrl: null,
          createdAt: '2026-11-29T00:00:00.000Z',
        },
      });
      expect(response.body.user.passwordHash).toBeUndefined();
      expect(response.body.token).toBeUndefined();

      expect(createSpy).toHaveBeenCalledOnce();
      expect(savedPasswordHash).not.toBe('Password123!');
      expect(await bcrypt.compare('Password123!', savedPasswordHash)).toBe(true);

      const cookies = getSetCookieHeaders(response);
      expect(cookies.length).toBe(1);
      expect(cookies[0]).toContain(`${env.authCookieName}=`);
      expect(cookies[0]).toContain('HttpOnly');
      expect(cookies[0]).toContain('SameSite=Lax');
      expect(cookies[0]).toContain('Path=/');
    });

    it('rejects missing required fields with HTTP 400 and fieldErrors', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .set('Origin', validOrigin)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.fieldErrors).toMatchObject({
        name: expect.any(String),
        email: expect.any(String),
        password: expect.any(String),
        confirmPassword: expect.any(String),
      });
    });

    it('rejects invalid email format', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .set('Origin', validOrigin)
        .send({
          name: 'Sam Miller',
          email: 'not-an-email',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        });

      expect(response.status).toBe(400);
      expect(response.body.fieldErrors.email).toBe('Enter a valid email address');
    });

    it('enforces minimum (8 chars) and maximum (72 bytes) password boundaries', async () => {
      const tooShort = await request(app)
        .post('/api/auth/register')
        .set('Origin', validOrigin)
        .send({
          name: 'Sam Miller',
          email: 'sam@gaptera.dev',
          password: 'short7!',
          confirmPassword: 'short7!',
        });

      expect(tooShort.status).toBe(400);
      expect(tooShort.body.fieldErrors.password).toMatch(/at least 8 characters/i);

      const tooLongAscii = 'a'.repeat(73);
      const overAsciiLimit = await request(app)
        .post('/api/auth/register')
        .set('Origin', validOrigin)
        .send({
          name: 'Sam Miller',
          email: 'sam@gaptera.dev',
          password: tooLongAscii,
          confirmPassword: tooLongAscii,
        });

      expect(overAsciiLimit.status).toBe(400);
      expect(overAsciiLimit.body.fieldErrors.password).toMatch(/72 bytes/i);

      // 25 3-byte UTF-8 characters = 75 bytes (> 72 bytes despite < 72 string length)
      const tooLongUtf8 = '€'.repeat(25);
      const overByteLimit = await request(app)
        .post('/api/auth/register')
        .set('Origin', validOrigin)
        .send({
          name: 'Sam Miller',
          email: 'sam@gaptera.dev',
          password: tooLongUtf8,
          confirmPassword: tooLongUtf8,
        });

      expect(overByteLimit.status).toBe(400);
      expect(overByteLimit.body.fieldErrors.password).toMatch(/72 bytes/i);
    });

    it('rejects mismatched password confirmation', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .set('Origin', validOrigin)
        .send({
          name: 'Sam Miller',
          email: 'sam@gaptera.dev',
          password: 'Password123!',
          confirmPassword: 'DifferentPassword123!',
        });

      expect(response.status).toBe(400);
      expect(response.body.fieldErrors.confirmPassword).toBe('Passwords do not match');
    });

    it('handles MongoDB duplicate-key race conditions gracefully with HTTP 409', async () => {
      vi.spyOn(User, 'create').mockRejectedValue({
        code: 11000,
        keyPattern: { email: 1 },
        message: 'E11000 duplicate key error collection: gaptera.users',
      });

      const response = await request(app)
        .post('/api/auth/register')
        .set('Origin', validOrigin)
        .send({
          name: 'Sam Miller',
          email: 'sam@gaptera.dev',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        });

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        error: 'An account with this email already exists',
      });
      expect(JSON.stringify(response.body)).not.toContain('E11000');
    });
  });

  describe('POST /api/auth/login', () => {
    it('logs in with valid credentials, normalizes email, and issues an HttpOnly cookie', async () => {
      const passwordHash = await bcrypt.hash('Password123!', 4);
      const mockUser = makeMockUser({ passwordHash });
      const selectMock = vi.fn().mockResolvedValue(mockUser);
      const findOneSpy = vi
        .spyOn(User, 'findOne')
        .mockReturnValue({ select: selectMock } as unknown as ReturnType<typeof User.findOne>);

      const response = await request(app)
        .post('/api/auth/login')
        .set('Origin', validOrigin)
        .send({
          email: '  SAM@Gaptera.DEV ',
          password: 'Password123!',
        });

      expect(response.status).toBe(200);
      expect(findOneSpy).toHaveBeenCalledWith({ email: 'sam@gaptera.dev' });
      expect(selectMock).toHaveBeenCalledWith('+passwordHash');
      expect(response.body).toEqual({
        user: {
          id: '507f1f77bcf86cd799439011',
          name: 'Sam Miller',
          email: 'sam@gaptera.dev',
          hasPassword: true,
          googleConnected: false,
          emailVerified: false,
          avatarUrl: null,
          createdAt: '2026-11-29T00:00:00.000Z',
        },
      });
      expect(response.body.user.passwordHash).toBeUndefined();
      expect(response.body.token).toBeUndefined();

      const cookies = getSetCookieHeaders(response);
      expect(cookies.length).toBe(1);
      expect(cookies[0]).toContain(`${env.authCookieName}=`);
      expect(cookies[0]).toContain('HttpOnly');
      expect(cookies[0]).toContain('SameSite=Lax');
    });

    it('returns identical generic 401 for unknown email and incorrect password without setting a cookie', async () => {
      vi.spyOn(User, 'findOne').mockReturnValue({
        select: vi.fn().mockResolvedValue(null),
      } as unknown as ReturnType<typeof User.findOne>);

      const unknownEmailRes = await request(app)
        .post('/api/auth/login')
        .set('Origin', validOrigin)
        .send({
          email: 'unknown@gaptera.dev',
          password: 'Password123!',
        });

      const passwordHash = await bcrypt.hash('CorrectPassword1!', 4);
      vi.spyOn(User, 'findOne').mockReturnValue({
        select: vi.fn().mockResolvedValue(makeMockUser({ passwordHash })),
      } as unknown as ReturnType<typeof User.findOne>);

      const wrongPassRes = await request(app)
        .post('/api/auth/login')
        .set('Origin', validOrigin)
        .send({
          email: 'sam@gaptera.dev',
          password: 'WrongPassword1!',
        });

      expect(unknownEmailRes.status).toBe(401);
      expect(wrongPassRes.status).toBe(401);
      expect(unknownEmailRes.body).toEqual({ error: 'Invalid email or password' });
      expect(wrongPassRes.body).toEqual(unknownEmailRes.body);
      expect(getSetCookieHeaders(unknownEmailRes)).toHaveLength(0);
      expect(getSetCookieHeaders(wrongPassRes)).toHaveLength(0);
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns the authenticated user when presented with a valid JWT cookie', async () => {
      const mockUser = makeMockUser();
      vi.spyOn(User, 'findById').mockReturnValue({
        select: vi.fn().mockResolvedValue(mockUser),
      } as unknown as ReturnType<typeof User.findById>);
      const token = signAuthToken('507f1f77bcf86cd799439011');

      const response = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${env.authCookieName}=${token}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        user: {
          id: '507f1f77bcf86cd799439011',
          name: 'Sam Miller',
          email: 'sam@gaptera.dev',
          hasPassword: true,
          googleConnected: false,
          emailVerified: false,
          avatarUrl: null,
          createdAt: '2026-11-29T00:00:00.000Z',
        },
      });
      expect(response.body.user.passwordHash).toBeUndefined();
    });

    it('returns 401 when the JWT cookie is missing, invalid, or expired', async () => {
      const missingRes = await request(app).get('/api/auth/me');
      expect(missingRes.status).toBe(401);

      const invalidRes = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${env.authCookieName}=not-a-valid-jwt`);
      expect(invalidRes.status).toBe(401);

      const expiredToken = jwt.sign(
        { sub: '507f1f77bcf86cd799439011' },
        env.jwtSecret,
        { expiresIn: '-1s' },
      );
      const expiredRes = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${env.authCookieName}=${expiredToken}`);
      expect(expiredRes.status).toBe(401);
      expect(expiredRes.body).toEqual({ error: 'Invalid or expired session' });
    });

    it('returns 401 when the user no longer exists in the database', async () => {
      vi.spyOn(User, 'findById').mockReturnValue({
        select: vi.fn().mockResolvedValue(null),
      } as unknown as ReturnType<typeof User.findById>);
      const token = signAuthToken('507f1f77bcf86cd799439011');

      const response = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${env.authCookieName}=${token}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        error: 'User account is no longer available',
      });
    });
  });

  describe('POST /api/auth/logout', () => {
    it('returns HTTP 200 and clears the authentication cookie with matching attributes', async () => {
      const response = await request(app)
        .post('/api/auth/logout')
        .set('Origin', validOrigin);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ message: 'Logged out' });

      const cookies = getSetCookieHeaders(response);
      expect(cookies.length).toBe(1);
      expect(cookies[0]).toContain(`${env.authCookieName}=;`);
      expect(cookies[0]).toContain('Path=/');
      expect(cookies[0]).toContain('HttpOnly');
      expect(cookies[0]).toContain('SameSite=Lax');
      expect(cookies[0]).toContain('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
    });
  });

  describe('Security and availability middleware', () => {
    it('rejects state-changing auth requests from invalid origins with HTTP 403', async () => {
      const evilOrigin = 'http://evil.example.com';

      const regRes = await request(app)
        .post('/api/auth/register')
        .set('Origin', evilOrigin)
        .send({});
      const loginRes = await request(app)
        .post('/api/auth/login')
        .set('Origin', evilOrigin)
        .send({});
      const logoutRes = await request(app)
        .post('/api/auth/logout')
        .set('Origin', evilOrigin);

      expect(regRes.status).toBe(403);
      expect(loginRes.status).toBe(403);
      expect(logoutRes.status).toBe(403);
      expect(regRes.body).toEqual({ error: 'Invalid request origin' });
    });

    it('returns HTTP 503 when MongoDB is unavailable', async () => {
      vi.spyOn(databaseConfig, 'getDatabaseStatus').mockReturnValue(0);
      const token = signAuthToken('507f1f77bcf86cd799439011');

      const regRes = await request(app)
        .post('/api/auth/register')
        .set('Origin', validOrigin)
        .send({
          name: 'Sam Miller',
          email: 'sam@gaptera.dev',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        });
      const loginRes = await request(app)
        .post('/api/auth/login')
        .set('Origin', validOrigin)
        .send({
          email: 'sam@gaptera.dev',
          password: 'Password123!',
        });
      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${env.authCookieName}=${token}`);

      expect(regRes.status).toBe(503);
      expect(loginRes.status).toBe(503);
      expect(meRes.status).toBe(503);
      expect(meRes.body).toEqual({ error: 'Database service unavailable' });
    });
  });
});
