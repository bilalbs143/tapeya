import { test as setup } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { e2eCredentials, loginAsE2eUser } from './helpers/auth';

const authFile = resolve(__dirname, '../.auth/e2e-user.json');

setup('authenticate', async ({ page }) => {
  setup.skip(!e2eCredentials(), 'Set BACKOFFICE_E2E_EMAIL and BACKOFFICE_E2E_PASSWORD');
  mkdirSync(dirname(authFile), { recursive: true });
  await loginAsE2eUser(page);
  await page.context().storageState({ path: authFile });
});
