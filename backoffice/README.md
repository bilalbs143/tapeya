# Tapeya Backoffice

Angular **22** admin app for Tapeya. UI kit migration: Material → PrimeNG + Tailwind — see [docs/BACKOFFICE_PRIMENG_TAILWIND_MIGRATION.md](../docs/BACKOFFICE_PRIMENG_TAILWIND_MIGRATION.md).

## Setup

```bash
npm install
npm start
```

- **Dev:** http://localhost:4200
- **Build:** `npm run build` → `dist/backoffice/`

### Local API (Laravel `artisan serve`)

If list pages feel sequentially slow, raise PHP workers so parallel admin API calls are not single-threaded:

```bash
PHP_CLI_SERVER_WORKERS=4 php artisan serve
```

## Add your app

1. Add routes in `src/app/app.routes.ts`.
2. Create pages under `src/app/pages/` and lazy-load them.
3. Update sidebar nav data under `src/app/layouts/full/shared/nav/`.

## Icons

Tabler icons are an **explicit pick** in `src/app/icon/tabler-icons.pick.ts`. Add any new `<i-tabler name="…">` export there — do not reintroduce `pick(TablerIcons)` of the full barrel.

## E2E (Playwright)

```bash
cp .env.e2e.example .env.e2e   # gitignored; fill email/password
npm run test:e2e
```

Login-page smoke always runs. Authenticated flows (brands list / filter / dialog / delete prompt / match controller) need:

- `BACKOFFICE_E2E_EMAIL`
- `BACKOFFICE_E2E_PASSWORD`
- optional `BACKOFFICE_E2E_MATCH_ID`
- API at `http://127.0.0.1:8000` (see `environment.development.ts`)

`playwright.config.ts` loads `.env.e2e` automatically and serves **development** (or **staging**) — never production/`api.tapeya.com`. CI authenticated flows require `BACKOFFICE_E2E_ALLOW_STAGING=true` plus email/password secrets. Local seed admin: `api/database/seeders/AdminUserSeeder.php`.
