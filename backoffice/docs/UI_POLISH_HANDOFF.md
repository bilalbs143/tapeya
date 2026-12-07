# Backoffice UI/UX Polish: End-to-End Handoff

> **Audience:** Cursor, or any engineer or agent continuing this work.
> **Scope:** `backoffice/` (Angular 22, PrimeNG 22 Aura via `definePreset`, Tailwind v4, ApexCharts 4.7).
> **Status:** uncommitted on `develop`. Deferred polish items in §12 are closed (§14).
> **Last verified:** lint ✅, `check:icons` ✅, `build:production` ✅, unit tests 29/29 ✅. Checked in the browser at 1440×900, in light and dark mode.

This file records every design and engineering decision from the polish pass that followed the PrimeNG + Tailwind migration. It gives the reason for each one, the place it lives, and the things that must not be undone.

---

## 0. Ground rules (read first)

1. **Tokens first.** Spacing, type, colour, elevation and sizes come from CSS variables in `src/styles/theme.css`. Do not hardcode px or hex values in pages. If a value is missing, add a token.
2. **Shared components and classes first, page templates last.** Most fixes live in one shared place (`globals.css`, `_table.scss`, preset, shared components), so ~40 pages pick them up for free.
3. **Preserve the Wave 1–4 patterns:**
   - `app-list-page-card`, `app-detail-page`, `.app-detail-nav`, `.app-surface-card*`;
   - `.dialog-form` / `.dialog-body` / `.dialog-actions`;
   - `app-stat-card`, `app-row-action-button`.
4. **Light and dark must both work.** Dark mode is `html.dark-theme`. Neutral tokens `--n-00…--n-90` flip under it. `n-00` is always the card surface and `n-90` is always ink.
5. **CSS layer order is `theme, base, primeng, components, utilities`.**
   - Unlayered CSS beats layered CSS.
   - For `!important`, the order inverts.
   - ApexCharts injects unlayered CSS at runtime, so chart overrides must be unlayered, with an `html` prefix (see §8).
6. **Tailwind `dark:`** is bound to `.dark-theme` through `@custom-variant dark (&:where(.dark-theme, .dark-theme *));` in `globals.css`. It is not bound to `prefers-color-scheme`.
7. **E2E must never target production** (`api.tapeya.com` / `backoffice.tapeya.com`). Never commit credentials.

---

## 1. Theme preset (PrimeNG Aura)

### 1.1 `src/app/shared/ui/theme/single-ended-surface.ts` (new)

**Problem:** Aura v2 writes many neutral tokens as `light-dark({surface.200}, {surface.700})`. Our `surface.*` maps to `var(--n-*)`, which already flips under `.dark-theme`. With `color-scheme: dark`, the browser also picks the dark side, so the colour flips twice. Before this fix, table borders, datepicker buttons, secondary buttons, tags, toggles and toasts rendered near-white in dark mode.

**Fix:** `singleEndedSurfaceTokens(tree)` walks a token tree. For every `light-dark(a, b)` that references `{surface|content|text|form.field}.`, it keeps only `a`.
- Status hues (`{green.500}`, `color-mix(...)`) are left alone.
- The parser handles nested parentheses.
- It returns only the changed leaves (`Partial<T>`), which are merged over Aura.

### 1.2 `src/app/shared/ui/theme/tapeya.preset.ts`

```ts
definePreset(Aura,
  { semantic: singleEndedSurfaceTokens(Aura.semantic), components: singleEndedSurfaceTokens(Aura.components) },
  { …overrides })
```

Key overrides:

| Token | Value | Why |
|---|---|---|
| `typography.fontSize` | `var(--fs-body)` (13px) | Compact enterprise body size |
| `formField.paddingY` | `calc((var(--h-md) - var(--fs-body) * var(--lh-body) - 2px) / 2)` | Inputs, selects and buttons come out at exactly **32px** (`--h-md`) |
| `formField.shadow` | `var(--e-control)` | Controls feel tactile |
| `formField.focusRing` | width 0, `shadow: var(--ring)` | Soft 3px accent halo instead of an outline |
| `mask.background` | `var(--mask)` | Ink-tinted scrim |
| `overlay.select/popover.shadow` | `var(--e-popover)` | |
| `overlay.modal.shadow` | `var(--e-modal)` | |
| `datatable.headerCell` | `background var(--table-header)`, `color var(--table-head-text)`, `padding 0 var(--table-cell-px)` | |
| `datatable.row.color` | `var(--table-text)` (n-80) | Table text is soft grey, not black (user request) |
| `datatable.bodyCell.padding` | `0.375rem var(--table-cell-px)` | |
| `button.outlined.secondary` | `borderColor {surface.300}`, `color {surface.700}`, `hoverBackground {surface.50}` | |
| `button.text.secondary.color` | `{surface.600}` | |
| `paginator.root` | `padding 0`, transparent | The paginator band owns its own spacing |
| `paginator.navButton` | `var(--h-md)` square | |

---

## 2. Design tokens: `src/styles/theme.css`

### Type scale
Compact. Each step reads as a distinct level.

| Token | Value | Use |
|---|---|---|
| `--fs-display` | 26px | Hero numbers |
| `--fs-title` | 20px | Page titles |
| `--fs-kpi` | 24px | `app-stat-card` values |
| `--fs-section` | 14px (lh 1.35) | Card and section headings |
| `--fs-nav` | 13.5px | **Sidebar only** |
| `--fs-body` | 13px | Body text, table cells, controls |
| `--fs-meta` | 12px | Form labels, captions under KPIs, paginator |
| `--fs-caption` | 11.5px | Table header captions, status chips, hints |

`globals.css` `@theme` remaps Tailwind `--text-xs…--text-3xl` (and their line heights) onto these tokens, so `text-sm` and similar utilities stay on scale.

### Spacing and layout

| Token | Value | Notes |
|---|---|---|
| `--sp-1…--sp-10` | 2, 4, 6, 8, 12, 16, 20, 24, 32, 40 | Eight-point rhythm |
| `--h-md` | 32px | Control height |
| `--table-header-height` | **40px** | Raised from 34px so the header has room next to the rows |
| `--table-row-height` | 44px | Shared with the skeleton so loading-to-data never jumps |
| `--table-cell-px` | 14px | |
| `--table-text` / `--table-head-text` | n-80 / n-60 | |
| `--band-px` / `--band-py` | 16 / 12 | Card header, filter and footer bands |
| `--dialog-form-row-gap` / `--dialog-form-col-gap` | 16 / **16** | Column gap was 24 |
| `--table-viewport` | `calc(100dvh - 20rem)` | Height of the table scroll area |

### Elevation
Each shadow has a light and a dark variant.

| Token | Use |
|---|---|
| `--e-card` | Two-layer contact + ambient |
| `--e-card-hover` | |
| `--e-control` | |
| `--e-primary` | Contact shadow + inset top highlight |
| `--e-popover` | |
| `--e-modal` | |

### Other tokens

| Token | Value |
|---|---|
| `--topbar-bg` | `color-mix(n-00 82%, transparent)`, used for the frosted topbar |
| `--mask` | light `rgba(23,26,23,.42)`, dark `rgba(0,0,0,.62)` |
| `--chart-upcoming` | `--info` |
| `--chart-toss` | info tint |
| `--chart-live` | `--warning` |
| `--chart-completed` | `--accent` |
| `--chart-cancelled` | `--danger` |
| `--chart-neutral` | `--n-45` |

---

## 3. Global styles: `src/globals.css`

### Base and forms

**Base layer:**
- `@layer base` pins the default border colour.
- `a { color: accent }` moved into `@layer base` (from `_container.scss`), so component and utility colours win.

**Form text:**
- `.app-form-field__label`: meta size, weight 500, n-70. Labels were too big before.
- `.app-form-field__message`: caption size.
- `.field-group-label`: same voice as field labels. Weight 500, n-70, no longer uppercase.

### Cards
- `.app-surface-card` and `.app-list-shell` get `box-shadow: var(--e-card)`.
- `.app-surface-card__body` has padding `--sp-6` (16px). **This is the reference gutter that dialogs now match.**
- Card `h3` uses the section size. A `p` directly after the `h3` uses meta size in n-60.
- `.app-surface-card--hero`: the dashboard intro is now a transparent band with no border or shadow. The old decorative hero tile was removed.
- `.app-stat-strip`: a 1px-gap grid on an `n-20` background, so `app-stat-card flush` children get hairline dividers without card-in-card chrome.

### Control depth
- Solid `.p-button` gets `--e-primary`.
- Outlined buttons get an `n-00` background and `--e-control`. Hover is n-05.
- Disabled buttons have no shadow.

### Status chip (shared `status-chip` component)
- A dot-pill: 20px tall, fully rounded, an inset `currentColor` 16% hairline, caption size, weight 500, nowrap.
- The dot pulses when the status is live.

### Dialogs (latest pass, see §6)

### ApexCharts chrome (end of file, unlayered on purpose)
- `html .apexcharts-tooltip.apexcharts-theme-light/dark`, the tooltip title and the legend text use tokens.
- `.apexcharts-pie-area { stroke: var(--n-00); stroke-width: 2px }` separates donut slices in both themes.

---

## 4. Layout shell

| File | Change |
|---|---|
| `src/assets/scss/layouts/_header.scss` | Frosted topbar: `--topbar-bg` + `backdrop-filter: saturate(1.6) blur(12px)`. Icon buttons are 34px with `r-md` corners |
| `src/assets/scss/layouts/_sidebar.scss` | Uses `--fs-nav`. The brand row height is `--header-height` with 16px padding (10/16px in mini mode). The search box uses the `--e-control` shadow. Hover is a 5% ink tint with transitions. **Active item:** n-00 surface, `0 0 0 1px n-20` ring + `--e-control`, n-90 label, accent icon. Expanded parent icon is n-90. Profile bar: 8px padding, 6px row padding with hover tint, 30px round avatar with an inset accent border |
| `src/app/layouts/full/vertical/sidebar/branding.component.scss` | `:host-context(.sidebar-brand-row) .branding-logo { width:auto; height:34px }`. Uses `:host-context` because a global rule loses to the component's encapsulated styles. The login page keeps its own size |
| `src/assets/scss/layouts/_breadcrumb.scss` | Crumb links use `color: inherit` |
| `src/assets/scss/_container.scss` | Link colour moved into `@layer base`. A dead hashed `ng-scroll` rule was removed |

---

## 5. Tables: `src/assets/scss/override-component/_table.scss`

Aura owns the table's colours and padding (§1.2). This file owns density, no-wrap, the action column, and the scroll area with its sticky header.

```scss
.p-datatable {
  th, td            { white-space: nowrap; }                 // no wrapping; wide tables scroll sideways
  th                { font-size: var(--fs-caption); letter-spacing: .02em; height: var(--table-header-height); }
  td                { height: var(--table-row-height); font-variant-numeric: tabular-nums; vertical-align: middle; }
  td.action-link    { width: 1%; text-align: start; }        // action column hugs its icons
  &:has(td.action-link:last-child) thead th:last-child { width: 1%; }
  td.action-link .row-actions { margin-inline-start: -6px; } // (--h-sm 28px − 16px glyph)/2 → first glyph under "Action"
}
/* Shared icon chrome — every app-row-action-button (tables + dialogs): */
.row-action-btn.p-button.p-button-text { width/height: var(--h-sm); color: n-70; }
.row-action-btn…:hover { background: n-10; color: n-90; }  // danger → danger-tint

.sticky-header-table-container {
  .p-datatable-table-container { overflow: visible !important; } // PrimeNG sets overflow:auto inline
  .p-datatable-thead { position: sticky; top: 0; z-index: 3; }
  thead th { position: sticky; top: 0; z-index: 2; background: var(--table-header); box-shadow: inset 0 -1px 0 var(--n-20); }
}
```

### Why each piece exists

**Tables fill the card width.** Tables use `min-w-full`, so spare width is shared across the data columns. Only the action column shrinks to fit.
- An earlier attempt shrank every data column instead. The user rejected it ("small table must be 100% width").
- **Do not** set `width: 1%` on the data columns.

**Icons line up under the "Action" header.** `.row-action-btn` is `--h-sm` (28px) with a 16px glyph; the `-6px` margin on `.row-actions` cancels the leftover padding so the first glyph sits under the "Action" caption. The same class is applied by `app-row-action-button` everywhere (tables and dialogs), so hover matches the topbar (`n-10` wash / `n-90` ink).

**Vertical scroll area:**
- `custom.scss` gives `.sticky-header-table-container` (and `app-table-skeleton`) `height: var(--table-viewport); overflow: auto`. On mobile it is `min(var(--table-viewport), 70dvh)`.
- That container is the only element that scrolls, on both axes.

**Sticky header**, in two parts:
1. **PrimeNG's inline overflow.** PrimeNG wraps the table in `.p-datatable-table-container` with an inline `overflow: auto`. That box becomes the header's scroll ancestor but never scrolls, so the header has nothing to stick to. The override needs `!important` because the style is inline.
2. **Row icons drawn over the header.** PrimeNG also makes `<thead>` sticky, and a sticky element always forms its own stacking context. So the `th`'s `z-index` only counted inside the `thead`, and the row icon buttons (which are `position: relative`) were drawn over the header while scrolling. The fix is to **give `.p-datatable-thead` its own `z-index: 3`**.
- The header's bottom line is an inset `box-shadow`, because sticky cells lose their bottom border.

### Related component fix: `src/app/shared/components/row-action-button/row-action-button.component.ts`

**Bug:**
- The component had two default `<ng-content />` slots, one in the `@if (routerLink)` branch and one in the `@else` branch.
- Angular fills only **one** slot (the last one declared), so every router-link row action rendered as an empty 22px box.
- Example: Tournaments → Matches / Detail. This is what looked like "icons pushed right".

**Fix:**
- Capture the content once with `<ng-template #content><ng-content /></ng-template>`.
- Stamp it into whichever branch renders with `[ngTemplateOutlet]="content"`.
- **Never** put `<ng-content>` directly inside both branches of a control-flow block.

### Other table-related components

| Component | Change |
|---|---|
| `table-skeleton` | Header and row heights come from the same tokens |
| `paginator` | Padding `sp-3 band-px`, min-height `--table-row-height`, range text at meta size |
| `list-page-card` | Header and filter bands use `var(--band-py) var(--band-px)` (12/16) |
| `search-filter-bar` | Gap `sp-5 sp-6` |
| `page-header` | Breadcrumb first, then title + record pill + badge, then the subtitle in muted body text. The divider rule was removed |

---

## 6. Dialogs (latest pass)

### Structure (unchanged per dialog)
```
.p-dialog
└ .p-dialog-content
  └ <dialog host>
    └ app-dialog-wrapper
      ├ .dialog-wrapper__header                (title + close)
      └ form | @if-branch div | direct children
          ├ .dialog-form  or  .dialog-body       ← the body
          └ .dialog-actions                     ← the footer
```

### 6.1 Header and footer fixed, body scrolls

`globals.css`, the "Dialog shell" block:

**The flex chain:**
- `.p-dialog`: `max-height: 90dvh; overflow: hidden` (the hidden overflow also clips the bands to the rounded corners).
- `.p-dialog .p-dialog-content`: a flex column, `flex: 1 1 auto; min-height: 0; padding: 0; overflow: hidden`.
- The dialog host, `app-dialog-wrapper`, and **any element inside the wrapper that contains `.dialog-actions`** (`app-dialog-wrapper :has(.dialog-actions)`) all become shrinkable flex columns (`flex: 1 1 auto; min-height: 0`).

**The scroll area** is whatever sits next to the footer and doesn't itself contain it: `flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain`. Two selectors cover this:
```css
app-dialog-wrapper > :not(.dialog-wrapper__header, .dialog-actions):not(:has(.dialog-actions)),
app-dialog-wrapper :has(> .dialog-actions) > :not(.dialog-actions):not(:has(.dialog-actions))
```

**Related changes:**
- The `.dialog-actions` footer has `flex-shrink: 0`. The header already had it.
- `message.service.ts` `openDialog()` no longer passes `contentStyle: { maxHeight: '90dvh', overflow: 'auto' }`, which made the whole dialog scroll.
- Overlays such as selects and datepickers are already `overlayAppendTo: 'body'` (`app.config.ts`), so the scroll area doesn't clip them.

**Rules for new dialogs:**
- Put the footer in `.dialog-actions`.
- Put the body in `.dialog-form` (form grid) or `.dialog-body` (copy or freeform content).
- **Do not** add `max-h-[70vh] overflow-y-auto` or your own padding wrappers. The shell handles both.

### 6.2 Spacing matches cards

| Part | Before | Now |
|---|---|---|
| Header (`dialog-wrapper.component.scss`) | `20/20/12` padding, no divider | `12px 8px 12px 16px` (8px on the right so the 26px close button's glyph lines up with the 16px gutter), min-height 52px, `border-bottom: 1px solid n-20` (doubles as the scroll edge). Title stays at 15px / 600 / -0.01em |
| Body `:not(.dialog-form) > .dialog-form` | `4/20/20` | `16px` (`--sp-6`), the same as `.app-surface-card__body` |
| `.dialog-body` | `0 20 12` | `16px` |
| `.dialog-body > .dialog-form` | double inset | `padding: 0`, with `margin-top: 16px` after a sibling |
| Form grid gaps | row 16 / col 24 | row 16 / col 16 |
| Mobile media query | separate 16px overrides | removed (16px everywhere now) |

### 6.3 Compact footer
- `.dialog-actions` padding went from `12/20` to **`8px 16px`**, which makes the bar 49px tall with 32px buttons.
- It keeps the sunken `--table-header` background.
- `border-top: 1px solid n-20` is now in the shared class. **`border-t border-[var(--n-20)]` was removed from every dialog template** (about 40 files).

### 6.4 Templates normalized
These dialogs had their own ad-hoc padding or scroll box. They now use the shared classes:

| File | Was | Now |
|---|---|---|
| `support/manage-support-message-dialog` | `max-h-[70vh] overflow-y-auto p-4 sm:p-5` | `dialog-body` |
| `players/import-players-csv-dialog` | same | `dialog-body` |
| `drama-episodes/bulk-import-drama-episodes-dialog` | same | `dialog-body` |
| `tournament-detail/schedule-tournament-match-dialog` (×2) | `p-4 sm:p-5` | `dialog-body` |
| `tournament-detail/attach-tournament-teams-dialog` | `p-4 sm:p-5` | `dialog-body` |
| `quick-matches/quick-match-detail-dialog` (×2) | `p-4 sm:p-5` | `dialog-body` |
| `posts/manage-post-dialog`, `post-reports/…`, `drama-episodes/manage-drama-episode-dialog`, `user-reports/…`, `orders/order-detail-dialog` | `dialog-form max-h-[70vh] overflow-y-auto` | `dialog-form` |
| `shared/components/avatar-uploader/avatar-crop-dialog` | `px-5 pb-2` body, `px-5 pb-4 pt-3` footer | `dialog-body`, `dialog-actions` |

---

## 7. KPIs: `app-stat-card` (new shared component)

**File:** `src/app/shared/components/stat-card/stat-card.component.ts`. It is standalone and also exported from `CommonSharedModule`.

**Inputs:**

| Input | Purpose |
|---|---|
| `label` (required) | What the number is |
| `value` | The number (rendered in tabular numerals) |
| `caption` | Context line under the value |
| `icon` | Quiet tone marker |
| `tone` | `primary`, `success`, `warning`, `danger`, `info` or `muted` |
| `loading` | Shows a loader in place of the value |
| `link` | Turns the tile into a router link with a hover lift and an arrow |
| `flush` | No card chrome, for strips inside an existing card |
| `textValue` | 16px value, for words instead of numerals |

**Reading order:** label, then value, then caption. The icon is only a tone marker.

**Rollout:**
- **Dashboards (cricket, broadcaster):** the custom KPI blocks were replaced with `app-stat-card`. The decorative hero icon tiles were removed on the cricket, broadcaster and eCommerce dashboards.
- **Overview strips (tournament, campaign, live-stream):** use `<section class="app-stat-strip">` with `<app-stat-card flush …>`. `live-stream-overview` imports `StatCardComponent` directly.

---

## 8. Charts

**`src/app/shared/config/chart-theme.ts` (new):**
- `CHART_THEME: ApexOptions` sets:
  - quiet axes (no axis line or ticks, 11px muted labels) and a dashed horizontal grid;
  - rounded bar ends, round legend dots, no data-label shadows;
  - short ease-out animations and donut label sizes.
- Colours are CSS variables, so charts follow light and dark without re-rendering.
- `applyChartTheme()` sets `globalThis.Apex`. It is called in `src/main.ts` **before bootstrap**.

**Pages:**

| Page | Charts updated |
|---|---|
| Cricket dashboard | Phase bar, match-status donut, platform colours, tournaments-created line |
| Broadcaster | Bar and donut colours; bar labels use `var(--accent-on)` |
| Tournament overview | Date chart uses `--chart-*` tokens; `columnWidth` 56%, `borderRadius` 4 |

**Tooltip and legend chrome:** lives in `globals.css` (unlayered, `html` prefix). Without that, dark-mode tooltips rendered white, because ApexCharts' runtime CSS won.

---

## 9. Smaller component touches

| Component | Change |
|---|---|
| `form-field` | Uses `.app-form-field__label` and `.app-form-field__message` |
| `submit-button` | New `block` input; the login page uses it |
| `avatar-uploader` and crop dialog | Tokenized |
| CSV import dialog and controller-settings dialog | Tokenized |

---

## 10. Gotchas found along the way (don't regress)

| Symptom | Root cause | Fix |
|---|---|---|
| Dark mode: near-white borders and buttons | Aura `light-dark()` plus our flipping `--n-*` produced a double flip | `singleEndedSurfaceTokens` (§1.1) |
| `definePreset` TS2345 | Token tree type mismatch | The helper is generic and returns `Partial<T>` |
| Table header font token ignored | Aura `columnTitle` targets a span our templates don't render | Size set in `_table.scss` |
| Sticky header didn't stick | PrimeNG inline `overflow:auto` on `.p-datatable-table-container` | `overflow: visible !important` |
| Row icons drawn over the sticky header | Sticky `<thead>` forms its own stacking context | `z-index: 3` on `.p-datatable-thead` |
| Router-link row actions empty | Two `<ng-content>` slots in `@if`/`@else` | Single `ng-template` + `ngTemplateOutlet` |
| Sidebar logo sizing ignored | Component-encapsulated styles beat the global rule | `:host-context(.sidebar-brand-row)` |
| Crumb margin `!important` lost | Tailwind `m-0!` (a layered important) wins | Use the container gap instead |
| Dark tooltips white | ApexCharts runtime CSS is unlayered | Unlayered overrides with an `html` prefix |
| Doubled divider under stat strips | `.app-stat-strip` border-bottom plus existing separators | Border removed |
| `theme-swap-in-progress` stuck on `<html>` | Only in background tabs (rAF throttled) | Not a bug |

---

## 11. How it was verified

- **Browser, localhost:4200, 1440×900, light and dark:**
  - controls are 32px;
  - table header 40px at 11.5px / n-60; rows 44px at 13px / n-80;
  - nowrap applies;
  - the table scroll area scrolls (580 visible vs 1134 total) with the header pinned at offset 0, including when scrolled sideways;
  - no row content paints over the header;
  - action icons sit at offset 0 under the "Action" caption, and all four Tournaments actions render;
  - small tables (Quick Matches, Teams) fill 100% of the card;
  - **dialogs:** Add Tournament (long form) has the body as the only scroller, header 52px, footer 49px, 16px gutters. The Delete prompt, Quick Match details, and the dark theme were also checked.
- **Commands:**
  ```bash
  npm run lint
  npm run check:icons
  npm run build:production
  npm test -- --watch=false --browsers=ChromeHeadless
  ```
- **Dialog sweep:** completed in §14.4 (50+ dialogs). Four could not be opened locally (no data / needs a file pick); they share the same shell structure.

---

## 12. Possible next steps

**Closed in §14:** eCommerce `app-stat-card` migration (+ `statVisual` sparkline slot); dialog scroll-edge shadows; multi-group footer → one bar; full dialog visual sweep.

**Still optional:**
- e2e smoke (local or staging API only) that opens one long dialog and asserts header/footer stay in view after scrolling the body.
- Open the four dialogs that need local data (User Report, campaign submissions, vendor reason, avatar crop) once fixtures exist.

---

## 13. Production hardening pass (post-handoff)

Reviewed against this document and local runtime. Gaps closed:

| Gap | Fix |
|---|---|
| Episode upload progress sat between `.dialog-form` and `.dialog-actions`, so the shell treated it as a **second scroller** | New `.dialog-sticky-band` in `globals.css` (excluded from scroll selectors); episode dialog uses it |
| Hardcoded hex in push preview / video letterbox | Tokenized to `--n-90` / `--n-00` / `--n-30` |
| `create-youtube-stream-key-dialog` created-state + `live-stream-dialog` had loose body/footer siblings | Wrapped in a single parent so the flex chain is one column |
| Dark-mode double-flip helper had no regression test | `single-ended-surface.spec.ts` |
| Detail dialogs used `.dialog-form` for non-grid stacks (narrow first column) | `order-detail`, `manage-post`, `manage-post-report`, `manage-user-report` → `.dialog-body`; order loading wrapped in `.dialog-body` |
| Charts forced `tooltip.theme: 'dark'` | Removed on cricket + eCommerce (global `CHART_THEME` + unlayered CSS win) |

JPEG crop letterbox stays `#ffffff` (canvas export, not a theme surface). Items previously deferred here are closed in §14.

---

## 14. Deferred items closed (Claude, follow-up pass)

### 14.1 eCommerce dashboard → shared pattern
`src/app/pages/ecommerce/ecommerce-dashboard/ecommerce-dashboard.component.{html,ts}`

**Intro:**
- The 8-column hero with inline KPIs is now the same transparent intro band as the cricket dashboard: eyebrow, welcome line, description, and Orders / Products buttons.
- `aria-labelledby` points at the welcome title.

**KPIs:**
- One `app-stat-card` strip of 6 tiles (`col-span-6 sm:col-span-4 xl:col-span-2`):

  | Tile | Caption | Tone / link |
  |---|---|---|
  | Today's Sales | `+x% vs yesterday` | success / danger arrow |
  | Orders Today | | links to Orders |
  | Revenue (7d) | `+x% over 30 days` | with sparkline |
  | Orders (30d) | revenue | |
  | Active Products | `N low on stock` | warning tone; links to Products |
  | Customers | | |

- Removed the **duplicate** Revenue (7d) and Orders Today tiles; they each appeared twice before.
- Captions are computed in TS: `todaySalesCaption`, `performanceCaption`, `signedPercent()`.

**`app-stat-card` sparkline slot:**
- New optional `statVisual` content slot: `<apx-chart statVisual …>`.
- It is pinned to the tile's bottom edge (`margin-top: auto`), so values stay aligned across a row, and it runs to the tile's side edges.
- Sparkline settings: 40px tall, tooltip off.

### 14.2 Dialog scroll-edge shadows
**`app-dialog-wrapper` (`dialog-wrapper.component.ts`):**
- Finds the shell scroller using the **same selectors** as the globals.css "Dialog shell" rules (`SHELL_SCROLLER`).
- Exposes two host classes:
  - `is-scrolled`: body scrolled away from the top;
  - `has-more-below`: content hidden below.
- Re-resolves the scroller on DOM mutations (loading → loaded, `@if` branches, uploads).
- Uses a ResizeObserver for size changes and a captured `scroll` listener. Work is batched into one animation frame, and listeners are cleaned up via `DestroyRef`.

**globals.css:**
- `app-dialog-wrapper.is-scrolled .dialog-wrapper__header { box-shadow: var(--e-scroll-top) }`
- `app-dialog-wrapper.has-more-below` puts the shadow on `.dialog-sticky-band` if present, else on `.dialog-actions` (`--e-scroll-bottom`).
- The header, sticky band and footer are `position: relative; z-index: 1` so the shadow paints over the body.

**theme.css:** new `--e-scroll-top` and `--e-scroll-bottom` tokens, each with a light and a dark variant.

**Verified:**

| Position in body | Header shadow | Footer shadow |
|---|---|---|
| Top | no | yes |
| Middle | yes | yes |
| Bottom | yes | no |

### 14.3 Multi-group footer → one compact bar
Used by `live-stream-manage-dialog` and `live-stream-dialog`.

**Before:** `.dialog-actions--multi` stacked three rows (primary / ops / danger) at **129px**, with the primary actions on top.

**Now** it is one row: `[ danger │ ops ] ······ [ Close · Save ]`.
- The groups are moved visually with `order`; markup and screen-reader order are unchanged.
- `margin-inline-start: auto` pushes the primary group right.
- The hairline divider shows only at ≥768px (when groups wrap it would dangle).

**Result:** the footer is **49px** and the body gains 80px (627 → 707). On mobile the groups wrap cleanly.

### 14.4 Full dialog sweep (1440×900, automated + visual)

**Checks per dialog:** exactly one shell scroller, no nested scrollers, no horizontal overflow, no squeezed grid child, dialog and footer on screen, 16px body gutter.

**All passed:**

| Area | Dialogs |
|---|---|
| Tournaments | Add/Edit Tournament; Quick Match Details; Create/Edit Team; Add/Edit Interest Campaign |
| Tournament detail | Attach Teams; Edit Team (tournament); Schedule/Edit Match |
| Match controller | Manage Caption; YouTube Live Stream; Graphics Settings |
| Content | Add/Edit Hero Slide; Add/Edit Static Page; Add/Edit Highlight; Add/Edit Drama Serial; Bulk Import Episodes; Add/Edit Episode; Manage Post; Update Report Status |
| Users and players | Create/Edit Backoffice User; Import Players CSV; Add/Edit Player |
| Live streams | Create Live Stream; Quick Manage Live Stream (after the 14.3 fix); Create/Manage YouTube Stream Key |
| Ads | Add/Edit Brand Partner; Add/Edit Campaign; Add/Edit Creative |
| Engagement | Send Push Notification; Edit Push Template |
| Shop | Add Brand; Add/Edit Category; Add/Edit Vendor; Add/Edit Product; Order Details |
| Other | Support Message; Delete prompt (generic `prompt-dialog`) |

**Not openable locally, and why:** they use the same standard `.dialog-form` / `.dialog-body` + `.dialog-actions` structure as the dialogs that passed.

| Dialog | Reason |
|---|---|
| User Report | No data |
| Campaign submission manage / notes | No submissions |
| Vendor reason | Needs a vendor state transition |
| Avatar crop | Needs a picked file |

### 14.5 Concurrent Cursor edits (left intact; now documented in §5)
- Row actions sized to `--h-sm` (28px) with a `-6px` `.row-actions` offset so the first glyph sits under the "Action" caption.
- Hover chrome moved off `.row-actions …` onto `.row-action-btn` (applied by `app-row-action-button` via `class` / `styleClass`), so **tables and dialogs** share the same topbar-like hover (`n-10` / `n-90`; danger → `--danger-tint`).

**Checks:** lint ✅ · `check:icons` ✅ · `build:production` ✅ · unit tests 29/29 ✅
