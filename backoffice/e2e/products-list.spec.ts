import { expect, test } from '@playwright/test';

import { e2eCredentials } from './helpers/auth';
import { listSearch } from './helpers/list';

test.describe('Products list flows (shop wave)', () => {
  test.beforeEach(() => {
    test.skip(!e2eCredentials(), 'Set BACKOFFICE_E2E_EMAIL and BACKOFFICE_E2E_PASSWORD');
  });

  test('open products list', async ({ page }) => {
    await page.goto('/shop-management/products');
    await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Add Product' })).toBeVisible();
  });

  test('filter / search', async ({ page }) => {
    await page.goto('/shop-management/products');
    await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible({ timeout: 30_000 });

    const searchRequest = page.waitForRequest(
      (req) => req.url().includes('/shop/products') && req.url().includes('filter%5Bsearch%5D=zzz-e2e-no-match'),
      { timeout: 15_000 }
    );
    await listSearch(page).fill('zzz-e2e-no-match');
    await searchRequest;

    await expect(page.getByText(/No products match your filters/i)).toBeVisible({ timeout: 15_000 });
    // Header and empty-state both expose "Clear Search".
    await page.locator('app-page-header').getByRole('button', { name: 'Clear Search' }).click();
    await expect(listSearch(page)).toHaveValue('');
  });

  test('open create dialog with discount schedule fields', async ({ page }) => {
    await page.goto('/shop-management/products');
    await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Add Product' }).click();

    const dialog = page.getByRole('dialog', { name: 'Add Product' });
    await expect(dialog).toBeVisible();

    // PrimeNG select/datepicker expose both the host and an inner control; prefer role.
    await expect(dialog.getByRole('combobox', { name: 'Discount Type' })).toBeVisible();
    await expect(dialog.getByRole('combobox', { name: 'Discount Start' })).toBeVisible();
    await expect(dialog.getByRole('combobox', { name: 'Discount End' })).toBeVisible();

    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
  });
});
