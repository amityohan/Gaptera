import { expect, test } from '@playwright/test';
import {
  cleanupTestUsers,
  makeUniqueEmail,
  registerUserViaApi,
} from './helpers/testHelpers';

test.describe('Authentication flows', () => {
  const createdEmails: string[] = [];

  test.afterAll(async () => {
    await cleanupTestUsers(createdEmails);
  });

  test('redirects unauthenticated users from "/" to /login', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeVisible();
  });

  test('shows validation messages on invalid registration submission', async ({
    page,
  }) => {
    await page.goto('/register');

    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Name is required')).toBeVisible();
    await expect(page.getByText('Email is required')).toBeVisible();
    await expect(page.getByText('Password is required')).toBeVisible();
    await expect(
      page.getByText('Password confirmation is required'),
    ).toBeVisible();

    await page.getByLabel('Full name').fill('Ada Lovelace');
    await page.getByLabel('Email').fill(makeUniqueEmail('invalid-reg'));
    await page.getByLabel('Password', { exact: true }).fill('StrongPass123!');
    await page
      .getByLabel('Confirm password', { exact: true })
      .fill('Mismatch123!');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.getByText('Passwords do not match')).toBeVisible();
  });

  test('registers a new user, displays identity in dashboard, and avoids storing tokens in browser storage', async ({
    page,
  }) => {
    const email = makeUniqueEmail('auth-reg');
    const password = 'StrongPassword123!';
    createdEmails.push(email);

    await page.goto('/register');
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

    const storageDump = await page.evaluate(() => ({
      localKeys: Object.keys(window.localStorage),
      sessionKeys: Object.keys(window.sessionStorage),
      localValues: JSON.stringify(window.localStorage),
    }));
    expect(storageDump.sessionKeys).toHaveLength(0);
    expect(storageDump.localValues).not.toContain(password);
    expect(
      storageDump.localKeys.filter((k) => k !== 'color-scheme'),
    ).toHaveLength(0);
  });

  test('logs in with valid credentials and rejects invalid credentials', async ({
    page,
  }) => {
    const email = makeUniqueEmail('auth-login');
    const password = 'StrongPassword123!';
    createdEmails.push(email);

    const regRes = await registerUserViaApi(page.request, {
      name: 'Grace Hopper',
      email,
      password,
    });
    expect(regRes.status()).toBe(201);

    // Clear cookie set by API registration so we test logging in via the UI
    await page.context().clearCookies();
    await page.goto('/login');

    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('WrongPassword1!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Invalid email or password',
    );

    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Welcome back, Grace' }),
    ).toBeVisible();
  });

  test('persists authenticated session after refreshing the dashboard', async ({
    page,
  }) => {
    const email = makeUniqueEmail('auth-refresh');
    const password = 'StrongPassword123!';
    createdEmails.push(email);

    const regRes = await registerUserViaApi(page.request, {
      name: 'Alan Turing',
      email,
      password,
    });
    expect(regRes.status()).toBe(201);

    await page.goto('/');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Welcome back, Alan' }),
    ).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Welcome back, Alan' }),
    ).toBeVisible();
  });

  test('redirects protected route to /login and restores original route after login', async ({
    page,
  }) => {
    const email = makeUniqueEmail('auth-restore');
    const password = 'StrongPassword123!';
    createdEmails.push(email);

    const regRes = await registerUserViaApi(page.request, {
      name: 'Katherine Johnson',
      email,
      password,
    });
    expect(regRes.status()).toBe(201);
    await page.context().clearCookies();

    await page.goto('/materials');
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/materials$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'My Materials' }),
    ).toBeVisible();
  });

  test('logs out from desktop navigation and redirects to /login', async ({
    page,
  }) => {
    const email = makeUniqueEmail('auth-logout-desk');
    const password = 'StrongPassword123!';
    createdEmails.push(email);

    const regRes = await registerUserViaApi(page.request, {
      name: 'Margaret Hamilton',
      email,
      password,
    });
    expect(regRes.status()).toBe(201);

    await page.goto('/');
    await page
      .getByRole('banner')
      .getByRole('button', { name: 'Log out' })
      .click();

    await expect(page).toHaveURL(/\/login$/);
  });

  test('logs out from mobile navigation drawer and redirects to /login', async ({
    page,
  }) => {
    const email = makeUniqueEmail('auth-logout-mob');
    const password = 'StrongPassword123!';
    createdEmails.push(email);

    const regRes = await registerUserViaApi(page.request, {
      name: 'Tim Berners-Lee',
      email,
      password,
    });
    expect(regRes.status()).toBe(201);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    const drawer = page.getByRole('dialog', { name: 'Navigation menu' });
    await expect(drawer).toBeVisible();

    await drawer.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
