import { expect, type Locator, type Page } from '@playwright/test';

/** Filter-bar search — not the sidebar nav search (`Search Navigation`). */
export function listSearch(page: Page): Locator {
  return page.getByRole('searchbox', { name: 'Search', exact: true });
}

/**
 * Fill the list search and wait until a matching data row is the only match.
 * Scopes later row actions so we don't click Edit/Delete on an unfiltered first row
 * during the debounce window.
 */
export async function searchUntilRow(page: Page, name: string): Promise<Locator> {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const row = page.getByRole('row', { name: new RegExp(escaped) }).filter({
    hasNot: page.getByRole('columnheader'),
  });

  const searchRequest = page.waitForRequest(
    (req) =>
      req.method() === 'GET' &&
      req.url().includes('/shop/brands') &&
      (req.url().includes(`filter%5Bsearch%5D=${encodeURIComponent(name)}`) ||
        req.url().includes(`filter[search]=${encodeURIComponent(name)}`)),
    { timeout: 15_000 }
  );
  await listSearch(page).fill(name);
  await searchRequest;
  await expect(row).toHaveCount(1, { timeout: 15_000 });
  return row;
}
