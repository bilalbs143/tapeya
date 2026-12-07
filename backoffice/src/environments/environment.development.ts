export const environment = {
  production: false,
  /**
   * PrimeUI / PrimeNG 22 license key (community or commercial).
   * Verified offline in the browser — not a server secret; still keep it here
   * rather than inlining in `app.config.ts`. Renew community keys annually.
   */
  primeUiLicense:
    'eyJpZCI6IjExNGViOGI2LTdkZDctNGFmMS05MDM1LTBjMjA1YzRhYTNhNyIsInByb2R1Y3QiOiJwcmltZXVpIiwidGllciI6ImNvbW11bml0eSIsInR5cGUiOiJkZXYiLCJpYXQiOjE3OTY1ODY3OTcsImV4cCI6MTgyODEyMjc5N30.chpXJ0FX7ywgQ_CZUCgOQDrIIKzJpGqV11VNV9FXuZXRHHiiJApod1ZyMK0coWNBj4aOd6Efi1fl7scTNjpSAg',
  /**
   * Base URL for the Laravel API in local/dev.
   * Assuming the Laravel API runs on http://localhost:8000 with the /api prefix.
   */
  apiBaseUrl: 'http://127.0.0.1:8000/api',
  /** Consumer app origin (interest forms, etc.). Signed graphics URLs come from the API graphics frontend URL setting. */
  appUrl: 'http://localhost:5173',
  /**
   * Laravel Reverb (must match api/.env REVERB_*). Set enabled false to skip Echo.
   */
  reverb: {
    enabled: true,
    /**
     * Must equal `REVERB_APP_KEY` in `api/.env` for THIS environment's API.
     * If that key is ever rotated away from the shared dev default, update it here too —
     * this is a static Angular build-time value, not read from a runtime env var, so a
     * rotation requires a code change + rebuild of this file specifically.
     */
    appKey: 'local-reverb-key',
    wsHost: '127.0.0.1',
    wsPort: 8080,
    wssPort: 8080,
    scheme: 'http' as 'http' | 'https',
  },
} as const;
