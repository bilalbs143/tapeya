import { expect, test } from '@playwright/test';

import { e2eCredentials } from './helpers/auth';

test.describe('6 · Match controller smoke', () => {
  test('loads match controller when BACKOFFICE_E2E_MATCH_ID is set', async ({ page }) => {
    test.skip(!e2eCredentials(), 'Set BACKOFFICE_E2E_EMAIL and BACKOFFICE_E2E_PASSWORD');
    const matchId = process.env['BACKOFFICE_E2E_MATCH_ID']?.trim();
    test.skip(!matchId, 'Set BACKOFFICE_E2E_MATCH_ID to a real match id');

    await page.goto(`/tournaments-management/match-controller/${matchId}`);
    await expect(page).not.toHaveURL(/\/authentication\/login/, { timeout: 30_000 });

    await expect(page.getByRole('heading', { name: 'Match Graphics Controller' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText(/Theme:/)).toBeVisible();

    // Prefer a stable catalog heading; fall back to any catalog action control.
    const catalogGroupTitle = page.locator('.catalog-group__title').first();
    if (await catalogGroupTitle.count()) {
      await expect(catalogGroupTitle).toBeVisible({ timeout: 30_000 });
    } else {
      await expect(page.locator('.catalog-group__actions app-ui-button').first()).toBeVisible({
        timeout: 30_000,
      });
    }
  });
});