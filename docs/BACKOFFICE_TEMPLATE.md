# Backoffice – Angular App

**backoffice/** is the Tapeya admin app: **Angular 22 · PrimeNG 22 · Tailwind CSS v4 · brand tokens**, with Tabler icons (explicit pick), ApexCharts, ngx-editor, and ngx-scrollbar. Material / Matero / ngx-toastr / angular-calendar / ngx-dropzone / ngx-pagination are **gone**.

**UI kit migration:** Material → **PrimeNG + Tailwind** is **complete** (Phases 0–8 + audits). Living tracker: [BACKOFFICE_PRIMENG_TAILWIND_MIGRATION.md](./BACKOFFICE_PRIMENG_TAILWIND_MIGRATION.md). Ignore archived [backoffice/docs/archive/TAILWIND_MIGRATION_PLAN.md](../backoffice/docs/archive/TAILWIND_MIGRATION_PLAN.md).

Visual contract (tokens, lists, dialogs): [backoffice/docs/BACKOFFICE_UX_AUDIT.md](../backoffice/docs/BACKOFFICE_UX_AUDIT.md) — stack is PrimeNG + Tailwind; historical Material findings are marked Fixed where shipped.

---

## 1. NPM packages (current)

PrimeNG (`primeng`, `@primeuix/themes`, `tailwindcss-primeui`), Angular CDK (layout / overlay for BreakpointObserver and PrimeNG peer), Tailwind v4, `angular-tabler-icons` (picked set only), `apexcharts` / `ng-apexcharts`, `ngx-editor`, `ngx-scrollbar`, `date-fns`, Laravel Echo / Pusher for Reverb. Prefer `shared/ui` adapters (`app-form-field`, `MessageService`, `app-ui-button`, …) over ad-hoc kit usage.

---

## 2. Backoffice: add your app

1. Add routes in **backoffice/src/app/app.routes.ts**.
2. Create pages under **backoffice/src/app/pages/** and lazy-load them.
3. Update **backoffice/src/app/layouts/full/shared/nav/sidebar-data.ts** for the menu (Tabler icon names registered in `tabler-icons.pick.ts`).
