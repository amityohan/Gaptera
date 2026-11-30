import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const SCREENSHOT_DIR =
  'C:/Users/sam/.gemini/antigravity/brain/c0bd6053-4cb6-4e42-b963-b52bd87c2fed/scratch';
const TEST_EMAIL_PREFIX = 'e2e-pw-';
const TEST_EMAIL_DOMAIN = '@gaptera-test.example';
const REQUIRED_TEST_DB = 'gaptera_test';

test.describe('Gaptera end-to-end authentication flows', () => {
  test.afterAll(async () => {
    dotenv.config({ path: resolve(process.cwd(), 'server/.env') });
    const uri = process.env.MONGODB_TEST_URI || process.env.MONGODB_URI;
    if (!uri) return;

    await mongoose.connect(uri, {
      dbName: REQUIRED_TEST_DB,
      serverSelectionTimeoutMS: 10_000,
    });

    if (mongoose.connection.name === REQUIRED_TEST_DB) {
      await mongoose.connection.collection('users').deleteMany({
        email: { $regex: `^${TEST_EMAIL_PREFIX}.*${TEST_EMAIL_DOMAIN}$` },
      });
    }

    await mongoose.disconnect();
  });

  test('verifies login/register UI, themes, validation, registration, session persistence, redirect restore, and desktop/mobile logout', async ({
    page,
  }) => {
    const email = `${TEST_EMAIL_PREFIX}${Date.now()}${TEST_EMAIL_DOMAIN}`;
    const password = 'StrongPassword123!';

    // 1. Visiting "/" while logged out redirects to /login
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeVisible();

    // Verify light and dark themes on /login and capture screenshots
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/login-light.png`,
      fullPage: true,
    });
    const themeToggle = page.getByRole('button', {
      name: /switch to (dark|light) theme/i,
    });
    await themeToggle.click();
    await expect(
      page.locator('meta[name="color-scheme"]'),
    ).toHaveAttribute('content', /^(dark|light)$/);
    await expect(page.locator('body')).toHaveCSS(
      'background-color',
      'rgb(17, 19, 27)',
    );
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/login-dark.png`,
      fullPage: true,
    });
    // Revert back to default theme
    await page
      .getByRole('button', { name: /switch to (dark|light) theme/i })
      .click();

    // Submit invalid login form to verify client validation messages
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Email is required')).toBeVisible();
    await expect(page.getByText('Password is required')).toBeVisible();

    // 2. Navigate to /register and verify form + theme + validation
    await page.getByRole('link', { name: 'Create an account' }).click();
    await expect(page).toHaveURL(/\/register$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Create your account' }),
    ).toBeVisible();

    // Toggle theme on /register and back
    await page
      .getByRole('button', { name: /switch to (dark|light) theme/i })
      .click();
    await page
      .getByRole('button', { name: /switch to (dark|light) theme/i })
      .click();

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/register-page.png`,
      fullPage: true,
    });

    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Name is required')).toBeVisible();
    await expect(page.getByText('Email is required')).toBeVisible();
    await expect(page.getByText('Password is required')).toBeVisible();

    // 3. Register a real user and verify redirect to dashboard
    await page.getByLabel('Full name').fill('Ada Lovelace');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByLabel('Confirm password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Welcome back, Ada' }),
    ).toBeVisible();
    const header = page.getByRole('banner');
    await expect(header.getByText('Ada Lovelace')).toBeVisible();
    await expect(header.getByText('AL')).toBeVisible();

    // Confirm no JWT or password is stored in browser storage
    const storageDump = await page.evaluate(() => ({
      localKeys: Object.keys(window.localStorage),
      sessionKeys: Object.keys(window.sessionStorage),
      localValues: JSON.stringify(window.localStorage),
    }));
    expect(storageDump.sessionKeys).toHaveLength(0);
    expect(storageDump.localValues).not.toContain(password);
    expect(storageDump.localKeys.filter((k) => k !== 'color-scheme')).toHaveLength(0);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/dashboard-authenticated.png`,
      fullPage: true,
    });

    // 4. Refresh dashboard and confirm HttpOnly cookie restores session
    await page.reload();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Welcome back, Ada' }),
    ).toBeVisible();

    // 5. Desktop logout redirects to /login
    await header.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 6. Access protected route while logged out -> login -> restores /materials
    await page.goto('/materials');
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/materials$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'My Materials' }),
    ).toBeVisible();

    // 7. Mobile drawer logout
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    const drawer = page.getByRole('dialog', { name: 'Navigation menu' });
    await expect(drawer).toBeVisible();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/mobile-drawer.png`,
      fullPage: true,
    });
    await drawer.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
