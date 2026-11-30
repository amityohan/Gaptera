import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL } from '../services/api';
import {
  fetchCurrentUser,
  login,
  logout,
  register,
} from '../services/auth.service';

const MOCK_USER = {
  id: 'user-1',
  name: 'Ada Lovelace',
  email: 'ada@gaptera.dev',
  createdAt: '2026-11-29T00:00:00.000Z',
};

describe('auth.service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls POST /auth/register with credentials and payload', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ user: MOCK_USER }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const payload = {
      name: 'Ada Lovelace',
      email: 'ada@gaptera.dev',
      password: 'Password123!',
      confirmPassword: 'Password123!',
    };

    const result = await register(payload);

    expect(result).toEqual({ user: MOCK_USER });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/auth/register`);
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(init?.body).toBe(JSON.stringify(payload));
  });

  it('calls POST /auth/login with credentials and payload', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ user: MOCK_USER }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const payload = { email: 'ada@gaptera.dev', password: 'Password123!' };
    const result = await login(payload);

    expect(result).toEqual({ user: MOCK_USER });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/auth/login`);
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(init?.body).toBe(JSON.stringify(payload));
  });

  it('calls POST /auth/logout with credentials', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'Logged out' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await logout();

    expect(result).toEqual({ message: 'Logged out' });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/auth/logout`);
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
  });

  it('calls GET /auth/me with credentials', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ user: MOCK_USER }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await fetchCurrentUser();

    expect(result).toEqual({ user: MOCK_USER });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/auth/me`);
    expect(init?.credentials).toBe('include');
  });
});
