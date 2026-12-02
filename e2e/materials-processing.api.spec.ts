import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
} from '@playwright/test';
import {
  API_BASE_URL,
  APP_ORIGIN,
  buildSimplePdf,
  cleanupTestUsers,
  makeUniqueEmail,
  registerUserViaApi,
} from './helpers/testHelpers';

test.describe('Materials processing and extracted pages API', () => {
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
      name: 'Processing E2E User',
      email,
      password: 'StrongPassword123!',
    });
    expect(regRes.status()).toBe(201);

    return { ctx, email };
  }

  async function uploadPdfMaterial(
    ctx: APIRequestContext,
    filename: string,
    buffer: Buffer,
  ): Promise<string> {
    const res = await ctx.post(`${API_BASE_URL}/materials`, {
      headers: { Origin: APP_ORIGIN },
      multipart: {
        file: {
          name: filename,
          mimeType: 'application/pdf',
          buffer,
        },
      },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    return body.material.id as string;
  }

  test('processes an uploaded multi-page PDF and serves ordered, paginated page text', async () => {
    const { ctx } = await createAuthenticatedUserContext('proc-multi');
    const pdfBuffer = buildSimplePdf([
      'Page 1: Active Recall\nTest your understanding early.',
      'Page 2: Feynman Technique\nExplain concepts in plain language.',
      'Page 3: Memory Palace\nAnchor vivid visual cues.',
    ]);

    const materialId = await uploadPdfMaterial(
      ctx,
      'learning-strategies.pdf',
      pdfBuffer,
    );

    const processRes = await ctx.post(
      `${API_BASE_URL}/materials/${materialId}/process`,
      { headers: { Origin: APP_ORIGIN } },
    );
    expect(processRes.status()).toBe(200);

    const processBody = await processRes.json();
    expect(processBody.material).toMatchObject({
      id: materialId,
      status: 'ready',
      pageCount: 3,
      pagesWithText: 3,
      hasExtractableText: true,
      processingErrorCode: null,
    });
    expect(processBody.material.characterCount).toBeGreaterThan(0);
    expect(typeof processBody.material.extractedAt).toBe('string');

    // Page 1 (limit=2)
    const pagesFirstRes = await ctx.get(
      `${API_BASE_URL}/materials/${materialId}/pages?page=1&limit=2`,
    );
    expect(pagesFirstRes.status()).toBe(200);
    const pagesFirstBody = await pagesFirstRes.json();
    expect(pagesFirstBody.pagination).toEqual({
      page: 1,
      limit: 2,
      totalItems: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });
    expect(pagesFirstBody.pages.map((p: { pageNumber: number }) => p.pageNumber)).toEqual([
      1,
      2,
    ]);
    expect(pagesFirstBody.pages[0].text).toContain('Page 1: Active Recall');
    expect(pagesFirstBody.pages[1].text).toContain('Page 2: Feynman Technique');

    // Page 2 (limit=2)
    const pagesSecondRes = await ctx.get(
      `${API_BASE_URL}/materials/${materialId}/pages?page=2&limit=2`,
    );
    expect(pagesSecondRes.status()).toBe(200);
    const pagesSecondBody = await pagesSecondRes.json();
    expect(pagesSecondBody.pagination).toEqual({
      page: 2,
      limit: 2,
      totalItems: 3,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });
    expect(pagesSecondBody.pages).toHaveLength(1);
    expect(pagesSecondBody.pages[0].pageNumber).toBe(3);
    expect(pagesSecondBody.pages[0].text).toContain('Page 3: Memory Palace');
  });

  test('handles a valid PDF with no extractable text without failing', async () => {
    const { ctx } = await createAuthenticatedUserContext('proc-empty');
    const blankPdf = buildSimplePdf(['', '']);

    const materialId = await uploadPdfMaterial(ctx, 'scanned-doc.pdf', blankPdf);

    const processRes = await ctx.post(
      `${API_BASE_URL}/materials/${materialId}/process`,
      { headers: { Origin: APP_ORIGIN } },
    );
    expect(processRes.status()).toBe(200);
    const processBody = await processRes.json();
    expect(processBody.material).toMatchObject({
      id: materialId,
      status: 'ready',
      pageCount: 2,
      pagesWithText: 0,
      characterCount: 0,
      hasExtractableText: false,
      processingErrorCode: null,
    });

    const pagesRes = await ctx.get(
      `${API_BASE_URL}/materials/${materialId}/pages`,
    );
    expect(pagesRes.status()).toBe(200);
    const pagesBody = await pagesRes.json();
    expect(pagesBody.pages).toEqual([
      { pageNumber: 1, text: '', characterCount: 0 },
      { pageNumber: 2, text: '', characterCount: 0 },
    ]);
  });

  test('prevents another user from processing or reading extracted pages', async () => {
    const { ctx: ownerCtx } = await createAuthenticatedUserContext('proc-sec-own');
    const { ctx: otherCtx } = await createAuthenticatedUserContext('proc-sec-oth');

    const materialId = await uploadPdfMaterial(
      ownerCtx,
      'private-notes.pdf',
      buildSimplePdf(['Confidential study notes']),
    );

    const unauthProc = await otherCtx.post(
      `${API_BASE_URL}/materials/${materialId}/process`,
      { headers: { Origin: APP_ORIGIN } },
    );
    expect(unauthProc.status()).toBe(404);

    const ownerProc = await ownerCtx.post(
      `${API_BASE_URL}/materials/${materialId}/process`,
      { headers: { Origin: APP_ORIGIN } },
    );
    expect(ownerProc.status()).toBe(200);

    const unauthPages = await otherCtx.get(
      `${API_BASE_URL}/materials/${materialId}/pages`,
    );
    expect(unauthPages.status()).toBe(404);
  });

  test('deletes a processed material so extracted pages are no longer accessible', async () => {
    const { ctx } = await createAuthenticatedUserContext('proc-del');
    const materialId = await uploadPdfMaterial(
      ctx,
      'ephemeral.pdf',
      buildSimplePdf(['Page 1 ephemeral', 'Page 2 ephemeral']),
    );

    const processRes = await ctx.post(
      `${API_BASE_URL}/materials/${materialId}/process`,
      { headers: { Origin: APP_ORIGIN } },
    );
    expect(processRes.status()).toBe(200);

    const beforeDeletePages = await ctx.get(
      `${API_BASE_URL}/materials/${materialId}/pages`,
    );
    expect(beforeDeletePages.status()).toBe(200);

    const deleteRes = await ctx.delete(
      `${API_BASE_URL}/materials/${materialId}`,
      { headers: { Origin: APP_ORIGIN } },
    );
    expect(deleteRes.status()).toBe(200);

    const afterDeleteMaterial = await ctx.get(
      `${API_BASE_URL}/materials/${materialId}`,
    );
    const afterDeletePages = await ctx.get(
      `${API_BASE_URL}/materials/${materialId}/pages`,
    );
    expect(afterDeleteMaterial.status()).toBe(404);
    expect(afterDeletePages.status()).toBe(404);
  });
});
