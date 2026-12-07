# shared/ui

Adapter layer for the Material → PrimeNG migration.

See [docs/BACKOFFICE_PRIMENG_TAILWIND_MIGRATION.md](../../../../docs/BACKOFFICE_PRIMENG_TAILWIND_MIGRATION.md).

## Dialog + toast (Phase 2 — Done)

| Export                                     | Role                                                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------- |
| `injectDialogData()` / `injectDialogRef()` | Resolve data/ref from PrimeNG DynamicDialog                                      |
| `MessageService`                           | Opens DynamicDialog (closes on navigate); sticky error toasts via `p-toast`      |
| `TapeyaPreset`                             | PrimeNG Aura preset — `--n-*` surfaces, `--r-md` radius, `var(--accent)` primary |

**Rules**

- Open dialogs only via `MessageService.openDialog` / `prompt({ … })`.
- Toasts only via `MessageService` (`<p-toast>` lives on `app-root`).
- Cancel buttons call `dialogRef.close(...)`.
- Feature pages may import PrimeNG controls (`p-table`, `pInputText`, …) directly; shared adapters cover dialog/toast/form-field/paginator/buttons.
- Do **not** import `@angular/material/*` — package removed.

## Forms (Phase 2.8 — Done)

| Export                                         | Role                                                                                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `FormFieldComponent` (`app-form-field`)        | Label + projected control + error (touched/dirty/auto-submitted); `aria-labelledby` / `aria-describedby` / `aria-invalid` |
| `validationMessageFor` / `VALIDATION_MESSAGES` | Shared error copy                                                                                                         |

## List chrome (Phase 2.7 / 2.9 — Done)

| Component                             | Notes                                                 |
| ------------------------------------- | ----------------------------------------------------- |
| `app-ui-button` / `app-submit-button` | Custom Tailwind variants                              |
| `app-search-filter-bar`               | Layout-only                                           |
| `app-paginator`                       | PrimeNG `p-paginator` inside; emits local `PageEvent` |

**Phase 3.1:** Playwright under `backoffice/e2e/` + `.github/workflows/backoffice-checks.yml`.

**Waves 5.x + Phase 6:** All feature pages + match controller off Material.

**Phase 7 Done:** `@angular/material` removed; `MaterialModule` deleted; `--mat-sys-*` purged. **Phase 7 audit:** dead MDC/mat CSS + unused CDK overlay provider removed; pre-migration baseline **4.01 MB** → current **~1.40 MB**.

**Phase 8 Done:** List UX via `shared/functions/list-page-state.ts` (`createListPageState`, `listEmptyCopy`, `listFiltersActive`) + paging helpers — ~31 list pages use first-load skeleton, refetch bar, `hasError`+Retry, filter-aware empty.

**Phase 5 audit:** `bindListPageLoads` (switchMap cancel) on list pages; `overlayAppendTo: 'body'`; OnPush dialogs use `isSubmitting` signals; create-then-upload flips to update id before media apply.

**Playwright:** `.env.e2e` + `e2e/auth.setup.ts` storage state. CI: login smoke always; authenticated flows only if `BACKOFFICE_E2E_ALLOW_STAGING=true` (staging API — never production).

**Phase 0 audit fixes:** lint green + CI lint/`check:icons`; lockfile tracked; missing Tabler icons in pick; `parseCalendarDate` rejects rollover / non-ISO.

**Phase 3 pilot:** `injectListPage` + `applyServerValidationErrors`; interceptor skips toast on 422 (fields own that UX); brands & categories use the controller.
