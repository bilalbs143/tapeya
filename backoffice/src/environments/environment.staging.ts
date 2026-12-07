const apiBaseUrl = 'https://dev-api.tapeya.com/api';
const apiOrigin = new URL(apiBaseUrl);
const useTls = apiOrigin.protocol === 'https:';

/**
 * Staging backoffice build (`npm run build:staging`).
 * Points at the shared staging/dev API — same hosts as `app` `build:staging`.
 */
export const environment = {
  production: true,
  /**
   * PrimeUI / PrimeNG 22 license key (community or commercial).
   * Same key as development until rotated — see environment.development.ts.
   */
  primeUiLicense:
    'eyJpZCI6IjExNGViOGI2LTdkZDctNGFmMS05MDM1LTBjMjA1YzRhYTNhNyIsInByb2R1Y3QiOiJwcmltZXVpIiwidGllciI6ImNvbW11bml0eSIsInR5cGUiOiJkZXYiLCJpYXQiOjE3OTY1ODY3OTcsImV4cCI6MTgyODEyMjc5N30.chpXJ0FX7ywgQ_CZUCgOQDrIIKzJpGqV11VNV9FXuZXRHHiiJApod1ZyMK0coWNBj4aOd6Efi1fl7scTNjpSAg',
  apiBaseUrl,
  /** Consumer app origin (interest forms, etc.). Signed graphics URLs come from the API graphics frontend URL setting. */
  appUrl: 'https://dev.tapeya.com',
  reverb: {
    enabled: true,
    /**
     * Must equal `REVERB_APP_KEY` in `api/.env` for THIS environment's API.
     * If that key is ever rotated away from the shared default, update it here too —
     * this is a static Angular build-time value, not read from a runtime env var.
     */
    appKey: 'local-reverb-key',
    wsHost: apiOrigin.hostname,
    wsPort: useTls ? 443 : 80,
    wssPort: useTls ? 443 : 80,
    scheme: useTls ? ('https' as const) : ('http' as const),
  },
} as const;
