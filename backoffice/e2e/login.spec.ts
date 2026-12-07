import { expect, test } from '@playwright/test';

import { e2eCredentials, loginAsE2eUser } from './helpers/auth';

test.describe('1 · Log in', () => {
  // Unauthenticated project checks — don't reuse storage state for the form smoke.
  test.use({ storageState: { cookies: [], origins: [] } });

  test('login page renders email, password, and Sign In', async ({ page }) => {
    await page.goto('/authentication/login');
    await expect(page.getByRole('heading', { name: 'Welcome to Tapeya' })).toBeVisible();
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible();
  });

  test('signs in with e2e credentials', async ({ page }) => {
    test.skip(!e2eCredentials(), 'Set BACKOFFICE_E2E_EMAIL and BACKOFFICE_E2E_PASSWORD');
    await loginAsE2eUser(page);
    await expect(page).not.toHaveURL(/\/authentication\/login/);
  });
});
