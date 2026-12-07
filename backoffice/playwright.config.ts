import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { defineConfig, devices } from '@playwright/test';

/** Load `backoffice/.env.e2e` into process.env without committing secrets. */
function loadE2eEnvFile(): void {
  const envPath = resolve(__dirname, '.env.e2e');
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadE2eEnvFile();

const baseURL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://127.0.0.1:4200';
if (/api\.tapeya\.com|https?:\/\/(www\.)?tapeya\.com(\/|$)/i.test(baseURL) || /production/i.test(baseURL)) {
  throw new Error(
    `PLAYWRIGHT_BASE_URL must not target production (${baseURL}). Use local ng serve or a staging/preview URL.`
  );
}

const storageState = resolve(__dirname, '.auth/e2e-user.json');
const hasCreds = !!(process.env['BACKOFFICE_E2E_EMAIL']?.trim() && process.env['BACKOFFICE_E2E_PASSWORD']?.trim());

/** Never serve the production environment for Playwright (blocks api.tapeya.com). */
const serveConfiguration = process.env['BACKOFFICE_E2E_CONFIGURATION']?.trim() || 'development';
if (serveConfiguration === 'production') {
  throw new Error(
    'BACKOFFICE_E2E_CONFIGURATION=production is forbidden. Use development (local API) or staging (dev-api.tapeya.com).'
  );
}

/**
 * Authenticated flows need BACKOFFICE_E2E_EMAIL + BACKOFFICE_E2E_PASSWORD and a live non-prod API.
 * Local: `.env.e2e` + development serve. CI: only when BACKOFFICE_E2E_ALLOW_STAGING=true (staging config).
 * CI prefers serving the already-built production output (`serve -s dist/...`) when present.
 */
const distBrowser = resolve(__dirname, 'dist/backoffice/browser');
const useBuiltDist = process.env['CI'] === 'true' && existsSync(distBrowser);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  workers: 1,
  reporter: process.env['CI'] ? [['github'], ['list']] : 'list',
  timeout: 60_000,
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: hasCreds
    ? [
        { name: 'setup', testMatch: /auth\.setup\.ts/ },
        {
          name: 'chromium',
          dependencies: ['setup'],
          testIgnore: /auth\.setup\.ts/,
          use: { ...devices['Desktop Chrome'], storageState },
        },
      ]
    : [
        {
          name: 'chromium',
          testIgnore: /auth\.setup\.ts/,
          use: { ...devices['Desktop Chrome'] },
        },
      ],
  webServer: process.env['PLAYWRIGHT_BASE_URL']
    ? undefined
    : {
        command: useBuiltDist
          ? `npx --yes serve -s "${distBrowser}" -l 4200`
          : `npx ng serve --configuration=${serveConfiguration} --host 127.0.0.1 --port 4200`,
        url: baseURL,
        reuseExistingServer: !process.env['CI'],
        timeout: 180_000,
      },
});
