import { expect, type Page } from '@playwright/test';

export function e2eCredentials(): { email: string; password: string } | null {
  const email = process.env['BACKOFFICE_E2E_EMAIL']?.trim();
  const password = process.env['BACKOFFICE_E2E_PASSWORD']?.trim();
  if (!email || !password) {
    return null;
  }
  return { email, password };
}

/**
 * Lands on login and signs in. Caller should skip when credentials are missing.
 * Waits for the submit button to enable — PrimeNG + reactive forms often lag behind
 * a raw `fill` (button stayed disabled in cold-start e2e runs).
 */
export async function loginAsE2eUser(page: Page): Promise<void> {
  const creds = e2eCredentials();
  if (!creds) {
    throw new Error('BACKOFFICE_E2E_EMAIL / BACKOFFICE_E2E_PASSWORD are required for authenticated e2e.');
  }

  await page.goto('/authentication/login');
  const email = page.getByLabel('Email');
  const password = page.getByLabel('Password');
  const signIn = page.getByRole('button', { name: 'Sign In' });

  await expect(email).toBeVisible();
  await email.fill(creds.email);
  await password.fill(creds.password);
  await expect(signIn).toBeEnabled({ timeout: 15_000 });

  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/v1/admin/login') && res.request().method() === 'POST',
      { timeout: 30_000 }
    ),
    signIn.click(),
  ]);

  await expect(page).not.toHaveURL(/\/authentication\/login/, { timeout: 30_000 });
}
