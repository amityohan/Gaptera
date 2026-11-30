import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, ApiError, apiRequest } from '../services/api';

describe('apiRequest client utility', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('includes credentials and JSON content-type and returns parsed JSON', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await apiRequest<{ ok: boolean }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'sam@gaptera.dev', password: 'Password123!' }),
    });

    expect(result).toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/auth/login`);
    expect(init?.credentials).toBe('include');
    expect((init?.headers as Headers).get('Content-Type')).toBe('application/json');
  });

  it('supports empty 204 responses without failing JSON parsing', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, { status: 204 }),
    );

    const result = await apiRequest<void>('/auth/logout', { method: 'POST' });
    expect(result).toBeUndefined();
  });

  it('parses backend error messages and fieldErrors into ApiError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          error: 'Please correct the highlighted fields',
          fieldErrors: { email: 'Enter a valid email address' },
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    await expect(apiRequest('/auth/register', { method: 'POST' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      message: 'Please correct the highlighted fields',
      fieldErrors: { email: 'Enter a valid email address' },
      isNetworkError: false,
    });
  });

  it('wraps network failures in ApiError with isNetworkError=true', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    try {
      await apiRequest('/auth/me');
      expect.fail('Expected apiRequest to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      const apiErr = error as ApiError;
      expect(apiErr.status).toBe(0);
      expect(apiErr.isNetworkError).toBe(true);
      expect(apiErr.message).toBe('Unable to connect to the server');
    }
  });
});
