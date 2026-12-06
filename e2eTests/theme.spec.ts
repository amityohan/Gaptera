import { expect, test } from '@playwright/test';
import {
  cleanupTestUsers,
  makeUniqueEmail,
  registerUserViaApi,
} from './helpers/testHelpers';

const LIGHT_BG = 'rgb(250, 247, 242)';
const DARK_BG = 'rgb(17, 19, 27)';

test.describe('Light and dark theme system', () => {
  const createdEmails: string[] = [];

  test.afterAll(async () => {
    await cleanupTestUsers(createdEmails);
  });

  test('switches between light and dark themes on /login', async ({ page }) => {
    await page.goto('/login');

    await expect(page.locator('body')).toHaveCSS('background-color', LIGHT_BG);

    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect(
      page.locator('meta[name="color-scheme"]'),
    ).toHaveAttribute('content', 'dark');
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_BG);

    await page.getByRole('button', { name: 'Switch to light theme' }).click();
    await expect(
      page.locator('meta[name="color-scheme"]'),
    ).toHaveAttribute('content', 'light dark');
    await expect(page.locator('body')).toHaveCSS('background-color', LIGHT_BG);
  });

  test('switches themes on /register and persists preference across navigation and reload', async ({
    page,
  }) => {
    await page.goto('/register');

    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_BG);

    await page.getByRole('link', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_BG);

    await page.reload();
    await expect(
      page.locator('meta[name="color-scheme"]'),
    ).toHaveAttribute('content', 'dark');
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_BG);
  });

  test('switches and persists themes on the authenticated dashboard', async ({
    page,
  }) => {
    const email = makeUniqueEmail('theme-dash');
    createdEmails.push(email);

    const regRes = await registerUserViaApi(page.request, {
      name: 'Theme Tester',
      email,
      password: 'StrongPassword123!',
    });
    expect(regRes.status()).toBe(201);

    await page.goto('/');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Welcome back, Theme' }),
    ).toBeVisible();
    await expect(page.locator('body')).toHaveCSS('background-color', LIGHT_BG);

    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_BG);

    await page.reload();
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_BG);
  });
});
