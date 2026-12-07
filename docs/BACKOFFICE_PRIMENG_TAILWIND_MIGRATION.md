# Backoffice: Angular Material → PrimeNG + Tailwind Migration

**Status:** Post-migration — Phase 8 visual hardening Done (border flash, rowTrackBy, surface cards, table header, theme FOUC)  
**Decision:** Keep **PrimeNG + Tailwind**, migrate screen-by-screen through **shared adapters**.  
**Rejected alternative:** NG-ZORRO — second full design system; fights Tailwind.  
**Scope:** `backoffice/` only.  
**Supersedes:** [backoffice/docs/archive/TAILWIND_MIGRATION_PLAN.md](../backoffice/docs/archive/TAILWIND_MIGRATION_PLAN.md) (template leftover; do not follow).

### Bundle baselines (production)

| Checkpoint | Initial raw | Transfer (est.) | Notes |
|---|---|---|---|
| **Pre-migration** (`96af6b5`) | **4.01 MB** | ~578 KB | Angular 21 + Material + full Tabler pick + template deps |
| After Phase 0 | **1.70 MB** | ~323 KB | Icons + dead pkgs; warn @1.6 / err @2.0 |
| After Phase 1 | **1.93 MB** | ~365 KB | PrimeNG theme in main; coexistence tax until Material leaves |
| After Phase 2 | **2.33 MB** | ~428 KB | Dialog + toast + paginator on PrimeNG; Material still in main |
| After Phase 4.1 (partial) | **2.27 MB** | ~422 KB | CSS shell (no mat-sidenav); header menus still Material |
| After Phase 4 header menus | **2.24 MB** | ~417 KB | Notification/profile panels Tailwind; no mat-menu/badge in shell |
| After Phase 4.2 (no eager Material) | **1.72 MB** | ~346 KB | Material only on lazy unmigrated routes; under warn budget again |
| After Phase 7 (Material gone) | **1.43 MB** | ~298 KB | Under warn budget; CDK kept for BreakpointObserver / overlay |
| After Phase 8 (list UX) | **1.43 MB** | ~298 KB | Composable + skeleton/error/empty; no meaningful startup Δ |
| After Phase 0 audit fixes | **1.40 MB** | ~289 KB | Lint restored; missing icons; lockfile tracked; unused deps removed |
| After Phase 1 audit fixes | **1.40 MB** | ~290 KB | License + preset + form-field; kitchen-sink removed |
| After Phase 3 pilot + audit | **~1.40 MB** | ~290 KB | Brands/categories on `injectListPage`; no meaningful startup Δ (pilot is lazy) |
| After Phase 4 audit | **1.40 MB** | ~290 KB | Sign-out/remember/a11y/TitleStrategy/Tabler shell; Iconify script gone |
| After Phase 7 audit | **1.40 MB** | ~290 KB | Dead MDC/mat CSS gone; stub SCSS folded; vs pre-migration **−2.61 MB** |
| Budget | warn 1500 KB / error 1700 KB | | Met (Phase 4 tighten; reconfirmed Phase 7) |

**Related docs:**

- [backoffice/docs/BACKOFFICE_UX_AUDIT.md](../backoffice/docs/BACKOFFICE_UX_AUDIT.md) — visual contract
- [backoffice/docs/list-pages-filter-search-strategy.md](../backoffice/docs/list-pages-filter-search-strategy.md) — list/filter contracts
- [docs/FORM_LAYOUT_STANDARDS.md](./FORM_LAYOUT_STANDARDS.md)
- [docs/BACKOFFICE_TEMPLATE.md](./BACKOFFICE_TEMPLATE.md)

---

## 0. Goals, non-goals, success criteria

### Goals

1. Upgrade to **Angular 22**, then install **PrimeNG 22** (current line — avoid PrimeNG 21 LTS paid path).
2. Remove `@angular/material` and Material-facing usage from the backoffice.
3. Keep admin workflows identical: list → filter → sort → paginate → create/edit dialog → confirm → toast.
4. Own the look via tokens + Tailwind; PrimeNG owns interactive behavior.
5. Cut startup bundle hard in Phase 0 (icons, dead packages, budgets) — most speed lands **before** UI conversion.
6. Ship incrementally with Material and PrimeNG coexisting until the last page + shell are converted.

### Non-goals

- Rewriting the backoffice in React / matching `client/` pixel-for-pixel.
- Redesigning IA, routes, or API contracts.
- Big-bang cutover in one PR.
- Switching off `zone.js` in this migration (signals + OnPush prepare for it; do not flip zoneless here).

### Definition of done

- [x] Angular **22** + PrimeNG **22** on develop/production.
- [x] Zero imports from `@angular/material/*` in `backoffice/src` (CDK kept: layout / overlay / portal).
- [x] `MaterialModule` deleted; `@angular/material` gone from `package.json`.
- [x] Design tokens no longer reference `--mat-sys-*` (map to `--accent` / `--n-*` / status).
- [x] All list pages, dialogs, shell, auth, dashboards, match-controller on PrimeNG + Tailwind.
- [x] Startup budget enforced (~1.5–2 MB warning/error — see §8); baseline vs final recorded (**1.43 MB**).
- [x] Tabler icons: explicit pick of used names only (not `pick(TablerIcons)` full dump).
- [x] Playwright smoke suite green locally with `.env.e2e`; CI login smoke only unless `BACKOFFICE_E2E_ALLOW_STAGING=true` (never production API).
- [x] Living tracker (§10) UX audit leftovers owned or closed (Phase 8 list UX Done).

---

## 1. Current state (verified against `backoffice/` + npm)

### Stack today

| Layer | Reality |
|---|---|
| Framework | Angular **22.3** (`package.json`) |
| UI kit | **PrimeNG 22** + Tailwind v4 + `shared/ui` adapters — `@angular/material` removed |
| Dead deps | Removed in Phase 0 (`@ng-matero/extensions`, toastr, owl, calendar, …) |
| Layout | CSS minisidebar shell; no Material |
| Styling | Tailwind **v4** (`globals.css` `@theme`) → brand tokens in `styles/theme.css` |
| Icons | Explicit `TABLER_ICONS_PICK` (~71) |
| Dates | `date-contract.ts` helpers; PrimeNG datepicker where used |
| Feedback | `MessageService` → `p-toast` + DynamicDialog |
| Bundle budgets | warn 1.5 MB / err 1.7 MB — **initial 1.43 MB after Phase 7** |
| Tests | Playwright `e2e/` + CI; unit coverage still thin |

### Counts (verified)

| Metric | Count | Notes |
|---|---|---|
| TS files importing `@angular/material` | **95** | Canonical Material touch count |
| Of those using `MaterialModule` | **85** | Barrel re-export pattern |
| Union with `MaterialModule`-only edge cases | ~105 | Prefer the **95** figure in planning |
| HTML templates with `mat-*` | ~98 | |
| Dialogs injecting `MatDialogRef` / `MAT_DIALOG_DATA` | **43** | Highest-leverage facade target |
| Files using `MatTableDataSource` | **33** | Array holder only; sort already server-side via `SortReloadBinder` |

### Not everything goes through `MessageService`

**Direct `MatSnackBar`** (5 dialogs — clipboard copy toasts):

- `live-stream-manage-dialog`
- `create-youtube-stream-key-dialog`
- `edit-youtube-stream-key-dialog`
- `match-controller/live-stream-dialog`
- `match-controller/controller-settings-dialog`

**Direct `MatDialog.open`** (bypass `MessageService`):

- `avatar-uploader` → crop dialog
- `push-notifications` → send dialog
- `match-controller-dashboard` → caption / settings / live-stream dialogs

Phase 2 must route **all** of these through the shared APIs or the “stable MessageService” claim is false.

### Dead packages (never imported in `src`; remove in Phase 0)

| Package | Also ships CSS in every build? |
|---|---|
| `@ng-matero/extensions` | no |
| `ngx-toastr` | **yes** — `angular.json` styles |
| `ngx-owl-carousel-o` | **yes** — owl carousel + theme CSS |
| `angular-calendar` | **yes** — calendar CSS |
| `angular-draggable-droppable` | (calendar peer) |
| `angular-resizable-element` | (calendar peer) |
| `ngx-pagination` | no |
| `ng2-search-filter` | no |
| `ngx-dropzone` | no |
| `chance` | no |
| `socket.io-client` | no (Echo/Pusher path is separate — confirm before delete if anything dynamic-imports it) |

### Real bundle / startup problems (not side notes)

1. **`app.config.ts` eagerly** `importProvidersFrom(..., MaterialModule, TablerIconsModule.pick(TablerIcons), ...)`.
2. **`icon.module.ts` repeats** the full Tabler pick.
3. Templates use on the order of **~70 icon names** — picking only those is the single biggest JS win (~1 day).
4. **12 MB budgets** hide regressions; set real budgets after baseline.
5. Shell stays on Material until converted → **page waves barely shrink startup** until shell moves. Convert shell **right after the pilot**.

### Enums

`EnumsService` already caches after the first successful response (`cached` field). Still missing: **in-flight singleflight** (`shareReplay({ bufferSize: 1, refCount: false })` or equivalent) so concurrent callers before the first response don’t double-fetch. Keep that in Phase 0.

---

## 2. Blocker: PrimeNG version vs Angular

| Fact | Implication |
|---|---|
| Backoffice is on **Angular 21** | Cannot install current PrimeNG without a peer mismatch |
| Latest PrimeNG (**22.x**, e.g. 22.1.6) requires **Angular ^22.1** | Must upgrade Angular first |
| Older PrimeNG majors move to **`-lts` npm tags** | LTS line is (as understood) a **paid** licence path — do **not** pin PrimeNG 21 for this migration |

### Chosen path (mandatory)

**Phase 0 includes Angular 21 → 22**, then install **PrimeNG 22** (current line).  
Do **not** start page UI migration on PrimeNG 21 LTS.

### Theme packages (correct names)

| Use | Do not use |
|---|---|
| `@primeuix/themes` | `@primeng/themes` (**deprecated** on npm) |
| `tailwindcss-primeui` (PrimeNG ↔ Tailwind token bridge) | Hand-rolled `::ng-deep` theme fighting |
| `definePreset(Aura, { ... })` mapping to our `--n-*` / `--r-*` | Per-component visual tuning |

---

## 3. Target architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Pages (feature)                                            │
│  - signals for rows / loading / filters                     │
│  - OnPush                                                   │
│  - app-* shared components only (no raw mat-* / p-* in page)│
└──────────────────────────┬──────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────┐
│  Shared UI adapters (our API)                               │
│  DIALOG_REF / DIALOG_DATA, MessageService,                  │
│  app-dialog-wrapper, app-form-field, app-search-filter-bar, │
│  app-paginator, app-ui-button, …                            │
└──────────────────────────┬──────────────────────────────────┘
                           │
          ┌────────────────┴────────────────┐
          ▼                                 ▼
┌─────────────────────┐          ┌──────────────────────────┐
│  PrimeNG 22         │          │  Tailwind v4 + tokens    │
│  + @primeuix/themes │          │  + tailwindcss-primeui   │
│  + cssLayer         │          │  layer order (see §6.1)  │
└─────────────────────┘          └──────────────────────────┘
```

### Principles

1. **Adapter first.** Pages import `app-*` / `MessageService` / `DIALOG_*` — not kit types.
2. **Tokens own look; PrimeNG owns behavior.** One Aura-based preset → our CSS variables. `darkModeSelector` matches the existing dark-mode switch.
3. **One toast API, one dialog opener.** After Phase 2, no direct snackbar/dialog kit calls in features.
4. **DIALOG facade before toast swap.** Mechanically move 43 dialogs onto `DIALOG_REF` / `DIALOG_DATA` while Material still backs the facade; later kit swap touches only the facade.
5. **Shell early.** After pilot, convert shell so startup stops paying for Material.
6. **No second design system.** No NG-ZORRO / Bootstrap / Quasar.
7. **Preserve UX audit standards.** Dialog width tiers, page-header, status-chip, filter order, type scale.

---

## 4. Component mapping (Material → PrimeNG)

| Concern | Material today | PrimeNG target | Notes |
|---|---|---|---|
| App shell | `mat-sidenav` / `mat-toolbar` | Tailwind shell (prefer) or `p-drawer` | Convert **right after pilot** |
| Buttons | `mat-button` / icon button | `p-button` via `app-ui-button` | |
| Form field | `mat-form-field` + hint/error | **`app-form-field`** (label + control + error from shared validation map) | Errors on **touched or submitted** (Material parity); PrimeNG does not do this alone |
| Text / textarea | `matInput` | `pInputText` / `pTextarea` | |
| Select | `mat-select` | `p-select` / `MultiSelect` | |
| Checkbox / radio / toggle | mat-* | `p-checkbox` / `p-radiobutton` / `p-toggleswitch` | |
| Date | `mat-datepicker` + native adapter | `p-datepicker` | **UTC vs local decision locked in Phase 0/1** — see §7 Dates |
| Autocomplete / chips | mat-autocomplete + chips | `p-autocomplete` / chips | Brand partners, interest campaigns |
| Table | `mat-table` + `MatTableDataSource` | `p-table` | `rows = signal<T[]>([])` — DataSource is only an array holder today |
| Sort | `matSort` + `SortReloadBinder` | `p-table` `onSort` → same binder / server params | Keep server-side sort |
| Paginator | `PageEvent` via `app-paginator` | PrimeNG paginator inside `app-paginator` | Stable external paging API |
| Dialog | `MatDialog` / `MAT_DIALOG_DATA` / `MatDialogRef` | Facade → DynamicDialog (or equiv.) | **43 inject sites** |
| Toast | `MatSnackBar` (+ 5 direct) | `p-toast` via `MessageService` only | |
| Tabs / menu / tooltip | mat-* | `p-tabs` / menu / `pTooltip` or Tailwind router tabs | |
| Card / divider | mat-card / mat-divider | Tailwind surfaces / `border-t` | |
| Status | ad-hoc / chip | `app-status-chip` | Keep |

### Shared UI folder

```
shared/ui/
  dialog/
    dialog.tokens.ts       # DIALOG_REF, DIALOG_DATA
    dialog.service.ts      # open + widthSize; backs MessageService
  form/
    form-field.component.ts
    validation-messages.ts # shared map
  table/                   # optional app-data-table later
```

Evolve existing: `MessageService`, `dialog-wrapper`, `prompt-dialog`, `ui-button`, `submit-button`, `paginator`, `search-filter-bar`, `table-wrapper`.

---

## 5. Best approach (strangler + adapters)

```
Phase 0  Angular 22 + dead-code/perf (icons, packages, budgets, enums, eslint, dates decision)
Phase 1  PrimeNG 22 + @primeuix/themes + tailwindcss-primeui + CSS layers (kitchen-sink later removed)
Phase 2  DIALOG facade first → funnel all opens/toasts → then swap shared chrome to PrimeNG
Phase 3  Pilot (brands/categories) + Playwright gate
Phase 4  Shell + auth (+ dashboards as needed)   ← early, for bundle
Phase 5  Remaining page waves
Phase 6  Match controller (own PR)
Phase 7  Remove Material + token purge
Phase 8  UX audit leftovers / harden
```

### Coexistence rules

1. New pages/dialogs use adapters only — no new `MaterialModule` imports.
2. Converted folders: zero `@angular/material` / `MaterialModule`.
3. Never nest `mat-dialog` content inside `p-dialog` (or the reverse).
4. After Phase 2: no direct `MatSnackBar` / `MatDialog` in features.
5. Each wave updates §10 tracker (owner, PR, status, bundle delta) and keeps Playwright green.

### Page conversion recipe (from the brands/categories pilot)

For each list page + its dialogs:

1. Dialogs use `injectDialogData()` / `injectDialogRef()` (PrimeNG DynamicDialog via `MessageService`).
2. List chrome via `injectListPage({ entityPlural, defaultFilters, defaultSort, toFilterParams, load })` — owns paging/sort/filters, `switchMap` cancellation, empty copy, delete confirm + last-row page step-back.
3. `ChangeDetectionStrategy.OnPush`; expose controller signals in the template (`rows()`, `sortState()`, `emptyCopy()`, …).
4. Table: `p-table` + server sort through `onSort` → controller (no `SortReloadBinder`).
5. Paginator: `app-paginator` + `onPaginationChange`.
6. Filters: `app-search-filter-bar` / `app-form-field` (labels → `aria-labelledby` for selects).
7. Form dialogs: `app-form-field` + validation map; on save error keep the dialog open and `applyServerValidationErrors` for 422; `isSubmitting` as a `signal`.
8. Toasts: `errorInterceptor` handles non-422 failures (skips 422 — fields own that); services may toast success on create/update/delete.
9. Playwright: assert `getByRole('dialog', { name })`, filter query params / empty state, and one create→edit→delete round trip when credentials exist.
10. Update §10 row: status, PR, bundle change. Light/dark: smoke the list + one dialog manually (screenshots optional).

---

## 6. Phased plan (detailed)

### Phase 0 — Angular 22 + performance cleanup (do first)

| Step | Work | Why |
|---|---|---|
| 0.1 | **Upgrade Angular 21 → 22** (CLI, core, CDK, Material peer temporarily, build, eslint) | Unblocks PrimeNG 22; avoids paid LTS |
| 0.2 | **Explicit Tabler icon pick** (~70 used names); remove full `pick(TablerIcons)` from `app.config.ts` and `icon.module.ts` | Largest JS win; ~1 day |
| 0.3 | **Delete unused packages** listed in §1 + remove their `angular.json` styles (toastr, owl, calendar) | Dead weight every build |
| 0.4 | Delete `@ng-matero/extensions` now | Unused; was wrongly deferred to “Phase 5” |
| 0.5 | Enums: add **in-flight** `shareReplay` / singleflight on top of existing cache | Stops concurrent double-fetch |
| 0.6 | Record **bundle baseline** (startup + lazy); then set budgets ≈ **1.5–2 MB** startup (warning ~80% of error). Lower after each wave | 12 MB budget is useless |
| 0.7 | Document local API workers (`PHP_CLI_SERVER_WORKERS`) for `artisan serve` | Dev-only slowness |
| 0.8 | ESLint `no-restricted-imports` for `@angular/material/*` on **new** folders (`shared/ui/**` day one); expand as waves complete | Freeze Material creep |
| 0.9 | **Date contract decision** (UTC vs local for API payloads) + unit tests for the helper — before any `p-datepicker` | Schedule bugs |
| 0.10 | Archive confirmation: old Tailwind plan lives under `backoffice/docs/archive/` only | Avoid contradictory instructions |

**Exit criteria:** App on Angular 22; icons trimmed; dead packages/CSS gone; baseline + real budgets; enums singleflight; date contract written; eslint guard on `shared/ui`.

---

### Phase 1 — PrimeNG 22 foundation

| Step | Work |
|---|---|
| 1.1 | Add `primeng@22`, `@primeuix/themes`, `tailwindcss-primeui`, peers |
| 1.2 | **CSS layer order** (Tailwind v4 + PrimeNG), e.g. `@layer theme, base, primeng, components, utilities;` — enable PrimeNG `cssLayer` so utilities win without `!important` |
| 1.3 | One preset: `definePreset(Aura, { ... })` → `--n-*`, `--r-*`, status colors; `darkModeSelector` = existing dark switch |
| 1.4 | Providers in `app.config.ts`; root `p-toast` host |
| 1.5 | ~~Kitchen-sink `/dev/ui-kit`~~ — **removed** (not needed post-migration) |
| 1.6 | Standalone PrimeNG imports only — no mega module |
| 1.7 | Stub `shared/ui` + `DIALOG_REF` / `DIALOG_DATA` tokens (Material-backed temporarily) |

**Exit criteria:** Layers correct; no deprecated `@primeng/themes`; kitchen-sink removed after migration.

---

### Phase 2 — Shared adapters (DIALOG facade first)

| Order | Work |
|---|---|
| **2.1** | Introduce `DIALOG_REF` / `DIALOG_DATA`; migrate all **43** dialog inject sites mechanically (still Material behind facade) |
| **2.2** | Route **all** dialog opens through `MessageService.openDialog` (or dialog service): avatar-uploader, push-notifications, match-controller-dashboard |
| **2.3** | Route **all** toasts through `MessageService` (fix 5 direct `MatSnackBar` clipboard callers) |
| 2.4 | Swap facade internals: Material dialog → PrimeNG DynamicDialog (call sites unchanged) |
| 2.5 | Swap toast internals: `MatSnackBar` → `p-toast` |
| 2.6 | `DialogWrapper` / `PromptDialog` on PrimeNG + Tailwind header |
| 2.7 | `app-ui-button` / `submit-button` |
| 2.8 | `app-form-field` + shared validation-message map (touched ∥ submitted) |
| 2.9 | `app-paginator`, `app-search-filter-bar`, table-wrapper / skeleton |
| 2.10 | File upload / avatar crop on facade |

**Exit criteria:** Zero feature-level `MatDialog` / `MatSnackBar` injects; pilot page can drop Material imports; Playwright can target dialog flows via stable selectors.

---

### Phase 3 — Pilot + test safety net

| Step | Work |
|---|---|
| 3.1 | **Playwright** suite (~6 flows) **before** broader waves: login; open a list; filter; open+save dialog; confirm delete; match-controller smoke. Run in CI every wave |
| 3.2 | Convert **Brands** + **Categories** (list + dialogs) fully off Material |
| 3.3 | Recipe gotchas written back into §5; screenshots light/dark |
| 3.4 | Record bundle delta on §10 |

**Exit criteria:** Pilot production-safe; CI Playwright green; conversion recipe proven.

---

### Phase 4 — Shell + auth (early — bundle critical)

Do this **immediately after the pilot**, not last.

| Step | Work |
|---|---|
| 4.1 | Rebuild vertical sidebar + header in Tailwind (drop eager Material sidenav/toolbar) |
| 4.2 | Stop eager `MaterialModule` in `app.config.ts` (remaining Material only where unmigrated lazy routes still need it — prefer per-route until gone) |
| 4.3 | Auth pages off Material fields |
| 4.4 | Breadcrumbs / nav-item |
| 4.5 | Dashboards: replace `mat-card` with Tailwind surfaces; keep ApexCharts |
| 4.6 | Lower bundle budget again after measured drop |

**Exit criteria:** Startup no longer pulls full Material for chrome; measurable bundle drop vs Phase 0 baseline.

---

### Phase 5 — Remaining page waves

| Wave | Module | Notes |
|---|---|---|
| 5.1 | Shop remainder (products, vendors, orders) | |
| 5.2 | Users + players | |
| 5.3 | Content + engagement + notifications + support | Includes push-notifications (already on MessageService opens) |
| 5.4 | Ads + live streams | Includes YouTube key dialogs (toast funnel done in 2.3) |
| 5.5 | Tournaments lists/detail (not match controller) | |

Per-wave: §10 update, Playwright green, dark-mode smoke, budget check.

---

### Phase 6 — Match controller (own PR)

Custom SCSS, live state, graphics URLs, former direct dialog/snackbar sites. Extra QA; do not bundle with list waves.

**Phase 6 audit (match-controller):**

- Fullscreen uses `document.documentElement` (not `#fullscreenHost`); `isFullscreen` tracks any `document.fullscreenElement`; SCSS via `html:fullscreen .match-controller-host`.
- Stale Reverb/HTTP commands ignored when `command_id` &lt; current `active_command_id` / `active_command.id` (missing/0 allowed); shared helper prepends `recent_commands` on HTTP success and `.match.graphic.activated`.
- In-flight graphic sends tracked in a `Set` (`signal`); per-action / per-pick keys; send errors rely on HTTP interceptor (no duplicate `httpError` toast).
- Batsman/bowler pick options memoized; rebuilt after `loadAll`, `sessionContextRefresh$`, and innings/context changes from Reverb.
- Clipboard copy in stream/settings dialogs: `writeText` `.catch`, error toast, `execCommand` fallback when an input ref is available.
- `app-ui-button`: `block` + `selected` (on-air) inputs; catalog buttons use them instead of `::ng-deep` / `catalog-group__btn--on-air`.
- `listenMatchGraphics` cleanup: `stopListening` only (channel stays joined for other listeners).
- Playwright match-controller smoke: heading, Theme line, catalog control, not on login URL.

---

### Phase 7 — Hard remove Material

| Step | Work |
|---|---|
| 7.1 | `rg "@angular/material\|MaterialModule\|mat-" backoffice/src` empty |
| 7.2 | Remove `@angular/material` from `package.json`; slim CDK to what remains required |
| 7.3 | Delete `material.module.ts`, Material override SCSS, `--mat-sys-*` |
| 7.4 | Expand eslint ban to all of `src` |
| 7.5 | Update template + UX audit stack lines; final bundle vs baseline |

**Phase 7 audit:** Dead `.mdc-*` / `.mat-*` CSS removed; unused `OVERLAY_DEFAULT_CONFIG` dropped; `ComponentType` → `Type<T>`; stub theme/auth SCSS folded into `theme.css`; docs rewritten for PrimeNG; pre-migration baseline **4.01 MB** at `96af6b5` recorded; budget remains warn **1500** / err **1700** KB.

---

### Phase 8 — Hardening

UX audit leftovers on the new kit: list-page composable (if still useful), skeletons, list-error, richer empties, sticky table height token, card-gap consistency.

**Visual hardening (2026-12-07 audit → Done):**
- Default `border-color: var(--color-border)` in `@layer base` + pause transitions on `NavigationStart`/`End` (reuse `theme-swap-in-progress`).
- Shared `trackByRowId` bound on all 36 `p-table` templates (`row.id`; PrimeNG 22 `rowTrackBy` is an InputSignal).
- `.app-surface-card` / `__body` base CSS; removed `cardWithShadow`.
- Preset + CSS: datatable header → `--table-header` / 36px (matches skeleton).
- Idle `app-primeng-style-preload` after login; early theme script in `index.html`.
- Dead classes: `dialog-form`, `field-group-*`, `dialog-actions__*`; `border-default-border` → `border-border`; `--control-h: 36px`; dialog radius `--r-lg`.

---

## 7. Best practices (including gaps the first draft missed)

### Theme

- One `definePreset(Aura, { ... })` bound to `--n-*`, `--r-*`, status tokens.
- `darkModeSelector` matches the app’s existing dark-mode attribute/class.
- Do **not** tune per component; fix the preset or shared layer once.

### CSS layers (Phase 1)

```css
@layer theme, base, primeng, components, utilities;
```

Enable PrimeNG’s `cssLayer` so its rules land in `primeng` and Tailwind `utilities` win cleanly.

### Forms

- Build **`app-form-field`**: label + projected control + error text from a **shared validation-message map**.
- Show errors when control is **touched or form submitted** (Material parity). PrimeNG will not invent this.

### Dates

- Today: `provideNativeDateAdapter`, `en-CA`, display YYYY-MM-DD.
- **Decide before `p-datepicker`:** API payloads UTC vs local calendar date.
- Central helper + unit tests; all schedule/campaign dialogs use it.
- This is the usual source of “off-by-one-day” production bugs.

### Signals + OnPush

- Each converted page: `rows`, `loading`, filters as **signals**; **OnPush**.
- Good prep for zoneless later — **do not** disable zone.js in this migration.

### Tables

- `MatTableDataSource` → `rows = signal<T[]>([])`.
- Keep `SortReloadBinder` / server sort; do not reintroduce client-side sort habits.

### Toasts / dialogs

- After Phase 2: **only** `MessageService` (and dialog facade) for feedback and modal open.
- Clipboard “copied” toasts use `MessageService.info` (or equivalent), not kit APIs.

### Testing

- Backoffice has almost no unit coverage — **Playwright is the safety net**.
- Minimum flows before Wave 5.1+: login; list; filter; save dialog; delete confirm; match controller.
- CI runs the suite on every migration PR.

### Lint / CI

- Day one: restrict `@angular/material` in `shared/ui/**`.
- After each migrated folder: ban Material imports there.
- After Phase 7: ban app-wide.
- Bundle budget fails the build when exceeded.

### Git / PR

- Phase 0 and Phase 1–2 are separate PRs.
- Pilot alone; shell alone; one module (or small group) per PR afterward.
- Match controller alone; Material removal delete-only.

---

## 8. Performance plan

| Lever | When | Notes |
|---|---|---|
| Angular 22 | Phase 0 | Required for PrimeNG 22 |
| Tabler explicit pick | Phase 0 | Biggest single win |
| Delete dead pkgs + CSS | Phase 0 | toastr/owl/calendar CSS leave the critical path |
| Enums singleflight | Phase 0 | |
| Real budgets 1.5–2 MB | Phase 0, ratchet each wave | Replace 12 MB no-ops |
| Shell off Material | Phase 4 (post-pilot) | Startup finally shrinks |
| Standalone PrimeNG imports | Phase 1+ | |
| Material package removal | Phase 7 | |
| Signals + OnPush | Each page wave | |

**Record every wave:** startup KB, main + largest lazy chunk, delta vs baseline → §10.

---

## 9. Testing & QA

### Playwright (required before broad waves)

| # | Flow |
|---|---|
| 1 | Log in |
| 2 | Open a list page |
| 3 | Filter / search |
| 4 | Open dialog, edit, save |
| 5 | Confirm delete |
| 6 | Match controller smoke |

### Manual per converted page

List load / empty / error; search; filters; sort; pagination; create/edit validation; toast; row actions; dark mode; narrow filter bar.

### Unit (small, high value)

- Dialog facade open/close + width tiers  
- Validation-message map  
- Date helper UTC/local contract  
- Paginator event mapping  

---

## 10. Living tracker

Update this table when a slice starts or merges. Bundle = startup approximate KB (or note “see CI artifact”).

| Module / slice | Owner | PR | Status | Bundle Δ | Notes |
|---|---|---|---|---|---|
| Phase 0: Angular 22 | | | Done | baseline 1.70 MB initial | TS 6.0; skipLibCheck for apexcharts types |
| Phase 0: Icon pick | | | Done | (included in baseline) | `tabler-icons.pick.ts` (~71 icons) |
| Phase 0: Dead packages + CSS | | | Done | | Matero, toastr, owl, calendar, chance, … |
| Phase 0: Enums singleflight | | | Done | | `shareReplay` on `EnumsService` |
| Phase 0: Budgets + baseline | | | Done | warn@1.6 / err@2.0 MB | Warning fires (~102 KB over) |
| Phase 0: Date contract + tests | | | Done | | `date-contract.ts` — 6 specs green |
| Phase 0: ESLint shared/ui ban | | | Done | | `src/app/shared/ui/**` |
| Phase 1: PrimeNG 22 + layers + preset | | | Done | | `@primeuix/themes` + `tailwindcss-primeui` + cssLayer; TapeyaPreset maps `--n-*` / `--r-*` / `var(--accent)` |
| Phase 1: Kitchen-sink | | | Removed | — | `/dev/ui-kit` + e2e + route stubs deleted |
| Phase 1: PrimeUI license | | | Done | | `environment.primeUiLicense` → `providePrimeNG({ license })`; community key |
| Phase 1: `app-form-field` a11y | | | Done | | `aria-labelledby` / `aria-describedby` / `aria-invalid`; auto `FormGroupDirective.submitted` |
| Phase 1: DIALOG tokens stub | | | Done | | `DIALOG_REF` / `DIALOG_DATA` |
| Phase 2: Dialog inject + MessageService funnel | | | Done | | 71 `openDialog` sites; injectDialog*; no feature DialogService |
| Phase 2: Facade → PrimeNG dialog/toast | | | Done | | Nav-close; aria-labelledby; sticky errors; `prompt({…})` options |
| Phase 2: DialogWrapper / PromptDialog | | | Done | | Title id → dialog `aria-labelledby`; no fake delay; Cancel focus when `danger` |
| Phase 2: `app-form-field` + validation map | | | Done | | a11y + auto submitted (Phase 1 audit) |
| Phase 2: buttons / filter / paginator | | | Done | | `app-submit-button` uses `variant`; paginator pure map + tests |
| Phase 2: upload / avatar crop facade | | | Done | | Shared opener; crop width override 480px |
| Phase 2: MessageService unit tests | | | Done | | Width tiers, nav-close, 422 formatting, prompt confirm/cancel |
| Playwright suite + CI | | | Done (local) | | Storage-state login; `.env.e2e` loader; 8 passed / 1 skipped; CI still needs repo secrets `BACKOFFICE_E2E_*` |
| Pilot: brands + categories | | | Done | ~0 startup Δ | `injectListPage`; 422 stays in dialog; e2e round trip |
| Shell + auth (+ dashboards) | | | Done | −610 KB vs Ph2 | Shell/header/login; Phase 4 audit: real logout, remember-device, inert sidebar, TitleStrategy, Tabler-only shell, budget 1500/1700 |
| Shop: products, vendors, orders | | | Done | | Off Material; Phase 5 audit: discount `formatInstant`, list cancel, products e2e |
| Users | | | Done | | List cancel via `bindListPageLoads`; manage dialog submit signal |
| Players | | | Done | | List + manage + CSV import + stats; list cancel |
| Content management | | | Done | | Lists cancel; create+upload id flip; 422 field errors |
| Engagement | | | Done | | Push lists cancel; templates/send submit signals |
| Notifications | | | Done | | List cancel; duplicate load toast removed |
| Support | | | Done | | List cancel; manage dialog submit signal |
| Ads management | | | Done | | Brand-partner create+upload fix; list cancel |
| Live streams | | | Done | | List cancel (polling preserved); YouTube keys cancel |
| Tournaments (excl. match ctrl) | | | Done | | List cancel on 5 tournament lists; tournaments e2e |
| Match controller | | | Done | | Dashboard + dialogs off Material; live Reverb preserved |
| Remove Material + token purge | | | Done | **−290 KB** vs Ph4.2 → **1.43 MB** | Package + `MaterialModule` gone; mat-sys tokens → brand; Material SCSS overrides deleted; CDK kept |
| UX audit leftovers | | | Done | ~0 Δ (1.43 MB) | Phase 8: `createListPageState` on ~31 lists; first-load skeleton, refetch bar, hasError+Retry, filter-aware empty |

**Status values:** `Not started` · `In progress` · `In review` · `Done`

---

## 11. Risks & mitigations

| Risk | Mitigation |
|---|---|
| PrimeNG 21 LTS / paid path | Angular 22 in Phase 0; PrimeNG 22 only |
| PrimeUI license badge in prod | Community/commercial key in `environment.primeUiLicense` (renew community annually) |
| Deprecated `@primeng/themes` | Use `@primeuix/themes` + `tailwindcss-primeui` |
| Dialog churn across 43 files | Facade first while Material still behind it |
| Direct snackbar/dialog bypasses | Explicit Phase 2 funnel steps |
| Shell keeps Material in startup | Shell immediately after pilot |
| Theme vs Tailwind fights | cssLayer + fixed layer order |
| Mid-migration bundle growth | Phase 0 cuts + real budgets + ratchet |
| Date/timezone bugs | Contract + tests before datepicker conversion |
| No test safety net | Playwright before broad waves |
| Scope creep / redesign | UX audit standards only |
| Contradictory old Tailwind plan | Archived; this doc is source of truth |

---

## 12. Rollout

1. Phase 0–2 on develop; dogfood pilot pages.
2. Shell next — expect the first user-visible chrome change; announce internally if needed.
3. Page waves at normal release cadence; each wave independently safe.
4. Match controller when lists are stable.
5. Material removal after one green release with zero Material imports.
6. Watch error tracking for dialog/toast regressions post-shell.

---

## 13. Effort model (revised)

Still ~**25–40 days** overall. Phase 0 grows **+2–3 days** (Angular 22 + package cleanup) but returns most of the speed gain before UI work.

| Phase | Effort | Notes |
|---|---|---|
| 0 Angular 22 + perf/cleanup | 3–6 days | Upgrade + icons + deletes + budgets + dates |
| 1 PrimeNG foundation | 2–4 days | Themes, layers, kitchen-sink |
| 2 Adapters (facade-first) | 5–9 days | 43 dialogs + funnels + shared chrome |
| 3 Pilot + Playwright | 2–4 days | |
| 4 Shell + auth | 3–5 days | Early for bundle |
| 5 Page waves | ~0.5–1.5 days each list+dialogs | Parallelizable after adapters |
| 6 Match controller | 3–5 days | |
| 7 Remove Material | 1–2 days | |
| 8 Harden | 2–4 days | |

---

## 14. Decision log

| Date | Decision | Rationale |
|---|---|---|
| 2026-12-06 | PrimeNG + Tailwind over NG-ZORRO | Tailwind already present; admin CRUD fit |
| 2026-12-06 | Strangler via shared adapters | ~95 Material TS files; coexistence |
| 2026-12-07 | **Angular 22 in Phase 0, then PrimeNG 22** | Peer deps; avoid PrimeNG 21 LTS paid path |
| 2026-12-07 | Theme via **`@primeuix/themes`** + **`tailwindcss-primeui`** | `@primeng/themes` deprecated |
| 2026-12-07 | Delete unused pkgs / Matero / toastr **in Phase 0** | Verified unused; CSS still shipping |
| 2026-12-07 | **DIALOG facade before toast/kit swap** | 43 inject sites; kit swap becomes one file |
| 2026-12-07 | Funnel direct MatDialog / MatSnackBar in Phase 2 | MessageService is not currently universal |
| 2026-12-07 | **Shell right after pilot** | Eager Material in startup otherwise |
| 2026-12-07 | Playwright before broad waves | Only 1 unit spec today |
| 2026-12-07 | `rows = signal([])`; OnPush; no zoneless yet | DataSource is array-only; prep without scope blowup |
| 2026-12-07 | One Aura `definePreset`; cssLayer order | No per-component theme chase |
| 2026-12-07 | Archive old `TAILWIND_MIGRATION_PLAN.md` | Template contradiction |
| 2026-12-07 | Phase 0 executed on develop working tree | Angular 22 + cleanup; baseline recorded |
| 2026-12-07 | Phase 1 foundation | PrimeNG 22 + kitchen-sink `/dev/ui-kit` |
| 2026-12-07 | Phase 2.1–2.3 | All feature dialogs on `DIALOG_*`; no feature-level MatDialog/MatSnackBar |
| 2026-12-07 | Phase 2.4 kit swap | Toast + DynamicDialog; Material snackbar/dialog gone from MessageService |
| 2026-12-07 | Phase 2.8 form-field | `app-form-field` + `validation-messages.ts`; kitchen-sink uses MessageService + form-field |
| 2026-12-07 | Phase 2.7 / 2.9 / 2.10 | Buttons/filter already Tailwind; `app-paginator` on PrimeNG; upload/avatar already on facade |
| 2026-12-07 | Coexistence budget bump | warn 2.0 / err 2.5 MB until shell drops eager Material |
| 2026-12-07 | Phase 3.1 Playwright | `e2e/` covers 6 plan flows; CI workflow; secrets gate authenticated tests |
| 2026-12-07 | Phase 3.2 pilot | Brands + categories lists/dialogs off Material (`p-table`, `app-form-field`, `p-select`) |
| 2026-12-07 | Phase 4.1–4.3 partial | Tailwind/CSS shell + nav-item; login off Material; blank layout cleaned |
| 2026-12-07 | Phase 4 header menus | Tailwind panels + badge; shell has zero Material imports |
| 2026-12-07 | Phase 4.2 no eager Material | Dropped `MaterialModule` from `app.config`; initial **1.72 MB** |
| 2026-12-07 | Budget restore | warn 1.6 / err 2.0 MB after shell cut |
| 2026-12-07 | Phase 4.5 dashboard cards | Cricket/ecommerce/broadcaster cards → `app-surface-card`; ApexCharts kept |
| 2026-12-07 | Wave 5.1 shop remainder | Products, vendors (+ reason dialog), orders (+ detail) off Material |
| 2026-12-07 | Wave 5.2 users + players | Users + players (list/dialogs/import/stats) off Material |
| 2026-12-07 | Wave 5.3 content cluster | Content + engagement + notifications + support off Material |
| 2026-12-07 | Wave 5.4 ads + live streams | Ads management + live-streams-management off Material |
| 2026-12-07 | Wave 5.5 tournaments | Tournaments/teams/matches/quick-matches/detail/interest-campaigns off Material |
| 2026-12-07 | Phase 6 match controller | Match controller dashboard + dialogs off Material |
| 2026-12-07 | Phase 6 match controller audit | documentElement fullscreen; stale command id + recent on Reverb; in-flight send `Set`; pick-option cache; clipboard fallback; `ui-btn` block/selected; Reverb `stopListening`; stronger e2e smoke |
| 2026-12-07 | Phase 7 Material removal | Dropped `@angular/material` + `MaterialModule`; purged `--mat-sys-*` / Material SCSS; initial **1.43 MB** |
| 2026-12-07 | Phase 8 list state composable | `createListPageState` + `listEmptyCopy` / `listFiltersActive`; brands pilot wires §11.1/14.1/14.2/14.3 |
| 2026-12-07 | Phase 8 list rollout | ~31 list pages on composable (skeleton / refetch / error+retry / filter-aware empty); build green |
| 2026-12-07 | Phase 8 visual hardening | Default border-color; nav transition pause; `trackByRowId` on all `p-table`s; `.app-surface-card` CSS; datatable header token; idle PrimeNG preload; early theme script; dead class / `--control-h` cleanup |
| 2026-12-07 | Playwright auth harden | `.env.e2e` loader + setup storageState; wait for enabled Sign In; local suite **8 passed / 1 skipped** |
| 2026-12-07 | Phase 0 audit remediation | Restored lint (+ CI step); 7+ missing Tabler icons + `check:icons`; track lockfile; drop legacy-peer-deps / unused pkgs; fix unit specs; harden `parseCalendarDate`; e2e never uses production env; self-host Iconify |
| 2026-12-07 | Phase 1 audit — PrimeUI license | Community (or commercial) key in `environment*.primeUiLicense`; passed to `providePrimeNG({ license })` — not hardcoded in `app.config` |
| 2026-12-07 | Phase 1 audit — TapeyaPreset | Surfaces → `var(--n-*)`; formField/content/text drop Aura `light-dark` double-flip; radius `--r-md` (8px); primary from `var(--accent)` |
| 2026-12-07 | Phase 1 audit — form-field | Label `aria-labelledby` for comboboxes; `aria-invalid` + `aria-describedby`; auto-read parent `FormGroupDirective.submitted`; signal `input()` |
| 2026-12-07 | Phase 1 audit — UI kit removed | Deleted `/dev/ui-kit` page, sample dialog, e2e, `app.routes.dev*` stubs, and angular fileReplacements |
| 2026-12-07 | Phase 2 audit — dialog regressions | Close dialogs on `NavigationStart`; wrapper title → `aria-labelledby`; programmatic initial focus (Cancel on `danger`); drop 1.5s prompt delay |
| 2026-12-07 | Phase 2 audit — MessageService API | `prompt(title, message, options)`; sticky error toasts + `pre-line` detail; delete unused `DIALOG_*` tokens (PrimeNG-only inject helpers) |
| 2026-12-07 | Phase 2 audit — chrome cleanup | `app-submit-button.variant`; `aria-busy` on loading buttons; remove table-wrapper drag-to-scroll (mousemove CD) |
| 2026-12-07 | Decision: pages may import PrimeNG directly | No `app-data-table` wrapper; lists use `p-table` / `pInputText` + shared form-field/paginator/buttons |
| 2026-12-07 | Phase 3 audit — pilot bugs | Keep dialog open on save errors + field 422s; `isSubmitting` signal; `injectListPage` with `switchMap`; no duplicate error toasts |
| 2026-12-07 | Phase 3 audit — e2e / CI | Real dialog/filter/controller asserts; create→edit→delete round trip; `vars.ALLOW_STAGING`; serve prod `dist` in CI; block prod `PLAYWRIGHT_BASE_URL` |
| 2026-12-07 | Phase 3 audit — recipe | §5 rewritten from pilot reality (no DIALOG tokens / SortReloadBinder) |
| 2026-12-07 | Phase 4 audit — sign-out / remember | `AuthService.logout()` clears session immediately + navigates; both buttons wired; remember → localStorage vs sessionStorage |
| 2026-12-07 | Phase 4 audit — shell a11y / layout | `inert` + Escape/focus on mobile sidebar; header panels drop `role="menu"`; breakpoints 1023 / 1024–1279; CoreService signal + effect; `TapeyaTitleStrategy`; path-only scroll |
| 2026-12-07 | Phase 4 audit — icons / budget | Shell Iconify/Solar → Tabler; remove CDN script; budgets warn 1500 / err 1700 KB |
| 2026-12-07 | Phase 5 audit — OnPush submit | `isSubmitting` (+ payment/refund/`saving`) → signals in ~26 dialogs; async option lists → signals |
| 2026-12-07 | Phase 5 audit — overlays / dates | `overlayAppendTo: 'body'`; product discount times via `formatInstant` |
| 2026-12-07 | Phase 5 audit — list cancel + 422 | `bindListPageLoads` (switchMap) on ~30 lists; drop duplicate load toasts; `applyServerValidationErrors` on create+upload dialogs |
| 2026-12-07 | Phase 5 audit — create+upload | After create, store entity id before media upload so retry updates (brand partner, brand, category, product, team, campaign, …) |
| 2026-12-07 | Phase 5 audit — e2e | Products + Tournaments list/filter/dialog specs alongside Brands |
| 2026-12-07 | Phase 7 audit — dead CSS / CDK | Drop MDC/mat selectors, `--mdc-*`, unused `OVERLAY_DEFAULT_CONFIG`; `Type<T>` for dialogs |
| 2026-12-07 | Phase 7 audit — SCSS / docs / baseline | Stub theme+auth SCSS → `theme.css`; TEMPLATE + UX audit stack rewrite; pre-migration **4.01 MB** @ `96af6b5` |

---

## 15. First concrete next steps

1. ~~Phases 0–8 + Phase 0–7 audit fixes~~ **Done**.  
2. ~~Playwright local auth~~ **Done**; CI auth only with `vars.BACKOFFICE_E2E_ALLOW_STAGING=true` + staging secrets.  
3. Optional: migrate more lists to `injectListPage`; `[lazy]` p-table; Tailwind rebuild of shell SCSS; legacy SCSS layer.

---

## Appendix A — Packages

### Add (Phase 1)

- `primeng` **22**
- `@primeuix/themes`
- `tailwindcss-primeui`
- Required peers for that PrimeNG major

### Remove (Phase 0)

- `@ng-matero/extensions`
- `ngx-toastr` (+ `angular.json` CSS)
- `ngx-owl-carousel-o` (+ owl CSS)
- `angular-calendar` (+ CSS) and `angular-draggable-droppable`, `angular-resizable-element`
- `ngx-pagination`, `ng2-search-filter`, `ngx-dropzone`, `chance`
- `socket.io-client` (after confirming no dynamic import)

### Remove (Phase 7)

- `@angular/material`
- Material-only SCSS / theme partials
- Slim `@angular/cdk` if possible

### Keep

- `tailwindcss`, `@tailwindcss/postcss`
- `angular-tabler-icons` (**explicit pick only**)
- `ngx-editor`, `ng-apexcharts`, `ngx-permissions`, `ngx-scrollbar`, `ngx-image-cropper`, `laravel-echo` / `pusher-js`, `date-fns`, etc.

---

## Appendix B — Cleanup ripgrep

Folder done:

```bash
rg "@angular/material|MaterialModule|MatDialog|MatSnackBar|MatTable|mat-|MAT_DIALOG" \
  backoffice/src/app/pages/<module> -g '*.{ts,html,scss}'
```

Pre–Phase 7 gate:

```bash
rg "@angular/material|MaterialModule|@ng-matero" backoffice/src -g '*.{ts,html,scss,css}'
```

Direct bypass audit (should be empty after Phase 2):

```bash
rg "inject\(MatSnackBar\)|inject\(MatDialog\)|MatSnackBar|MatDialog\)" backoffice/src/app -g '*.ts'
```

---

## Appendix C — Target list page shape

```html
<app-page-header title="Brands" />
<app-search-filter-bar ... />
<app-table-wrapper>
  <p-table [value]="rows()" [lazy]="true" [paginator]="false" (onSort)="onSort($event)">
    <!-- columns -->
  </p-table>
  <app-paginator ... />
</app-table-wrapper>
```

```ts
rows = signal<Brand[]>([]);
loading = signal(false);
// OnPush + SortReloadBinder / server params unchanged in spirit
```

---

## Appendix D — UX audit alignment

Keep [BACKOFFICE_UX_AUDIT.md](../backoffice/docs/BACKOFFICE_UX_AUDIT.md) as the visual contract. Replace Material-specific implement steps with adapter equivalents (`app-dialog-wrapper`, `app-form-field`, etc.). Finish former “Phase 4” audit items on the new kit.

---

*Owner: backoffice frontend. This file is the tracker — update §10 and §14 when reality changes.*
