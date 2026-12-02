import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, ApiError } from '../services/api';
import {
  deleteMaterial,
  downloadMaterial,
  getMaterial,
  getMaterialPages,
  listMaterials,
  processMaterial,
  uploadMaterial,
} from '../services/material.service';
import type { PublicMaterial } from '../types/material';

function makeMaterial(overrides: Partial<PublicMaterial> = {}): PublicMaterial {
  return {
    id: 'mat-123',
    originalFileName: 'lecture-notes.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 2048,
    status: 'uploaded',
    pageCount: null,
    pagesWithText: null,
    characterCount: null,
    hasExtractableText: null,
    extractedAt: null,
    processingErrorCode: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('material.service', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lists and retrieves materials with credentials included', async () => {
    const sample = makeMaterial();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ materials: [sample] }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ material: sample }), { status: 200 }),
      );

    const listRes = await listMaterials();
    expect(listRes.materials).toEqual([sample]);
    expect(fetchSpy.mock.calls[0][0]).toBe(`${API_BASE_URL}/materials`);
    expect(fetchSpy.mock.calls[0][1]?.credentials).toBe('include');

    const getRes = await getMaterial('mat/special');
    expect(getRes.material).toEqual(sample);
    expect(fetchSpy.mock.calls[1][0]).toBe(
      `${API_BASE_URL}/materials/mat%2Fspecial`,
    );
  });

  it('uploads a PDF using FormData field "file" without an explicit Content-Type', async () => {
    const uploaded = makeMaterial();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ material: uploaded }), { status: 201 }),
    );

    const pdfFile = new File(['%PDF-1.4'], 'quantum.pdf', {
      type: 'application/pdf',
    });
    const res = await uploadMaterial(pdfFile);

    expect(res.material).toEqual(uploaded);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/materials`);
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(init?.body).toBeInstanceOf(FormData);
    expect((init?.body as FormData).get('file')).toBe(pdfFile);
    expect((init?.headers as Headers).has('Content-Type')).toBe(false);
  });

  it('triggers processing and preserves structured failure payloads on ApiError', async () => {
    const ready = makeMaterial({ status: 'ready', pageCount: 2, hasExtractableText: true });
    const failed = makeMaterial({
      status: 'failed',
      processingErrorCode: 'PAGE_LIMIT_EXCEEDED',
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ material: ready }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'PDF exceeds page limit',
            code: 'PAGE_LIMIT_EXCEEDED',
            material: failed,
          }),
          { status: 422 },
        ),
      );

    const okRes = await processMaterial('mat-123');
    expect(okRes.material).toEqual(ready);
    expect(fetchSpy.mock.calls[0][0]).toBe(
      `${API_BASE_URL}/materials/mat-123/process`,
    );
    expect(fetchSpy.mock.calls[0][1]?.method).toBe('POST');

    try {
      await processMaterial('mat-123');
      expect.fail('Expected processMaterial to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      const apiErr = error as ApiError;
      expect(apiErr.status).toBe(422);
      expect(apiErr.code).toBe('PAGE_LIMIT_EXCEEDED');
      expect(apiErr.material).toEqual(failed);
    }
  });

  it('fetches paginated material pages and deletes materials', async () => {
    const pagesPayload = {
      materialId: 'mat-123',
      status: 'ready',
      pages: [{ pageNumber: 2, text: 'Page two text', characterCount: 13 }],
      pagination: {
        page: 2,
        limit: 1,
        totalItems: 3,
        totalPages: 3,
        hasNextPage: true,
        hasPreviousPage: true,
      },
    };
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(pagesPayload), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Material deleted' }), {
          status: 200,
        }),
      );

    const pagesRes = await getMaterialPages('mat-123', 2, 1);
    expect(pagesRes).toEqual(pagesPayload);
    expect(fetchSpy.mock.calls[0][0]).toBe(
      `${API_BASE_URL}/materials/mat-123/pages?page=2&limit=1`,
    );

    const delRes = await deleteMaterial('mat-123');
    expect(delRes).toEqual({ message: 'Material deleted' });
    expect(fetchSpy.mock.calls[1][0]).toBe(`${API_BASE_URL}/materials/mat-123`);
    expect(fetchSpy.mock.calls[1][1]?.method).toBe('DELETE');
  });

  it('downloads binary PDF via Blob URL, uses safe filename, and cleans up URL', async () => {
    const pdfPayload = '%PDF-1.4 content';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(pdfPayload, {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition':
              "attachment; filename=\"fallback.pdf\"; filename*=UTF-8''my%20notes.pdf",
          },
        }),
      )
      .mockResolvedValueOnce(
        new Response(pdfPayload, {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
          },
        }),
      );

    const createUrlMock = vi.fn().mockReturnValue('blob:http://localhost/pdf-1');
    const revokeUrlMock = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createUrlMock,
      revokeObjectURL: revokeUrlMock,
    });

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    const result = await downloadMaterial('mat-123', 'ignored.pdf');

    expect(fetchSpy).toHaveBeenCalledWith(
      `${API_BASE_URL}/materials/mat-123/download`,
      { method: 'GET', credentials: 'include' },
    );
    expect(result.fileName).toBe('my notes.pdf');
    expect(result.blob.size).toBe(pdfPayload.length);
    expect(createUrlMock).toHaveBeenCalledOnce();
    expect(clickSpy).toHaveBeenCalledOnce();
    expect(revokeUrlMock).toHaveBeenCalledWith('blob:http://localhost/pdf-1');

    const fallbackRes = await downloadMaterial('mat-123', '../study guide');
    expect(fallbackRes.fileName).toBe('study guide.pdf');
    expect(revokeUrlMock).toHaveBeenCalledTimes(2);
  });

  it('throws ApiError without downloading when download fails or encounters a network error', async () => {
    const createUrlMock = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createUrlMock,
      revokeObjectURL: vi.fn(),
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Material not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(downloadMaterial('missing-id')).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      message: 'Material not found',
    });
    expect(createUrlMock).not.toHaveBeenCalled();

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      new TypeError('Network failure'),
    );
    await expect(downloadMaterial('mat-123')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      isNetworkError: true,
    });
  });
});
