import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test';
import {
  API_BASE_URL,
  APP_ORIGIN,
  SAMPLE_PDF_BUFFER,
  cleanupTestUsers,
  makeUniqueEmail,
  registerUserViaApi,
} from './helpers/testHelpers';

test.describe('Materials API upload, retrieval, ownership, and deletion', () => {
  const createdEmails: string[] = [];
  let contextsToDispose: APIRequestContext[] = [];

  test.beforeEach(() => {
    contextsToDispose = [];
  });

  test.afterEach(async () => {
    for (const ctx of contextsToDispose) {
      await ctx.dispose();
    }
  });

  test.afterAll(async () => {
    await cleanupTestUsers(createdEmails);
  });

  async function createAuthenticatedUserContext(prefix: string) {
    const ctx = await playwrightRequest.newContext();
    contextsToDispose.push(ctx);

    const email = makeUniqueEmail(prefix);
    createdEmails.push(email);

    const regRes = await registerUserViaApi(ctx, {
      name: 'Material Tester',
      email,
      password: 'StrongPassword123!',
    });
    expect(regRes.status()).toBe(201);

    return { ctx, email };
  }

  test('uploads a PDF, lists/retrieves/downloads it, enforces owner-only access, and deletes it', async () => {
    const { ctx: ownerCtx } = await createAuthenticatedUserContext('mat-owner');
    const { ctx: otherCtx } = await createAuthenticatedUserContext('mat-other');

    // Upload valid PDF
    const uploadRes = await ownerCtx.post(`${API_BASE_URL}/materials`, {
      headers: { Origin: APP_ORIGIN },
      multipart: {
        file: {
          name: 'quantum-notes.pdf',
          mimeType: 'application/pdf',
          buffer: SAMPLE_PDF_BUFFER,
        },
      },
    });
    expect(uploadRes.status()).toBe(201);

    const uploadBody = await uploadRes.json();
    expect(uploadBody.material).toMatchObject({
      originalFileName: 'quantum-notes.pdf',
      mimeType: 'application/pdf',
      sizeBytes: SAMPLE_PDF_BUFFER.length,
      status: 'uploaded',
    });
    expect(uploadBody.material.id).toEqual(expect.any(String));
    expect(uploadBody.material.storageKey).toBeUndefined();
    expect(uploadBody.material.userId).toBeUndefined();

    const materialId = uploadBody.material.id as string;

    // Owner list returns only their material; other user list returns []
    const ownerListRes = await ownerCtx.get(`${API_BASE_URL}/materials`);
    expect(ownerListRes.status()).toBe(200);
    const ownerListBody = await ownerListRes.json();
    expect(ownerListBody.materials).toHaveLength(1);
    expect(ownerListBody.materials[0].id).toBe(materialId);

    const otherListRes = await otherCtx.get(`${API_BASE_URL}/materials`);
    expect(otherListRes.status()).toBe(200);
    expect((await otherListRes.json()).materials).toHaveLength(0);

    // Owner GET /:id
    const getRes = await ownerCtx.get(`${API_BASE_URL}/materials/${materialId}`);
    expect(getRes.status()).toBe(200);
    expect((await getRes.json()).material.originalFileName).toBe(
      'quantum-notes.pdf',
    );

    // Owner GET /:id/download returns exact original PDF bytes
    const downloadRes = await ownerCtx.get(
      `${API_BASE_URL}/materials/${materialId}/download`,
    );
    expect(downloadRes.status()).toBe(200);
    expect(downloadRes.headers()['content-type']).toContain('application/pdf');
    expect(downloadRes.headers()['x-content-type-options']).toBe('nosniff');
    expect(await downloadRes.body()).toEqual(SAMPLE_PDF_BUFFER);

    // Other user cannot view, download, or delete
    const otherGet = await otherCtx.get(
      `${API_BASE_URL}/materials/${materialId}`,
    );
    const otherDownload = await otherCtx.get(
      `${API_BASE_URL}/materials/${materialId}/download`,
    );
    const otherDelete = await otherCtx.delete(
      `${API_BASE_URL}/materials/${materialId}`,
      { headers: { Origin: APP_ORIGIN } },
    );
    expect(otherGet.status()).toBe(404);
    expect(otherDownload.status()).toBe(404);
    expect(otherDelete.status()).toBe(404);

    // Owner DELETE /:id removes material
    const deleteRes = await ownerCtx.delete(
      `${API_BASE_URL}/materials/${materialId}`,
      { headers: { Origin: APP_ORIGIN } },
    );
    expect(deleteRes.status()).toBe(200);
    expect(await deleteRes.json()).toEqual({ message: 'Material deleted' });

    const getAfterDelete = await ownerCtx.get(
      `${API_BASE_URL}/materials/${materialId}`,
    );
    expect(getAfterDelete.status()).toBe(404);
  });

  test('rejects invalid extensions, unsupported MIME types, and forged PDF signatures', async () => {
    const { ctx } = await createAuthenticatedUserContext('mat-invalid');

    const badExtRes = await ctx.post(`${API_BASE_URL}/materials`, {
      headers: { Origin: APP_ORIGIN },
      multipart: {
        file: {
          name: 'notes.txt',
          mimeType: 'application/pdf',
          buffer: SAMPLE_PDF_BUFFER,
        },
      },
    });
    expect(badExtRes.status()).toBe(400);

    const badMimeRes = await ctx.post(`${API_BASE_URL}/materials`, {
      headers: { Origin: APP_ORIGIN },
      multipart: {
        file: {
          name: 'notes.pdf',
          mimeType: 'text/plain',
          buffer: SAMPLE_PDF_BUFFER,
        },
      },
    });
    expect(badMimeRes.status()).toBe(400);

    const badSigRes = await ctx.post(`${API_BASE_URL}/materials`, {
      headers: { Origin: APP_ORIGIN },
      multipart: {
        file: {
          name: 'forged.pdf',
          mimeType: 'application/pdf',
          buffer: Buffer.from('NOT-A-REAL-PDF'),
        },
      },
    });
    expect(badSigRes.status()).toBe(400);
    expect(await badSigRes.json()).toEqual({
      error: 'File does not have a valid PDF signature',
    });
  });
});
