# client UI audit (Dec 2026)

Input for [APP_UI_KIT.md](../APP_UI_KIT.md). Counts are over `client/src/**/*.{ts,tsx}` (432 TSX files). Screens were reviewed at 375×812 (light and dark) against the local API with a fresh test account, and the rollout was also checked at 320, 360, 412×915, 900 (`tab`) and 1280 (`desk`).

## Rollout status

- Done: tokens, `cn` groups, `Button`/`IconButton`/fields/states, `ScreenBar`, `TopBar`, `SectionHeading`/`SectionMore`, icon stroke compensation; ~180 hand-rolled mono eyebrows → `type-overline`; 52 icon `h-*`/`w-*` overrides → `size`; 71 call-site `strokeWidth` overrides removed; Button className overrides (39 files); arbitrary `text-[Npx]` and `tracking-[…]` replaced outside auth.
- Pass 2 (seeded data via `ScoringDemoSeeder`, every screen walked at 375×812 light + dark):
  - Root cause of black list dividers: Tailwind v4 defaults `border`/`divide` colour to `currentColor`; a base rule in `index.css` now defaults to `--c-border-subtle`, and the 3 colourless `divide-y` lists name their colour.
  - Shared `TabsTrigger` is the kit tab (44px, `body-sm`); 6 hand-rolled tab strips stripped back to it. Desktop top bar icons on `size`. `RankingSection` uses `SectionHeading`.
  - Sheets: `DialogTitle` = `type-page-title`, `DialogDescription` sans, 40px close, 20px inset; mono-caps descriptions removed from 8 scoring sheets.
  - Names / venues / roles / sponsors moved from mono caps to `type-meta` (workspace, toss, scorer header, squad + crease sheets, cards).
  - Layout bugs fixed: Start Match date/time crushed (venue now full row), workspace step label wrap, wicket button wrap on free hit, SR column overlap, wicket summary square corners, crease slot label wrap, composer background hint.
  - 90 small-text `font-extrabold` → `font-bold`; all stray `rounded-lg/md/xl/2xl` → tokens; `FormSection` titles promoted above field labels; QuickMatch setup buttons → `Button`.
  - Declare Squad row rebuilt on the list-row standard: full-width name, C / WK chips + role (`RHB`/`LHB`) on line 2, Playing XI `Switch` (no tinted cards, no Play/Bench segment); side chips read `4/11 · C, WK needed`; sheet body fills the sheet. Squad editor and admin pick rows aligned to the same rhythm.
  - Inputs: every search is `SearchBar` (Declare Squad's pill box, Select Batsman's 36px `sm`, seller products and Quick Match player lookup moved over). Ad-hoc field overrides (`h-12 rounded-panel`, `text-2xs`/`body-sm`, `p-3` on `Input`/`Textarea`/`DatePicker`) removed in 15 files; read-only inputs styled by `Input`. Left on purpose: auth fields, comment/chat composers, reel caption, scoring pad run entry and target stepper (big mono numerals), cart qty select, file/colour inputs.
  - Pass 3 — same element, many builds (inventory of every JSX element by class, grouped by family; one standard picked per family):
    - Selection: 5 selected looks (solid `bg-brand`, `bg-brand/10`, `/12`, `/14`, `/16`, border-only), 4 radii, heights 32–64 → one look (brand border + `/12`). 7 filter strips → `Chip sm`; 17 sheet options → `Chip lg`; 5 hand-rolled radio rows → `RadioGroup` (the kit one was used once); 8 card choices → new `ChoiceCard`.
    - `ListRow` existed but no feature used it → updated to the list standard and adopted for search results, pickers, team results and the match menu; separately-bordered row stacks (tournament squad, match menu) → one grouped list; solid per-row `Pick` buttons → quiet brand text.
    - `SwitchRow` existed, used twice; 5 hand-rolled switch rows moved to it. 5 initials circles → `Avatar` (crest for teams / stores). Inline `<p>` empties and dashed empty boxes → `EmptyState` (`framed`). 6 dashed add tiles → `addTileClass`. 9 text `›` arrows → `ChevronRightIcon`. 4 more mono-caps sheet subtitles removed; 2 list containers on `rounded-panel` → `rounded-card`; list-row names `text-xs` → `body-sm` and mono meta → `type-meta` in 10 lists; colour fields → `FieldLabel` + 48px; reaction pills off arbitrary sizes.
  - Raw `<button>` audit: 189 total; 10 look like buttons, 8 are intentional custom controls (pad keys, toggle chips, dashed upload tiles, CTA over video), 2 converted.
  - Pass 3b — after an external review (Cursor): Wicket "who is out" → `ChoiceCard tone="danger"`, fielder list / MOTM picker / squad search hits / Seller Hub nav / delete-account row → `ListRow`; Overflow sheet's local `ListRow` (same name, different API) removed; Report reasons → `RadioItem`; Manage Team search → `SearchBar`; bare `<p>` empties in Quick Match / Declare Squad / Admin Action → `EmptyState`, broadcast session error → `ErrorState` with retry; ChoiceCard sets → `ChoiceCardGroup` radiogroup; `ListRow selected` announces `aria-pressed`; `Chip`/`ChoiceCard` lock their ARIA after prop spread; `SearchBar size="sm"` (36px) removed; `addTileClass` in the barrel; `SwitchRow` disabled 60 → 40; selected washes `/10`·`/16` → `/12` (crease bowler, MOTM, media actions, admin pick row); icon scale gained `4xs`–`2xs` and `2xl`/`3xl`, and all 60 `h-*`/`strokeWidth`/`h-[Npx]` icon overrides moved to `size`; comment bodies 12/11 → 14/12, FOW line, rotate hint, ad CTAs and "Tap for Sound" pills 11 → 12; Match State "Award 1 point each" hint was cut off mid-sentence — fixed.
    - Still intentional: the Overflow sheet's two-column action tiles (actions, not choices); WhatsApp contact card on Support (branded CTA, not a list row); `ScheduledMatchRow` (a match card with a chevron, not a list row); `BottomNav`/drawer active `/16` (nav state, not selection); solid `TimePicker` slot and C/WK role toggles; Zone picker wagon-wheel geometry; reaction pills on the public tournament page.
- Left on purpose: `BallChip`/`LiveBadge` sizes; mono data lines (times, overs, order codes); reel caption/text shadows over video; tab underline `shadow-[inset…]` on media tabs.
- Not UI (logic, seen while testing, not changed): Replace Batsman lists the out batter and the non-striker as "yet to bat"; wicket sheet says "Over 0 · Ball 4" where the "…" sheet says "Over 1 · Ball 3"; Scorecard/Balls tabs open on the empty 2nd innings; public tournament "Live" tab empty while its match is live.
- Not reachable on web: Go Live (native-only gate) and the watch player (needs a live stream).

## What's already good

- Colours are almost fully tokenised: only 4 files carry hex (`AuthScene`, `StatsPanel`, `CreatePostFormBody`, `ChatDock`), and the light/dark/navy layering is sound.
- Radii are tokenised too: zero `rounded-[…]` arbitrary values; 820 uses of semantic radius classes.
- Layout contract (`DockScreen` / `PageDock` / `StickyActionBar`, keyboard inset) is documented and followed: 66 files use `ScreenBar`/`DockScreen`.
- Components use `cva` + `cn` (tailwind-merge) like Dealiist.

## Findings

### T1 · Two parallel type scales, and too small at the bottom (high)

- Custom scale: `text-4xs` 9px (250 uses), `text-3xs` 10.5px (219), `text-2xs` 11.5px (286), `text-body-sm` 13px (107).
- Tailwind defaults used alongside: `text-xs` 12px (131), `text-sm` 14px (91), `text-base` (13), `text-lg` (5), `text-xl` (2).
- Result: 11.5 vs 12 and 13 vs 14 sit side by side for the same role (e.g. `Tabs` underline uses `text-xs`, `ListRow` subtitle `text-2xs`).
- 9px is below a readable floor on phones and is the most-used size in the app (mostly mono uppercase labels).
- 5 arbitrary sizes: `text-[11px]` ×2, `text-[10px]`, `text-[12.5px]`, `text-[22px]`, `text-[27px]`.

### T2 · Mono uppercase is the default "heading" (high)

- `font-mono` appears 469 times; 236 lines combine it with `uppercase`; 72 feature files hand-roll `font-mono … tracking-eyebrow uppercase` (86 of them at 9px).
- Page titles on phone are an 11.5px mono uppercase eyebrow ([`ScreenBar.tsx:62`](../../client/src/shared/layout/ScreenBar.tsx)) — the page title is smaller than its own subtitle's visual weight.
- Section headings disagree: Home "EXPLORE"/"REELS" are grey 9px mono, Shop "MOST POPULAR" is black ~12px mono with wide tracking ([`ShopHomeBody.tsx`](../../client/src/features/shop/ui/ShopHomeBody.tsx), [`HomeSections.tsx`](../../client/src/features/feed/ui/home/HomeSections.tsx), [`ReelBand.tsx`](../../client/src/features/feed/ui/ReelBand.tsx)).
- Handles (`@uikit`), profile stats and prices render in mono, which reads as code next to Montserrat names.
- 10 ad-hoc tracking values (`tracking-[.06em]` ×16, `[.1em]` ×10, `[.12em]` ×8, `[.04em]`, `[.13em]`, `[.22em]` …) beside the `tracking-eyebrow` token.

### T3 · Weights skew heavy (medium)

`font-bold` 526, `font-semibold` 223, `font-extrabold` 170, `font-medium` 65. Extrabold appears on small card titles and labels, flattening hierarchy.

### R1 · Radii: sharp controls, round cards (medium)

Chip 4 · button / field 8 · icon / panel 12 · card 16 · sheet 20. Controls feel sharp next to 16px cards; auth uses `rounded-panel` (12) inputs while the shared `Input` uses `rounded-field` (8). Stray Tailwind radii in features: `rounded-lg` ×5, `rounded-md` ×4, `rounded-xl` ×3, `rounded-2xl` ×3, `rounded-sm` ×3. `cn()` doesn't register `button`, `pill`, `nest`, so `cn('rounded-button', 'rounded-full')` keeps both.

### B1 · Buttons below 44px, unclear hierarchy (high)

- [`Button.tsx`](../../client/src/shared/ui/Button.tsx): `sm` 32, `md` 40, `lg` 48. Default `md` is under 44.
- [`IconButton.tsx`](../../client/src/shared/ui/IconButton.tsx): `sm` 32, `md` 40, `lg` 44.
- Top-bar circles are 32px ([`TopBar.tsx:116-138`](../../client/src/shared/layout/TopBar.tsx)); `ScreenBar` back is 32px.
- `positive` (green) is used as a main CTA 8 times next to blue primaries. `variant="secondary"` 97 vs `primary` 6 (most primaries rely on the default).
- No tertiary/text variant: "View More ›" links are hand-rolled per feature.
- 189 raw `<button>` elements; many are legitimate custom hit areas (cards, tiles), but toolbars and footers re-create `Button` styles.

### I1 · Icon stroke and sizing drift (medium)

- Icon files default to 1.6–3 stroke; call sites pass 10 different `strokeWidth` values (2 ×33, 1.9 ×32, 2.2 ×30, 1.8 ×14, 2.4 ×12, 2.6, 3, 3.5 …).
- Icons are often sized with `className="h-3.5 w-3.5"` on top of `size="xs"` (16px), giving 14px icons with a stroke tuned for 16.

### S1 · Shadows and one-offs (low)

11 `shadow-[0_…]` and 7 `shadow-[inset…]` arbitrary values; the 2px surface ring for unread dots is copied 4+ times.

### L1 · Layout / screen issues seen at 375×812

- Profile header sits flush under the top bar with no top padding; stats row baselines don't align.
- Empty states float mid-page with a different title size per screen.
- Shop product cards: price in mono at title size competes with the product name.
- Feed media card action row icons at 20px with counts in sans, view-count pill in mono.

## Fix map

| Finding | Kit fix | Where |
| --- | --- | --- |
| T1 | Scale floor 10/11/12, `body-sm` 14 (= `text-sm`), `2xs` 12 (= `text-xs`), `title` 20, `display-sm` 24 | `index.css` tokens |
| T2 | `ScreenBar` sans title; `SectionHeading`; `type-*` roles; mono only for numbers + overline | `ScreenBar`, `SectionHeading`, `index.css`, rollout |
| T3 | Weight rules §2.2 | rollout |
| R1 | Control 10 · panel 12 · card 14 · sheet 20 · tag 6; `cn` registers all radii | `index.css`, `cn.ts` |
| B1 | Button 36/44/48, IconButton 36/44/48, `tertiary`, `positive` rules, top bar 40 | `Button`, `IconButton`, `TopBar`, `ScreenBar` |
| I1 | `ICON_STROKE` by size; drop `h-*`/`w-*` on icons | `Icon.types.ts`, icon files, rollout |
| S1 | `shadow-ring` token | `index.css`, rollout |
| L1 | Per-screen fixes | rollout |
