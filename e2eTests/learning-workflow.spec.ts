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

test.describe('Phase 7 Complete Active Learning Workflow E2E', () => {
  const createdEmails: string[] = [];

  test.afterAll(async () => {
    await cleanupTestUsers(createdEmails);
  });

  test('walks through structuring overview, content explorer, voice/typed Feynman session, evaluation, persistent progress, and weak-concept practice', async ({
    page,
  }) => {
    // 1. Authenticate
    const email = makeUniqueEmail('phase7-e2e');
    createdEmails.push(email);
    const regRes = await registerUserViaApi(page.request, {
      name: 'Active Learner',
      email,
      password: 'StrongPassword123!',
    });
    expect(regRes.status()).toBe(201);
    const userId = (await regRes.json()).user.id as string;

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

    // 3. Open structured material -> Overview shows AI Structuring Ready + tabs
    await page.goto(`/materials/${materialId}`);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'feynman-learning-guide.pdf',
      }),
    ).toBeVisible();
    await expect(
      page.getByText(/Structured learning content ready \(v1\)/i),
    ).toBeVisible();

    // 4. Explore Content tab -> inspect topic/concept hierarchy
    await page.getByRole('tab', { name: 'Explore Content' }).click();
    await expect(
      page.getByRole('navigation', { name: 'Structured content hierarchy' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Active Recall' }),
    ).toBeVisible();

    // 5. Learn & Sessions tab -> select full topic and start a Feynman session
    await page.getByRole('tab', { name: 'Learn & Sessions' }).click();
    await expect(
      page.getByRole('radio', { name: /Memory Retrieval/i }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Start Learning' }).click();
    await expect(page).toHaveURL(/\/learn\/session\/[a-f0-9]{24}$/);
    const sessionId1 = page.url().split('/').pop()!;

    // 6. Verify Speak explanation toggle & typed fallback work cleanly
    await page.getByRole('button', { name: /Speak explanation/i }).click();
    await page.getByRole('button', { name: /Type explanation/i }).click();

    // Intercept submit to persist deterministic evaluation in gaptera_test (zero live Gemini calls)
    await page.route('**/api/learning-sessions/*/submit', async (route) => {
      const urlParts = route.request().url().split('/');
      const sid = urlParts[urlParts.length - 2];
      const payload = route.request().postDataJSON() as { explanation: string };
      const completedSession = await persistDeterministicEvaluationInTestDb({
        sessionId: sid,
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
    });

    await page
      .getByLabel('Your Explanation')
      .fill(
        'Active recall means testing yourself from memory instead of rereading notes, which strengthens retrieval pathways.',
      );
    await page.getByRole('button', { name: 'Submit Explanation' }).click();

    // 7. Inspect evaluation results
    await expect(page.getByTestId('overall-score')).toHaveText('68%');
    await expect(page.getByText('Covered (1)')).toBeVisible();
    await expect(page.getByText('Incorrect (1)')).toBeVisible();

    // 8. Return to material -> open Progress & Gaps tab -> see persistent progress & weak concept recommendations
    await page.getByRole('link', { name: 'Review Material' }).click();
    await expect(page).toHaveURL(new RegExp(`/materials/${materialId}$`));

    await page.getByRole('tab', { name: 'Progress & Gaps' }).click();
    await expect(
      page.getByRole('heading', {
        level: 2,
        name: 'Learning Progress & Knowledge Gaps',
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', {
        level: 3,
        name: 'Recommended Concepts to Practice Next',
      }),
    ).toBeVisible();
    await expect(page.getByText('4 / 4 concepts')).toBeVisible();

    // 9. Select a weak concept ("Interleaving", prioritized first as Incorrect) and complete a second session
    const firstPracticeBtn = page
      .getByRole('button', { name: 'Practice' })
      .first();
    await firstPracticeBtn.click();
    await expect(page).toHaveURL(/\/learn\/session\/[a-f0-9]{24}$/);
    const sessionId2 = page.url().split('/').pop()!;
    expect(sessionId2).not.toBe(sessionId1);

    await page
      .getByLabel('Your Explanation')
      .fill(
        'Interleaving mixes related problem types during a study session so you practice choosing the right strategy.',
      );
    await page.getByRole('button', { name: 'Submit Explanation' }).click();
    await expect(page.getByTestId('overall-score')).toHaveText('68%');

    // 10. Return to Progress & Gaps and confirm updated session count (2 completed sessions)
    await page.getByRole('link', { name: 'Review Material' }).click();
    await page.getByRole('tab', { name: 'Progress & Gaps' }).click();
    await expect(page.getByText('2 completed sessions')).toBeVisible();
  });
});
