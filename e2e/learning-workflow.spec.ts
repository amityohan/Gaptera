import { expect, test } from '@playwright/test';
import {
  API_BASE_URL,
  APP_ORIGIN,
  buildSimplePdf,
  cleanupTestUsers,
  makeUniqueEmail,
  persistDeterministicEvaluationInTestDb,
  registerUserViaApi,
  seedStructuredMaterialInTestDb,
} from './helpers/testHelpers';

test.describe('Phase 6B Feynman Learning Workflow E2E', () => {
  const createdEmails: string[] = [];

  test.afterAll(async () => {
    await cleanupTestUsers(createdEmails);
  });

  test('authenticates, selects learning scope, submits explanation, inspects deterministic evaluation, and reopens from session history', async ({
    page,
  }) => {
    // 1. Authenticate a fresh test user
    const email = makeUniqueEmail('learning-e2e');
    createdEmails.push(email);
    const regRes = await registerUserViaApi(page.request, {
      name: 'Feynman Learner',
      email,
      password: 'StrongPassword123!',
    });
    expect(regRes.status()).toBe(201);
    const regBody = await regRes.json();
    const userId = regBody.user.id as string;

    // 2. Upload, extract, and seed structured v1 material in gaptera_test
    const pdf = buildSimplePdf([
      'Page 1: Active recall strengthens memory retrieval pathways through self-testing.',
      'Page 2: Spacing effect distributes study over time, interleaving mixes problem types, and the Feynman technique exposes gaps.',
    ]);
    const uploadRes = await page.request.post(`${API_BASE_URL}/materials`, {
      headers: { Origin: APP_ORIGIN },
      multipart: {
        file: {
          name: 'feynman-learning-guide.pdf',
          mimeType: 'application/pdf',
          buffer: pdf,
        },
      },
    });
    expect(uploadRes.status()).toBe(201);
    const materialId = (await uploadRes.json()).material.id as string;

    const processRes = await page.request.post(
      `${API_BASE_URL}/materials/${materialId}/process`,
      { headers: { Origin: APP_ORIGIN } },
    );
    expect(processRes.status()).toBe(200);

    await seedStructuredMaterialInTestDb({ materialId, userId });

    // 3. Open structured material & select learning scope
    await page.goto(`/materials/${materialId}`);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'feynman-learning-guide.pdf',
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Feynman Active Learning' }),
    ).toBeVisible();
    await expect(
      page.getByRole('radio', { name: /Memory Retrieval/i }),
    ).toBeVisible();

    // 4. Start a real learning session (hits real POST /api/materials/:id/learning-sessions)
    await page.getByRole('button', { name: 'Start Learning' }).click();
    await expect(page).toHaveURL(/\/learn\/session\/[a-f0-9]{24}$/);
    const sessionId = page.url().split('/').pop()!;

    await expect(
      page.getByText(/Explain the topic "Memory Retrieval"/i),
    ).toBeVisible();

    // 5. Intercept ONLY submit to persist deterministic evaluation in gaptera_test (zero live Gemini calls)
    await page.route(
      `**/api/learning-sessions/${sessionId}/submit`,
      async (route) => {
        const payload = route.request().postDataJSON() as {
          explanation: string;
        };
        const completedSession = await persistDeterministicEvaluationInTestDb({
          sessionId,
          explanationText: payload.explanation,
        });
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            evaluationStatus: 'completed',
            session: completedSession,
          }),
        });
      },
    );

    // Enter and submit explanation
    const editor = page.getByLabel('Your Explanation');
    await editor.fill(
      'Active recall means testing yourself from memory instead of rereading notes, which strengthens retrieval pathways. Spacing out study sessions also helps retention.',
    );
    await page.getByRole('button', { name: 'Submit Explanation' }).click();

    // 6. Inspect deterministic evaluation, all 4 gap statuses, and feedback
    await expect(page.getByTestId('overall-score')).toHaveText('68%');
    await expect(page.getByText('Covered (1)')).toBeVisible();
    await expect(page.getByText('Partial (1)')).toBeVisible();
    await expect(page.getByText('Incorrect (1)')).toBeVisible();
    await expect(page.getByText('Missing (1)')).toBeVisible();
    await expect(
      page.getByText('Explained Active Recall clearly in your own words.'),
    ).toBeVisible();

    // 7. Return to material and reopen persisted evaluation from Learning Session History
    await page.getByRole('link', { name: 'Review Material' }).click();
    await expect(page).toHaveURL(new RegExp(`/materials/${materialId}$`));

    await expect(
      page.getByRole('heading', { level: 2, name: 'Learning Session History' }),
    ).toBeVisible();
    await expect(page.getByText('68%')).toBeVisible();

    await page.getByRole('link', { name: 'View Evaluation' }).click();
    await expect(page).toHaveURL(new RegExp(`/learn/session/${sessionId}$`));
    await expect(page.getByTestId('overall-score')).toHaveText('68%');
  });
});
