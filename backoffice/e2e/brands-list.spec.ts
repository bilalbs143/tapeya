import { expect, test } from '@playwright/test';

import { e2eCredentials } from './helpers/auth';
import { listSearch, searchUntilRow } from './helpers/list';

test.describe('Brands list flows (pilot surface)', () => {
  test.beforeEach(() => {
    test.skip(!e2eCredentials(), 'Set BACKOFFICE_E2E_EMAIL and BACKOFFICE_E2E_PASSWORD');
  });

  test('2 · open brands list', async ({ page }) => {
    await page.goto('/shop-management/brands');
    await expect(page.getByRole('heading', { name: 'Brands' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Add Brand' })).toBeVisible();
  });

  test('3 · filter / search', async ({ page }) => {
    await page.goto('/shop-management/brands');
    await expect(page.getByRole('heading', { name: 'Brands' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Loading Brands')).toHaveCount(0, { timeout: 30_000 });

    const searchRequest = page.waitForRequest(
      (req) => req.url().includes('/shop/brands') && req.url().includes('filter%5Bsearch%5D=zzz-e2e-no-match'),
      { timeout: 15_000 }
    );
    await listSearch(page).fill('zzz-e2e-no-match');
    await searchRequest;

    await expect(page.getByText(/No brands match your filters/i)).toBeVisible({ timeout: 15_000 });
    // Header and empty-state both expose "Clear Search".
    await page.locator('app-page-header').getByRole('button', { name: 'Clear Search' }).click();
    await expect(listSearch(page)).toHaveValue('');
  });

  test('4 · open create dialog', async ({ page }) => {
    await page.goto('/shop-management/brands');
    await expect(page.getByRole('heading', { name: 'Brands' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Add Brand' }).click();
    await expect(page.getByRole('dialog', { name: 'Add Brand' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog', { name: 'Add Brand' })).toHaveCount(0);
  });

  test('5 · confirm delete prompt', async ({ page }) => {
    const name = `e2e-prompt-${Date.now()}`;

    await page.goto('/shop-management/brands');
    await expect(page.getByRole('heading', { name: 'Brands' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Loading Brands')).toHaveCount(0, { timeout: 30_000 });

    // Always have a row — don't skip when the list is empty.
    await page.getByRole('button', { name: 'Add Brand' }).click();
    const createDialog = page.getByRole('dialog', { name: 'Add Brand' });
    await createDialog.getByLabel('Name').fill(name);
    await createDialog.getByRole('button', { name: 'Add Brand' }).click();
    await expect(createDialog).toHaveCount(0, { timeout: 30_000 });

    const row = await searchUntilRow(page, name);
    await row.getByRole('button', { name: 'Delete Brand' }).click();
    await expect(page.getByRole('dialog', { name: 'Delete Brand?' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog', { name: 'Delete Brand?' })).toHaveCount(0);

    // Cleanup so we don't pollute the DB across runs.
    await row.getByRole('button', { name: 'Delete Brand' }).click();
    const deleteDialog = page.getByRole('dialog', { name: 'Delete Brand?' });
    await deleteDialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(deleteDialog).toHaveCount(0, { timeout: 30_000 });
    await expect(row).toHaveCount(0, { timeout: 30_000 });
  });

  test('7 · create → edit → delete round trip', async ({ page }) => {
    const stamp = Date.now();
    const name = `e2e-${stamp}`;
    const renamed = `e2e-${stamp}-edited`;

    await page.goto('/shop-management/brands');
    await expect(page.getByRole('heading', { name: 'Brands' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Loading Brands')).toHaveCount(0, { timeout: 30_000 });

    await page.getByRole('button', { name: 'Add Brand' }).click();
    const createDialog = page.getByRole('dialog', { name: 'Add Brand' });
    await expect(createDialog).toBeVisible();
    await createDialog.getByLabel('Name').fill(name);
    await createDialog.getByRole('button', { name: 'Add Brand' }).click();
    await expect(createDialog).toHaveCount(0, { timeout: 30_000 });

    // Wait for the filtered row, then act on that row only (not the unfiltered first row).
    const createdRow = await searchUntilRow(page, name);
    await createdRow.getByRole('button', { name: 'Edit Brand' }).click();
    const editDialog = page.getByRole('dialog', { name: 'Edit Brand' });
    await expect(editDialog).toBeVisible();
    await editDialog.getByLabel('Name').fill(renamed);
    await editDialog.getByRole('button', { name: 'Save Brand' }).click();
    await expect(editDialog).toHaveCount(0, { timeout: 30_000 });

    const editedRow = await searchUntilRow(page, renamed);
    await editedRow.getByRole('button', { name: 'Delete Brand' }).click();
    const deleteDialog = page.getByRole('dialog', { name: 'Delete Brand?' });
    await expect(deleteDialog).toBeVisible();
    const deleteResponsePromise = page.waitForResponse(
      (res) => res.request().method() === 'DELETE' && /\/shop\/brands\/\d+/.test(res.url()),
      { timeout: 15_000 }
    );
    await deleteDialog.getByRole('button', { name: 'Delete', exact: true }).click();
    let deleted;
    try {
      deleted = await deleteResponsePromise;
    } catch {
      throw new Error('No DELETE /shop/brands/:id request after confirming delete — accept() may not have run');
    }
    expect(deleted.ok(), `delete status ${deleted.status()} ${deleted.url()}`).toBeTruthy();
    await expect(deleteDialog).toHaveCount(0, { timeout: 30_000 });

    await expect(page.getByRole('row', { name: new RegExp(renamed) }).filter({ hasNot: page.getByRole('columnheader') })).toHaveCount(
      0,
      { timeout: 30_000 }
    );
    await listSearch(page).fill(renamed);
    await expect(page.getByText(/No brands match your filters/i)).toBeVisible({ timeout: 15_000 });
  });
});
