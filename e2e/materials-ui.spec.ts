import { expect, test, type Page } from '@playwright/test';
import {
  API_BASE_URL,
  APP_ORIGIN,
  buildSimplePdf,
  cleanupTestUsers,
  makeUniqueEmail,
  registerUserViaApi,
} from './helpers/testHelpers';

test.describe('Materials UI end-to-end workflows', () => {
  const createdEmails: string[] = [];

  test.afterAll(async () => {
    await cleanupTestUsers(createdEmails);
  });

  async function registerAndAuthenticatePage(page: Page, prefix: string) {
    const email = makeUniqueEmail(prefix);
    createdEmails.push(email);

    const regRes = await registerUserViaApi(page.request, {
      name: 'Materials UI Tester',
      email,
      password: 'StrongPassword123!',
    });
    expect(regRes.status()).toBe(201);
    return email;
  }

  async function uploadPdfViaApi(
    page: Page,
    filename: string,
    buffer: Buffer,
  ): Promise<Record<string, unknown> & { id: string }> {
    const res = await page.request.post(`${API_BASE_URL}/materials`, {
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
    return body.material as Record<string, unknown> & { id: string };
  }

  test('Workflow A & B: renders empty library, rejects invalid upload, uploads valid PDF without auto-extraction, and navigates to details and back', async ({
    page,
  }) => {
    await registerAndAuthenticatePage(page, 'mat-ui-upload');

    await page.goto('/materials');
    await expect(
      page.getByRole('heading', { level: 1, name: 'My Materials' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', {
        level: 2,
        name: 'Your study library is empty',
      }),
    ).toBeVisible();

    // Open Upload Material dialog
    await page.getByRole('button', { name: 'Upload Material' }).click();
    const dialog = page.getByRole('dialog', { name: 'Upload Study PDF' });
    await expect(dialog).toBeVisible();

    // Attempt invalid non-PDF upload
    const fileInput = dialog.getByLabel('Select PDF file');
    await fileInput.setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('plain text file'),
    });
    await expect(dialog.getByRole('alert')).toContainText('Only .pdf files');
    await expect(
      dialog.getByRole('button', { name: 'Upload PDF' }),
    ).toBeDisabled();

    // Upload valid deterministic PDF
    const validPdf = buildSimplePdf(['Active recall builds durable memory.']);
    await fileInput.setInputFiles({
      name: 'active-recall-intro.pdf',
      mimeType: 'application/pdf',
      buffer: validPdf,
    });
    await expect(dialog.getByText('active-recall-intro.pdf')).toBeVisible();

    await dialog.getByRole('button', { name: 'Upload PDF' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('status')).toContainText(
      'Uploaded "active-recall-intro.pdf" to your study library.',
    );

    // Card appears in uploaded state without automatic extraction
    await expect(page.getByText('1 material')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'active-recall-intro.pdf' }),
    ).toBeVisible();
    await expect(page.getByText('Uploaded', { exact: true })).toBeVisible();

    // Select material -> opens /materials/:id without triggering extraction
    await page
      .getByRole('link', { name: 'active-recall-intro.pdf', exact: true })
      .click();
    await expect(page).toHaveURL(/\/materials\/[0-9a-f]+$/i);
    await expect(
      page.getByRole('heading', { level: 1, name: 'active-recall-intro.pdf' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Extract Text' }),
    ).toBeVisible();

    // Return to library
    await page.getByRole('link', { name: 'Back to My Materials' }).click();
    await expect(page).toHaveURL(/\/materials$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'My Materials' }),
    ).toBeVisible();
  });

  test('Workflow C: confirms deletion, preserves material on cancel, and deletes persistently on confirm', async ({
    page,
  }) => {
    await registerAndAuthenticatePage(page, 'mat-ui-delete');
    await uploadPdfViaApi(
      page,
      'delete-check.pdf',
      buildSimplePdf(['Document to test deletion workflow.']),
    );

    await page.goto('/materials');
    await expect(
      page.getByRole('heading', { level: 2, name: 'delete-check.pdf' }),
    ).toBeVisible();

    // Open delete confirmation dialog and cancel
    await page
      .getByRole('button', { name: 'Delete delete-check.pdf' })
      .click();
    const deleteDialog = page.getByRole('dialog', { name: 'Delete material?' });
    await expect(deleteDialog).toBeVisible();
    await expect(deleteDialog).toContainText('delete-check.pdf');

    await deleteDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(deleteDialog).toBeHidden();
    await expect(
      page.getByRole('heading', { level: 2, name: 'delete-check.pdf' }),
    ).toBeVisible();

    // Re-open and confirm deletion
    await page
      .getByRole('button', { name: 'Delete delete-check.pdf' })
      .click();
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole('button', { name: 'Delete Material' }).click();
    await expect(deleteDialog).toBeHidden();

    await expect(page.getByRole('status')).toContainText(
      'Deleted "delete-check.pdf".',
    );
    await expect(
      page.getByRole('heading', {
        level: 2,
        name: 'Your study library is empty',
      }),
    ).toBeVisible();

    // Confirm deletion persists across reload
    await page.reload();
    await expect(
      page.getByRole('heading', {
        level: 2,
        name: 'Your study library is empty',
      }),
    ).toBeVisible();
  });

  test('Workflow D: triggers explicit multi-page extraction and navigates extracted pages with boundary controls', async ({
    page,
  }) => {
    await registerAndAuthenticatePage(page, 'mat-ui-extract');
    const multiPagePdf = buildSimplePdf([
      'Chapter 1: Spaced Repetition',
      '',
      'Chapter 3: Memory Palace Landmarks',
    ]);
    const uploaded = await uploadPdfViaApi(
      page,
      'spaced-repetition.pdf',
      multiPagePdf,
    );

    await page.goto(`/materials/${uploaded.id}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'spaced-repetition.pdf' }),
    ).toBeVisible();
    await expect(page.getByText('Uploaded', { exact: true }).first()).toBeVisible();

    const extractButton = page.getByRole('button', { name: 'Extract Text' });
    await expect(extractButton).toBeVisible();
    await extractButton.click();

    await expect(
      page.getByRole('heading', { level: 2, name: 'Extracted Study Reader' }),
    ).toBeVisible();
    await expect(page.getByText('Ready', { exact: true })).toBeVisible();
    await expect(page.getByText('3 pages', { exact: true })).toBeVisible();
    await expect(page.getByText('2 of 3 pages with text')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Extract Text' }),
    ).toBeHidden();

    // Page 1 content & boundaries
    await expect(page.getByText('Chapter 1: Spaced Repetition')).toBeVisible();
    const prevBtn = page.getByRole('button', { name: 'Previous' });
    const nextBtn = page.getByRole('button', { name: 'Next' });
    await expect(prevBtn).toBeDisabled();
    await expect(nextBtn).toBeEnabled();

    // Page 2 (blank page preserved)
    await nextBtn.click();
    await expect(page.getByText('Page 2 has no extractable text')).toBeVisible();
    await expect(prevBtn).toBeEnabled();
    await expect(nextBtn).toBeEnabled();

    // Page 3 content & boundary
    await nextBtn.click();
    await expect(
      page.getByText('Chapter 3: Memory Palace Landmarks'),
    ).toBeVisible();
    await expect(prevBtn).toBeEnabled();
    await expect(nextBtn).toBeDisabled();

    // Navigate back to Page 2
    await prevBtn.click();
    await expect(page.getByText('Page 2 has no extractable text')).toBeVisible();
  });

  test('Workflow E: shows real extraction failure for corrupt PDFs and recovers via Retry Extraction after a transient failure', async ({
    page,
  }) => {
    await registerAndAuthenticatePage(page, 'mat-ui-retry');

    // 1) Real corrupt PDF processing failure on backend
    const corrupt = await uploadPdfViaApi(
      page,
      'broken.pdf',
      Buffer.from('%PDF-1.4\ncorrupt-payload-without-xref'),
    );
    await page.goto(`/materials/${corrupt.id}`);
    await page.getByRole('button', { name: 'Extract Text' }).click();

    await expect(page.getByText('Failed', { exact: true })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText(
      'appears to be corrupt or not a valid PDF',
    );
    await expect(
      page.getByRole('button', { name: 'Retry Extraction' }),
    ).toBeVisible();

    // 2) Simulated transient failure on first attempt, followed by real backend retry
    const recoverable = await uploadPdfViaApi(
      page,
      'recoverable-notes.pdf',
      buildSimplePdf(['Page 1 recovered text after retry']),
    );
    let interceptedFirstAttempt = false;
    await page.route(
      `${API_BASE_URL}/materials/${recoverable.id}/process`,
      async (route) => {
        if (!interceptedFirstAttempt) {
          interceptedFirstAttempt = true;
          await route.fulfill({
            status: 504,
            contentType: 'application/json',
            body: JSON.stringify({
              error: 'PDF processing timed out',
              code: 'PROCESSING_TIMEOUT',
              material: {
                ...recoverable,
                status: 'failed',
                processingErrorCode: 'PROCESSING_TIMEOUT',
              },
            }),
          });
          return;
        }
        await route.continue();
      },
    );

    await page.goto(`/materials/${recoverable.id}`);
    await page.getByRole('button', { name: 'Extract Text' }).click();

    await expect(page.getByRole('alert')).toContainText(
      'Text extraction took too long. You can try processing again.',
    );

    const retryButton = page.getByRole('button', { name: 'Retry Extraction' });
    await expect(retryButton).toBeVisible();
    await retryButton.click();

    await expect(page.getByText('Ready', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Extracted Study Reader' }),
    ).toBeVisible();
    await expect(
      page.getByText('Page 1 recovered text after retry'),
    ).toBeVisible();
  });
});
