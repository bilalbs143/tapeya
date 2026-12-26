# client UI Kit

**Source of truth** for how the `client/` app *looks*: tokens, type, radii, buttons, icons and the shared components in `client/src/shared/ui`. Page structure (shell modes, page types A–J, `DockScreen` / `PageDock` / `StickyActionBar`, keyboard contract, spacing roles) stays in [APP_REACT_PAGE_LAYOUT.md](./APP_REACT_PAGE_LAYOUT.md). Copy casing stays in [APP_REACT_COPY_CASING.md](./APP_REACT_COPY_CASING.md). When this doc and the layout doc touch the same thing, the layout doc owns structure and this doc owns appearance.

Runtime tokens: [`client/src/index.css`](../client/src/index.css). Class merging: [`client/src/shared/lib/cn.ts`](../client/src/shared/lib/cn.ts) (every custom token must be registered there or `cn()` drops one side of a conflict).

Audit that led to this kit: [ui-kit/AUDIT.md](./ui-kit/AUDIT.md).

---

## 0. Principles

1. **Phone first.** 98% of sessions are the Capacitor app. Design at 375×812, check 375×667 and 412×915, then `tab` (900) and `desk` (1200).
2. **Content is loud, chrome is quiet.** Match media, scores and people carry the screen. Bars, borders and labels stay low-contrast.
3. **One accent.** Brand blue for the one main action, the active tab and links. Green (`positive`) means *live / scored / success*, not "another primary".
4. **Sans for words, mono for numbers.** Montserrat for every title, label and sentence. IBM Plex Mono only for cricket data (scores, overs, player stats), prices, timers, codes and the small overline label (§2.3). Social counts (followers, likes, views) and handles stay sans with `tabular-nums`.
5. **Three radius tiers.** Control 10 · card 14 · sheet 20. Pills for status and avatars.
6. **Tap targets ≥ 44px.** The documented 36px exceptions are listed in §4.4.
7. **Tokens only.** No hex, no `text-[Npx]`, no `rounded-[Npx]`, no `shadow-[…]` in feature code. Media scrims are the one place raw `black/white` alpha is allowed (§1.4).

---

## 1. Colour

Two layers, unchanged: `:root` / `[data-theme='light']` hold runtime `--c-*` values; `@theme inline` maps them to Tailwind names. `[data-surface='navy']` forces the dark set on cricket chrome (match header, live card) in both themes.

### 1.1 Surfaces

| Class                 | Role                                                                   |
| --------------------- | ---------------------------------------------------------------------- |
| `bg-page`             | App canvas behind cards (desk gutters, feed gaps)                      |
| `bg-page-deep`        | Recessed wells: disabled fields, segmented tracks                      |
| `bg-surface`          | Cards, bars, sheets, the phone page body                               |
| `bg-surface-raised`   | Secondary buttons, icon wells, quiet chips, hover                      |
| `bg-surface-navy`     | Cricket chrome (inside `data-surface='navy'`)                          |
| `bg-surface-live`     | Live match card in the desk rail                                       |
| `bg-media-ink`        | Behind video / photos                                                  |
| `bg-veil*`            | Blurred bars (`veil`), media scrims (`veil-scrim`, stays dark in light) |

### 1.2 Text

| Class             | Role                                                  |
| ----------------- | ----------------------------------------------------- |
| `text-ink`        | Titles, values, active labels                         |
| `text-body`       | Body copy                                             |
| `text-muted`      | Secondary copy, labels, inactive tabs (AA on surface) |
| `text-dim`        | Placeholders, counters, timestamps (AA large only)    |
| `text-brand-text` | Brand as text (links, "View more", selected labels)   |
| `text-navy-text`  | Secondary copy on navy chrome                         |

### 1.3 Semantic

| Token                       | Fill (`bg-*`) use                    | Text use                                  |
| --------------------------- | ------------------------------------ | ----------------------------------------- |
| `brand` / `brand-hover`     | Primary CTA, active tab, selection   | `text-brand-text`                         |
| `positive` / `positive-2`   | Live dot, scored, success, go-live   | `text-positive-2` (hover/text only)       |
| `danger`                    | Destructive CTA, wicket              | `text-danger-text` (on surface), `text-danger-soft` (errors, on dark) |
| `warning` / `warning-soft`  | Warning wash                         | `text-warning-soft`                       |
| `like`                      | The liked heart only                 | —                                         |
| `sponsored`                 | Paid-placement disclosure only       | —                                         |
| `debug`                     | QA-only affordances, never product   | —                                         |
| `award-gold`                | Fan Awards only: trophies, winners, rank #1, award stages (`bg-award-stage`, `bg-award-sheen`). Never an action colour | `text-award-gold-text` |
| `award-accent`              | Fan Awards only: the category's colour (`--c-award-accent-1…5`, set by `categoryAccentStyle`) for edges, glyphs and light on award stages. Never text or an action | — |

Tints are opacity on the semantic fill: `/10` hover wash, `/12–/18` badge and selected wash, `/25` media danger. Keep to those steps.

### 1.4 Media scrims (the raw-colour exception)

Over photos and video only: `text-white`, `text-white/80`, `text-white/70`, `bg-black/45` (controls), `bg-black/55` (pills, view counts), `bg-white/15–20` (active media control). Nowhere else.

---

## 2. Typography

Font: **Montserrat** (400 / 500 / 600 / 700). Mono: **IBM Plex Mono** (400 / 500 / 700). 700 is the heaviest weight — 800 is not loaded (Montserrat 800 read as heavy at phone sizes and mono never had it).

### 2.1 Scale

The scale is the custom `text-*` set below and is the only set used in `client/src` (auth screens excepted). Tailwind's `text-xs`/`text-sm`/`text-base`/`text-lg`/`text-xl` and arbitrary `text-[Npx]` are not part of the kit — lint-by-review: a grep for them should return nothing outside `features/auth`. Sizes are fixed px tokens, tuned for 360–430px phones; don't scale them per breakpoint except through `type-page-title`.

| Class             | px / line | Role                                                          |
| ----------------- | --------- | ------------------------------------------------------------- |
| `text-4xs`        | 10 / 1.2  | Micro: tab-bar labels, badge text, counters. Never sentences. |
| `text-3xs`        | 11 / 1.3  | Overline, form labels, dense meta                             |
| `text-2xs`        | 12 / 1.4  | Meta, captions, helper and error text, timestamps             |
| `text-body-sm`    | 14 / 1.45 | Feed post text and captions, list titles, button and input text |
| `text-body-lg`    | 15 / 1.5  | Long-form body: descriptions, detail pages, field values      |
| `text-title-sm`   | 16 / 1.3  | Section headings, card and sheet titles, phone page titles    |
| `text-title`      | 20 / 1.25 | Desk page titles, dialog titles                               |
| `text-display-sm` | 24 / 1.2  | Profile name, hero titles, auth titles                        |
| `text-display`    | 28 / 1.15 | Big hero numbers, splash titles                               |
| `text-score`      | 34 / 1    | Live score                                                    |

Sizes are tuned for Montserrat, which reads about 1px larger than system fonts: headings use `title-sm` 16 so they don't shout, while `body-sm` stays at a whole-pixel 14 (the iOS / Material size for buttons, list titles and secondary body) for crisp rendering on 1× screens and readability outdoors. Use whole-pixel sizes only. Minimum readable size on phone is 11px, and sentences start at 12px.

- **10px (`text-4xs`)** — only inside a badge or pill, a counter or duration on media, `Avatar xs` initials, chart axis ticks and dense scorecard cells. Never a timestamp, handle, name, URL or meta line.
- **11px (`text-3xs`)** — single labels: `type-overline`, `Chip sm`, bottom-nav labels, mono data (overs, counters, URLs), short action links inside dense rows (Reply · Delete).
- **12px (`text-2xs` / `type-meta`)** — every sentence-length helper, hint, note, caption, timestamp and meta line.
- Numbers that sit on a title line (steppers, squad count, over totals) use `title-sm`; pad keys and photo "+N" overlays use `title`.
- Content titles under a video (episode, highlight) and product names use `title-sm` bold; status screens (Order Placed, Broadcast Ended, Toss) use `title` bold.

### 2.2 Weights

| Weight             | Use                                                          |
| ------------------ | ------------------------------------------------------------ |
| `font-bold`        | Page / section / card titles, display, scores, buttons, overlines, active tab. Heaviest weight — no `font-extrabold` / `font-black`. |
| `font-semibold`    | List titles, chips, inline emphasis, labels                  |
| `font-medium`      | Body copy, inputs, meta                                      |

### 2.3 Text roles (utilities)

Use these instead of re-assembling size + weight + tracking by hand. They set size, weight and tracking only, never colour, so colour composes (`type-section text-ink`). Don't add a `text-*` size or `font-*` weight on top of a `type-*` class.

| Utility             | Recipe                                                        | Use                                                  |
| ------------------- | ------------------------------------------------------------- | ---------------------------------------------------- |
| `type-page-title`   | `title-sm` 16 (phone) → `title` 20 (`tab`), bold, −0.015em     | `ScreenBar` title, hub titles                        |
| `type-section`      | `title-sm`, bold, −0.01em                                     | `SectionHeading`; feed / shop / profile sections     |
| `type-card-title`   | `body-lg`, bold                                               | Card and tile titles, sheet row titles               |
| `type-body`         | `body-lg`, medium                                             | Long-form body                                       |
| `type-meta`         | `2xs`, medium                                                 | Timestamps, "Sold by", counts beside text            |
| `type-overline`     | mono `3xs`, bold, uppercase, `tracking-eyebrow` (0.12em)      | Form labels, in-card group labels, data labels       |
| `type-stat`         | mono, bold, `tabular-nums`                                    | Scores, overs, prices, stat values (pick the size)   |

### 2.4 Hierarchy per surface

| Surface              | Title                                | Supporting                                  |
| -------------------- | ------------------------------------ | ------------------------------------------- |
| Page (`ScreenBar`)   | `type-page-title text-ink`           | subtitle `text-2xs text-muted`              |
| Section on a page    | `<SectionHeading>` (`type-section`)  | action: tertiary "View more"                |
| Form group (`FormSection`) | `type-section text-ink` — one level above field labels | `type-meta text-dim` |
| Group inside a card / table | `<SectionLabel>` (`type-overline text-muted`) | —                                 |
| Card / tile          | `type-card-title text-ink`           | `type-meta text-muted`                      |
| Sheet / dialog       | `DialogTitle` = `type-page-title` (17 phone · 20 `tab`) — no per-sheet overrides | `DialogDescription` = `text-body-sm text-muted`, sans |
| Empty / error state  | `text-body-lg font-bold`             | `text-body-sm text-muted`                   |
| Status screen        | `text-title font-bold tracking-tight` | `text-body-sm text-muted`             |
| Eyebrow / data label | `type-overline` — never hand-built from `text-3xs` + `tracking-eyebrow` + `uppercase` | — |

Casing follows [APP_REACT_COPY_CASING.md](./APP_REACT_COPY_CASING.md): Title Case for page, section and sheet titles; buttons and chips per that doc.

---

## 3. Shape, elevation, motion

### 3.1 Radii

| Primitive | px  | Semantic classes                                  | Tier        |
| --------- | --- | ------------------------------------------------- | ----------- |
| `xs`      | 6   | `rounded-chip` (tags, checkbox, score pips)       | tag         |
| `sm`      | 10  | `rounded-button`, `rounded-field`, `rounded-icon` | **control** |
| `md`      | 12  | `rounded-panel` (tiles inside a card, media wells) | inner       |
| `lg`      | 14  | `rounded-card` (cards, list groups, post media)   | **card**    |
| `xl`      | 20  | `rounded-sheet` (sheet top, dialogs)              | **sheet**   |
| `full`    | —   | `rounded-full` / `rounded-pill` (badges, avatars, top-bar circles, pill tabs) | pill |

`rounded-nest` (8) is for thumbs inside a `p-0.5` control shell only. Nested radius rule: inner = outer − padding (a `p-1.5` well inside a card is `rounded-[8px]` → use `rounded-nest`).

Don't use Tailwind's `rounded-lg` / `rounded-xl` / `rounded-2xl` in feature code — use the semantic names above.

### 3.2 Elevation

| Class              | Use                                                          |
| ------------------ | ------------------------------------------------------------ |
| *(none)* + border  | Default card: `border border-border` (light) — depth from fill and a hairline |
| `shadow-card`      | Floating cards over media / rails (desk), sticky promo cards |
| `shadow-pop`       | Menus, popovers, toasts, dialogs                             |
| `shadow-ring`      | 2px surface-coloured ring around unread dots and avatar badges |

Dark mode relies on fill steps; shadows are tuned dark already. No other shadows in feature code.

### 3.3 Motion

| Token                                        | Value                          | Use                                 |
| -------------------------------------------- | ------------------------------ | ----------------------------------- |
| `duration-120`                               | 120ms                          | Press, hover, colour                |
| `duration-180`                               | 180ms                          | State change, dialog, overlay       |
| `duration-240`                               | 240ms                          | Sheet, drawer                       |
| `ease-standard`                              | `cubic-bezier(0.2, 0, 0, 1)`   | Default                             |
| `ease-sheet`                                 | `cubic-bezier(0.32, 0.72, 0, 1)` | Sheets, drawers, toasts           |
| `animate-*` (overlay, dialog, sheet, menu, toast, drawer, collapse, shimmer) | see `index.css` | Radix `data-[state]` |

Press feedback: `active:scale-[.98]` on buttons, `active:scale-95` on icon buttons. Animate transform and opacity only; don't transition colours on theme flip. `prefers-reduced-motion` is honoured globally.

---

## 4. Buttons

Component: [`Button`](../client/src/shared/ui/Button.tsx). Links styled as buttons use `asChild`: `<Button asChild><Link to="…">…</Link></Button>`. Never nest a `<button>` in an `<a>`.

### 4.1 Hierarchy

| Variant      | Look                                       | Use                                                                  | Per screen |
| ------------ | ------------------------------------------ | -------------------------------------------------------------------- | ---------- |
| `primary`    | Brand fill, white text                     | The one main action (Save, Continue, Post, Create)                   | 1          |
| `secondary`  | Raised fill, hairline border, ink text     | Alternatives next to primary (Cancel, Edit Profile, Share)           | any        |
| `tertiary`   | No fill, brand text                        | Low-emphasis actions: "View more", "Skip", inline "Change"           | any        |
| `ghost`      | No fill, muted text → ink on hover         | Toolbar actions in dense rows, "Clear"                               | any        |
| `danger`     | Danger fill, white text                    | Destructive confirm (Delete, End Stream, Remove)                     | 1          |
| `positive`   | Green fill                                 | Go-live and scoring confirms only (Start Scoring, Go Live, Record)   | 1          |
| `outline`    | Brand hairline                             | *Deprecated* — use `secondary`                                       | —          |
| `link`       | Underlined brand text                      | Inline links inside sentences                                        | any        |

Rules:

- One `primary` per view (a sheet is its own view). Two equal choices = `secondary` + `primary`, primary on the right / bottom.
- Destructive actions ask first; the confirm is `danger`, the escape is `secondary`.
- Don't make a second CTA green to "stand out" — that's what `primary` is for.
- Icon + label: icon leads, sized by the button (`[&_svg]` handles it); don't pass `h-*`/`w-*` on the icon.

### 4.2 Sizes

| Size | Height | Text          | Icon | Use                                                          |
| ---- | ------ | ------------- | ---- | ------------------------------------------------------------ |
| `sm` | 36     | `body-sm` 14  | 16   | Inside rows and cards (Follow, Join), toolbars. See §4.4     |
| `md` | 44     | `body-sm` 14  | 18   | Default                                                      |
| `lg` | 48     | `body-lg` 15  | 20   | Sticky footer CTAs (`StickyActionBar`), auth                 |

`block` makes it full-width. `loading` shows a spinner and sets `aria-busy`.

### 4.3 Icon buttons

Component: [`IconButton`](../client/src/shared/ui/IconButton.tsx). `label` is required (it becomes `aria-label` and `title`).

| Variant       | Use                                              |
| ------------- | ------------------------------------------------ |
| `ghost`       | Default — headers, row actions                   |
| `subtle`      | Raised fill — top bar, standalone controls       |
| `outline`     | Hairline — over busy content on surface          |
| `danger`      | Destructive row action                           |
| `media` / `mediaActive` / `mediaDanger` | Over camera / video        |

| Size | Box | Icon | Use                                          |
| ---- | --- | ---- | -------------------------------------------- |
| `sm` | 36  | 18   | Dense rows, top bar (§4.4)                   |
| `md` | 44  | 20   | Default                                      |
| `lg` | 48  | 24   | Media controls, primary floating actions     |

`round` gives a circle; default is `rounded-icon` (10).

### 4.4 The 36px exceptions

Visual size may be 36px only in: the shell `TopBar` (needs room beside the wordmark on 360px phones), `ScreenBar` actions, in-row actions (`Button size="sm"`, `IconButton size="sm"`) and chips. Each must keep ≥ 8px between neighbours so the effective target is ≥ 44px. Everything else is ≥ 44px.

---

## 5. Icons

One stroke family in [`shared/ui/icons`](../client/src/shared/ui/icons): 24×24 viewBox, `stroke="currentColor"`, round caps and joins. Screens import named `*Icon` components; new glyphs go there as files.

### 5.1 Sizes

| `size` | px | Default stroke | Context                                             |
| ------ | -- | -------------- | --------------------------------------------------- |
| `4xs`  | 10 | heavier        | Inside badges and media pills (`LiveBadge` eye, play glyph on a tile) |
| `3xs`  | 12 | heavier        | Inside 20–24px controls (checkbox tick, clear ×), inline with `3xs` text |
| `2xs`  | 14 | heavier        | Inline with `2xs`/`body-sm` meta, row actions, alerts, select chevron |
| `xs`   | 16 | 2.2            | Inside `sm` buttons, inline with `2xs`/`body-sm` text, chips |
| `sm`   | 18 | 2.0            | Inside `md` buttons, list trailing, top bar         |
| `md`   | 20 | 1.9            | List leading, `md` icon buttons, empty-state wells  |
| `lg`   | 24 | 1.8            | Bottom nav, media controls, `lg` icon buttons       |
| `xl`   | 28 | 1.7            | Feature tiles, hero glyphs                          |
| `2xl`  | 32 | lighter        | Empty / success wells                               |
| `3xl`  | 36 | lighter        | Status-screen hero (Order Placed)                   |

The stroke follows the size (`ICON_STROKE` in `Icon.types.ts`) so small icons don't look thin and large ones don't look heavy. Pass `strokeWidth` only for an intentional emphasis state (e.g. a filled/selected nav glyph). Don't size icons with `h-*`/`w-*`/`size-*` or `h-[Npx]` classes and don't pass `strokeWidth` for size — use `size`; a grep for either outside `features/auth` returns nothing.

### 5.2 Colour

Icons inherit `currentColor`. Use `text-muted` for decorative leading icons, `text-ink` for actionable ones, `text-brand-text` for selected. Semantic aliases exist: `text-icon-default`, `text-icon-muted`, `text-icon-brand`, `text-icon-danger`.

---

## 6. Core components

All live in `client/src/shared/ui` (barrel: `@/shared/ui`) or `client/src/shared/layout`. Variants use `cva`; caller `className` overrides via `cn()`.

| Component | Contract |
| --- | --- |
| `Button`, `IconButton` | §4 |
| `Chip` / `ChipRow` | Filters and toggles. `sm` 32 · `md` 36 · `lg` 44. Selected = brand wash + brand border (never colour alone). `rounded-field`. Rows scroll horizontally. |
| `Badge` | Status pills, `rounded-full`, `text-4xs`/`2xs` bold. Variants brand · positive · danger · warning · gold (winners only) · neutral · navy. `LiveBadge` for live. |
| `Card` (+ `CardHeader/Title/Description/Content/Footer`) | `rounded-card`, `bg-surface`, hairline `border-border`. Padding `p-4` (phone) — `CardHeader` / `CardContent` own it. `navy` for cricket chrome. |
| `ListGroup` + `ListRow` | **The** list row — people, teams, search results, pickers, menus, nav lists (`to` renders a router link). 56px min, `px-3.5 py-2`, `leading` (Avatar / icon well), title `body-sm` bold, subtitle `type-meta`, `trailing`, `chevron` (icon, never a `›` character), `selected` = `bg-brand/12` + ✓ and announces `aria-pressed` (pass `selected` on every row of a pick list, `false` included). Group rows in one `ListGroup` card with hairline dividers — never a stack of separately bordered row cards. Row action = quiet brand text (`Add`, `Pick`) or `Button variant="tertiary" size="sm"`; never a solid button per row. |
| `SectionHeading` | Section title on a page: `type-section`, optional `action` (tertiary "View more"). 36px row + `mb-1` = 12px from title text to content; the heading owns that space, so its parent adds no `gap` between heading and content. Sections stack with the layout doc's hub gap. |
| `SectionLabel` | Overline group label inside a card, form or table (`type-overline text-muted`). Not for page sections. |
| `ScreenBar` | Layout doc §6. Phone: 40px back, `type-page-title`, `2xs` subtitle. `tab`: large static title. |
| `Tabs` | `underline` for page panes (44px triggers, `body-sm` semibold, colour + 2px underline mark active; place full-bleed with no wrapper padding/border — first label lands on the 16px gutter; scrolls sideways when needed; `divider={false}` over media), `segmented` for 2–4 short options inside a page, `chip` for filter-like panes, `pill` on media. Focus ring is keyboard-only and drawn inside the trigger so scroll rows never clip it; don't override list padding, borders or trigger weight per screen. |
| `Input` / `Textarea` / `Select` / `DatePicker` | 48px, `rounded-field`, `body-lg` value text, `type-overline` label (via `FieldLabel`), `2xs` helper / error. Read-only (prefilled) inputs get a `surface-raised` fill from the component. Callers pass only layout (`min-h-*` on a Textarea) — never height, radius, padding or text size. |
| `SearchBar` | The one search field — pages, sheets, pickers (the Shop search). One size, 48px (no `size` prop), `rounded-field`, icon left, clear button when filled. No hand-rolled `<input>` + `SearchIcon`, no pill-shaped or 36px search boxes. |
| `Avatar` | People `rounded-full`, teams / stores `crest` (`rounded-icon`). Every initials circle is an `Avatar` — no hand-rolled `grid h-9 w-9 rounded-full` initials. |
| `Chip` / `ChipRow` (selection) | One selected look for every choice control: brand border + `bg-brand/12`. Solid `bg-brand` is for primary actions only, not for a selected option. Filter strips = `Chip size="sm"` in `ChipRow`. Option sets in sheets (no-ball type, runs, zones, groups) = `Chip size="lg"` (44px); numbers add `font-mono`; long labels in a grid use `wrap`. |
| `ChoiceCard` + `ChoiceCardGroup` | Single choice with 2+ lines (toss side, Bat/Bowl, Award/Draw, stream orientation, tournament structure, crease slot, broadcast theme, who is out). `rounded-field`, same selected look as `Chip`. Mutually exclusive sets sit in `ChoiceCardGroup` (`role="radiogroup"`, arrow keys); cards default to `role="radio"` + `aria-checked`, `mode="toggle"` for independent tiles. `tone="danger"` for destructive picks (who is out) — danger border + `/12` wash. |
| `RadioGroup` + `RadioItem` | Single choice from a list of reasons / outcomes (end reason, then, winner, break type). Title `body-sm` semibold, description `type-meta`. No hand-rolled radio dots. |
| `SwitchRow` | Title + hint + switch, whole row toggles. `boxed` in sheets / forms, unboxed inside a card. |
| `EmptyState` | Every "nothing here" — `size="sm"` in panels / sheets, `framed` for a dashed slot among cards. Inline centred `<p>` empties only for an empty row inside a dense table. |
| `addTileClass` | Dashed "add / upload" tile: 48px, `rounded-field`, `body-sm` semibold, `PlusIcon size="xs"`. Exported from the barrel. Round avatar slots compose it: `cn(addTileClass, 'h-20 w-20 rounded-full px-0')`. |
| `EmptyState` / `ErrorState` / `Skeleton*` | Layout doc §7. Icon well 44px `rounded-icon`, title `body-lg` bold, description `body-sm` muted. Skeletons use the radius of what they replace. |
| State actions | Pass `primaryAction` / `secondaryAction` (`{ label, to \| onClick }`) — never build buttons. The state draws them: `md`, one button at natural width (min 160), two stacked at one width (max 280), main first. Empty: `primaryAction` = the user's next step (filled), `secondaryAction` = a way out (outline, alone when there is no next step). Error: Try Again, `secondaryAction` and Dismiss are all outline. |
| `StickyActionBar` | Layout doc §5. CTAs `size="lg"` `block`. |
| `Alert` | Inline notices. Tone = semantic colour, `rounded-panel`. |
| `DropdownMenu`, `Popover`, sheets / dialogs | `shadow-pop`; menus `rounded-panel`, sheets `rounded-sheet` top corners, 20px (`px-5`) content inset, 40px close button. A full-bleed coloured header inside a sheet needs `shellClassName="overflow-hidden"`. |
| Lists inside sheets / cards | Use `ListRow`. Custom rows (squad XI with C / WK + switch) keep its rhythm: ≥ 56px, name `text-body-sm font-bold`, meta `type-meta`, dividers `divide-border-subtle`. Dense score tables are the exception (smaller type by design). |

Don't hand-roll a bordered rounded box that is really a `Card`, a header that is really a `ScreenBar`, a "MONO UPPERCASE" heading that is really a `SectionHeading`, or a `<button>` that is really a `Button`/`IconButton`.

---

### 6.1 Dialogs and bottom sheets

`BaseDialog` is a bottom sheet on phones and a centred dialog from `tab`. Every dialog is built from the same parts, in this order:

| Part | Role |
| --- | --- |
| `DialogHeader` | Title + one-line description. Pinned; gets a hairline once the body scrolls. Pinned controls (search, chips) go here, each with `DIALOG_HEADER_ROW` so it spans the close button's gutter only when that button shows. |
| `DialogForm` | Wrap body **and** footer when the sheet submits, so Enter submits and the footer button is a plain `type="submit"` (no `form=`). A footer outside the form leaves the body as the form's last child, and both pad the home indicator. |
| `DialogBody` | The **only** scroller. `gap-4` between blocks; bottom padding clears the home indicator when it is the last part. |
| `DialogSection` | Overline-labelled group inside the body (`tone="danger"` for destructive groups). Use with `ListGroup` + `ListRow` for menus. |
| `DialogFooter` | Docked actions: Cancel (`secondary`) left, one primary right. |

Types, so a new dialog copies the closest one:

| Type | Shape | Examples |
| --- | --- | --- |
| Confirm | Header + Footer, no body | `ConfirmDialog`, App Update, Super Over choose |
| Choice | Header + Body of `Chip size="lg"` + Footer | No Ball, Wide, Penalty, Zone, `CustomRunsDialog` |
| Form | Header + `DialogForm`(Body + Footer) | Edit Ball, End Match, Wicket, Edit Fixture |
| Menu / picker | Header + Body of `DialogSection`s / `ListGroup`; no footer | Match Actions, More, Overflow, Crease Setup |
| Summary | Hero inside the body, then Footer | Wicket Summary |
| Full height | `<BaseDialog fullHeight>` | Declare Squad |

Rules:
- No `max-h-*`, `overflow-y-auto` or `contentClassName` sizing inside a dialog. The sheet caps itself at 92dvh and the body scrolls. (Reel comments keep a fixed half height on purpose, over the video.)
- Description: one short sentence, sentence case, under ~60 characters. No "Pick X, then Y, then confirm." walkthroughs; the controls say that.
- Shared dialogs live once: custom runs = `CustomRunsDialog` (pad + Edit Ball).

## 7. Do / don't

| Do | Don't |
| --- | --- |
| `<SectionHeading action={…}>Most Popular</SectionHeading>` | `<span className="font-mono text-4xs … uppercase">MOST POPULAR</span>` |
| `type-overline` for a field label | `font-mono text-4xs font-bold tracking-[.1em] uppercase` |
| `Button size="lg" block` in a sticky footer | `className="h-12 w-full"` on a raw `<button>` |
| `<SearchIcon size="sm" />` | `<SearchIcon className="h-3.5 w-3.5" strokeWidth={1.9} />` |
| `<SearchBar value onValueChange label placeholder />` | A hand-rolled `rounded-full` box with `<SearchIcon>` + raw `<input>`, or `<Input placeholder="Search…">` |
| `<Input label=… />` as-is | `className="h-12 rounded-panel"`, `text-2xs`, `p-3` on fields |
| `rounded-card` | `rounded-2xl`, `rounded-[18px]` |
| `divide-y divide-border-subtle` | Bare `divide-y` / `border` relying on the default colour (a base rule now defaults it to the subtle hairline, but name the colour) |
| `type-meta` for venues, roles, sponsors, places | `type-overline` / mono caps for names (they truncate and read as code) |
| `shadow-ring` | `shadow-[0_0_0_2px_var(--c-surface)]` |
| Mono for `142/3 (18.4)`, `PKR 9,500`, `02:14` | Mono for names, handles, body copy, page titles |
| One `primary` per view | Green CTA next to a blue one |

---

## 8. PR checklist (add to the layout checklist)

- [ ] No hex, `text-[…]`, `rounded-[…]`, `shadow-[…]`, `tracking-[…]` in feature code
- [ ] Titles use `ScreenBar` / `SectionHeading` / `type-*`; mono only for numbers and overlines
- [ ] Buttons: one primary; sizes from §4.2; icon-only controls are `IconButton` with `label`
- [ ] Tap targets ≥ 44px or a listed §4.4 exception with spacing
- [ ] Icons sized with `size`, no ad-hoc `strokeWidth`
- [ ] Every `border` / `divide-*` names its colour
- [ ] `font-bold` (700) is the heaviest weight — no `font-extrabold` / `font-black`
- [ ] Checked at 375×812 light + dark, and at `tab`
