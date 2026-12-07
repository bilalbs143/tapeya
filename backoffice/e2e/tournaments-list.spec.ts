import { expect, test } from '@playwright/test';

import { e2eCredentials } from './helpers/auth';
import { listSearch } from './helpers/list';

test.describe('Tournaments list flows (tournaments wave)', () => {
  test.beforeEach(() => {
    test.skip(!e2eCredentials(), 'Set BACKOFFICE_E2E_EMAIL and BACKOFFICE_E2E_PASSWORD');
  });

  test('open tournaments list', async ({ page }) => {
    await page.goto('/tournaments-management/tournaments');
    await expect(page.getByRole('heading', { name: 'Tournaments' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Add Tournament' })).toBeVisible();
  });

  test('filter / search', async ({ page }) => {
    await page.goto('/tournaments-management/tournaments');
    await expect(page.getByRole('heading', { name: 'Tournaments' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Loading Tournaments')).toHaveCount(0, { timeout: 30_000 });

    const searchResponse = page.waitForResponse(
      (res) =>
        res.request().method() === 'GET' &&
        res.url().includes('/tournaments') &&
        res.url().includes('filter%5Bsearch%5D=zzz-e2e-no-match') &&
        res.ok(),
      { timeout: 15_000 }
    );
    await listSearch(page).fill('zzz-e2e-no-match');
    const filtered = await searchResponse;
    const body = (await filtered.json()) as { data?: unknown[]; meta?: { total?: number } };
    expect(body.meta?.total ?? body.data?.length ?? -1).toBe(0);

    await expect(page.getByText(/No tournaments match your filters/i)).toBeVisible({ timeout: 15_000 });
    await page.locator('app-page-header').getByRole('button', { name: 'Clear Search' }).click();
    await expect(listSearch(page)).toHaveValue('');
  });

  test('open create dialog', async ({ page }) => {
    await page.goto('/tournaments-management/tournaments');
    await expect(page.getByRole('heading', { name: 'Tournaments' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Add Tournament' }).click();
    await expect(page.getByRole('dialog', { name: 'Add Tournament' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog', { name: 'Add Tournament' })).toHaveCount(0);
  });
});
