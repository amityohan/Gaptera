import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, ApiError, apiRequest } from '../services/api';
import type { PublicMaterial } from '../types/material';

const SAMPLE_FAILED_MATERIAL: PublicMaterial = {
  id: 'mat-1',
  originalFileName: 'corrupt.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 1024,
  status: 'failed',
  pageCount: null,
  pagesWithText: null,
  characterCount: null,
  hasExtractableText: null,
  extractedAt: null,
  processingErrorCode: 'INVALID_PDF',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:01:00.000Z',
};

describe('apiRequest client utility', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('includes credentials, JSON content-type, and caller headers for JSON requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await apiRequest<{ ok: boolean }>('/auth/login', {
      method: 'POST',
      headers: { 'X-Request-Id': 'req-123' },
      body: JSON.stringify({ email: 'sam@gaptera.dev', password: 'Password123!' }),
    });

    expect(result).toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/auth/login`);
    expect(init?.credentials).toBe('include');
    const headers = init?.headers as Headers;
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('X-Request-Id')).toBe('req-123');
  });

  it('does not set Content-Type on FormData requests while preserving headers and credentials', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const formData = new FormData();
    formData.append('file', new File(['%PDF-1.4'], 'notes.pdf', { type: 'application/pdf' }));

    await apiRequest<{ ok: boolean }>('/materials', {
      method: 'POST',
      headers: { 'X-Custom-Header': 'upload-check' },
      body: formData,
    });

    expect(fetchSpy).toHaveBeenCalledOnce();
    const [, init] = fetchSpy.mock.calls[0];
    expect(init?.credentials).toBe('include');
    expect(init?.body).toBe(formData);
    const headers = init?.headers as Headers;
    expect(headers.has('Content-Type')).toBe(false);
    expect(headers.get('X-Custom-Header')).toBe('upload-check');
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
      code: undefined,
      material: undefined,
    });
  });

  it('preserves structured code and material metadata on processing ApiError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          error: 'PDF file is corrupt or malformed',
          code: 'INVALID_PDF',
          material: SAMPLE_FAILED_MATERIAL,
        }),
        {
          status: 422,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    try {
      await apiRequest('/materials/mat-1/process', { method: 'POST' });
      expect.fail('Expected apiRequest to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      const apiErr = error as ApiError;
      expect(apiErr.status).toBe(422);
      expect(apiErr.message).toBe('PDF file is corrupt or malformed');
      expect(apiErr.code).toBe('INVALID_PDF');
      expect(apiErr.material).toEqual(SAMPLE_FAILED_MATERIAL);
      expect(apiErr.isNetworkError).toBe(false);
    }
  });

  it('handles non-JSON and malformed JSON error responses safely', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response('Bad Gateway', {
          status: 502,
          headers: { 'Content-Type': 'text/plain' },
        }),
      )
      .mockResolvedValueOnce(
        new Response('{"error": "truncated', {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    await expect(apiRequest('/materials')).rejects.toMatchObject({
      name: 'ApiError',
      status: 502,
      message: 'Request failed with status 502',
      code: undefined,
      material: undefined,
    });

    await expect(apiRequest('/materials')).rejects.toMatchObject({
      name: 'ApiError',
      status: 500,
      message: 'Request failed with status 500',
      code: undefined,
      material: undefined,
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
