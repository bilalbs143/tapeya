# Fan Awards – Implementation Plan

Companion to [FAN_AWARDS_DESIGN.md](FAN_AWARDS_DESIGN.md). The design is the contract; this file records how it maps onto the codebase, decisions taken while building, and the phase order.

## Status (2026-12-16)

All six phases are implemented on `develop` (uncommitted at time of writing):

| Phase | Where | Verified by |
|---|---|---|
| 0 Device id | `client/src/shared/native/deviceId.ts`, `baseApi.ts`, `@capacitor/device` (Android + iOS pods synced) | `deviceId.test.ts` |
| 1–2 API | `api/app/{Models,Services/Award,Http/Controllers/*/Award*,Enums/Award}`, migration `2026_12_16_100000` | `tests/Feature/Award/*` |
| 3 Backoffice | `backoffice/src/app/pages/fan-awards/`, `services/award-show.service.ts` | lint, tsc, `ng build`, manual click-through (create → announce) |
| 4 Client | `client/src/features/awards/`, nav entry (Main group), deep links `/awards`, `/awards/:slug`, `/awards/:slug/c/:categoryId`, `…/n/:nomineeId` | vitest, lint |
| 5 Ceremony | `revealNext`, `AwardCategoryRevealed`, client channel hook | feature + unit tests |
| 6 Push | `AwardShowStatusPushListener`, templates migration `2026_12_16_100100` | `AwardPushTest` |

## Codebase mapping

| Design assumption | Codebase reality | Decision |
|---|---|---|
| "Phone-verified" voter | No `phone_verified_at`. Login is OTP-only (`auth/verify-otp`). | Eligible = authenticated **and** `status === active`. |
| "Banned / suspended" | `UserStatusEnum`: `verification_pending`, `active`, `blocked`. | Anything not `active` is ineligible. |
| Test phones excluded | `OtpSettings::testPhoneNumbers` | Reuse; compare normalised phones. |
| Auto-engagement pool excluded | `AutoEngagementUserPool::containsUserId()` | Reuse. |
| `X-Device-Id` | Read by `PostViewService`; client never sent it. | Phase 0: client sends it on **every** request. |
| `X-Platform` | Sent by `client/src/shared/api/baseApi.ts` | Vote requires `ios` / `android`. |
| Public Reverb channel | `realtime.ts` supports `echo.channel()` | `awards.show.{id}` (public, no auth). |
| Mobile app | `client/` ships; `app/` is legacy | All app work in `client/`. |
| Backoffice pattern | Interest campaigns: list → detail shell → tabs | Same structure under `pages/fan-awards`. |
| Media | `MediaRegistry` + `admin/media/{type}/{id}/{field}` | Types `award-show` (cover), `award-sponsor` (logo). |
| Mass push | `admin/push-notifications/send` | Phase 6 reuses the existing push pipeline. |

## Decisions taken while building

- **Viewer state is its own endpoint.** `GET awards/{slug}` is identical for everyone; `GET awards/{slug}/me` returns `{ can_vote, reason, reason_message, votes: { categoryId: nomineeId } }`.
- **Caching (`App\Support\Award\AwardCache`).** Hub and show documents are cached for 30 s. Any model write to a show / category / nominee / sponsor bumps that show's cache version **after commit** (model `saved`/`deleted` hooks), so edits, transitions and ceremony reveals are visible on the next request. Votes never invalidate (no live tallies in public). The TTL only bounds how late the time-based `voting_open` flag flips. Raw `DB::table()` writes bypass invalidation — always go through the models.
- **Ceremony broadcast is best effort.** A reveal is committed first; if Reverb is down the error is reported, the request still succeeds, and apps pick the winner up on refetch.
- **Error types** follow `ApiErrorCatalog` (upper-case): `AWARD_VOTE_USER_EXISTS` (409), `AWARD_VOTE_DEVICE_EXISTS` (409), `AWARD_VOTE_NOT_ALLOWED` (422).
- **Race safety:** votes rely on the unique indexes; duplicate-key → 409. No check-then-insert.
- **Auto close:** `awards:close-expired` runs every minute; the vote window is also enforced at vote time.
- **Snapshots:** taken for every nominee at `voting_open`, and on add for curated nominees added later.
- **Ranking at announce:** opted-out nominees get `vote_count` but no `rank` and cannot win. Dense rank by `SUM(weight)`. Ops confirms winners per category (ties → several winners allowed).
- **Edit rules** live in one class (`AwardEditPolicy`) used by every admin write.
- **Auto-engagement pool is not an eligibility filter.** `AutoEngagementUserPool` is `MOD(user_id,10) < 8`, i.e. ~80% of real users, not bot accounts. The design's intent ("auto-engagement never touches awards") holds because auto-engagement has no awards code path.
- **Eligible voter** = `type user` + `status active` + not an OTP test phone + native app (`X-Platform` ios/android) + `X-Device-Id` present.
- **Voting opens** only when every fan_vote category has ≥ 2 active nominees (`awards.min_fan_vote_nominees`).
- **Zero-vote fan_vote category** needs an explicit ops pick at announce; ties without a pick become joint winners.
- **Curated-only shows** snapshot the roster at announce.
- **Timeline validation** compares against the stored date when a PATCH sends only one side.
- **Slug** is editable only while draft (shared links); **ceremony** toggle is frozen once announced.
- **Duplicate** is a page, not a dialog (`backoffice/.../award-shows/duplicate-show/`). The draft lives in `AwardShowCopyStore` until one request creates the show; new images are uploaded after it, matched to rows by order. Images are copied before the transaction, and those copies are deleted if it fails.
- **Push:** `AwardShowStatusPushListener` sends to everyone on `voting_open` (`award_voting_open`) and on `announced` (`award_results_announced`), deep link `/awards/{slug}`. Ceremony shows skip the results push (winners are revealed live). If voting is opened ahead of `voting_opens_at`, the voting push waits until then (see *Voting push* below). Ops can switch either off by deactivating its template in Push Templates; templates are seeded by migration `2026_12_16_100100_seed_award_push_templates`.
- **App flow: hub → lobby → category → vote.** The hub features one show as a full-width poster: the open show closing soonest that still needs this viewer's vote, else the top one by `hub_priority`. The rest are grouped by `groupHubShows` into Vote Now, Coming Soon, Winners Soon and Winners Announced, then Past Shows. Every show below the poster uses one card (`AwardStageCard`): name, the viewer's ballot progress, and a strip with categories, nominees and the clock or announce date. Only the poster has a button. The emblem tells the stage: medal (voting or coming), sealed envelope (winners soon), trophy in a laurel (announced and past). A show cover replaces the emblem. No player photos or winners on the hub, on purpose: they made it too busy. The show page is a lobby (hero, timeline, category cards) with no voting. **Your Ballot** draws the vote as an over: one ball per fan-vote category, filled once voted; only for an eligible viewer while voting is open.
- **Home shortcut.** Phone Home's quick links end with Awards (`useAwardsEntryPath`), the phone's only menu link; from 900px up, where the quick links are hidden, the side menu has Fan Awards below Rankings: it opens the show directly when exactly one is active (winners not out yet), else the hub. Also the hub while loading or after an error.
- **Category identity.** Each category has one accent colour, `color` when staff picked one (lightened if too dark for a dark stage; all are darkened on a light one), else one of five by its position in the show (`categoryAccentStyle`; the backoffice repeats the five in `award-color-picker.component.ts`), and an icon (`CategoryGlyph`): the one staff picked, their own uploaded SVG, or by default one from keywords in the title (`categoryGlyphKind`; trophy when unknown). An icon name the app doesn't know also falls back to the title. Uploaded SVGs are only used as a mask filled with the accent, so they can't run code. The built-in drawings exist twice: `CategoryGlyph.tsx` in the app and `award-icons.ts` in the backoffice; a new one also needs a case in `AwardCategoryIconEnum`. It lights the card, the ballot ball and the category page. The show's theme still lights the hub poster, the hub cards and the lobby hero. Accents are decoration, never text or a button.
- **Category page.** Scoreboard header, one portrait spotlight (Swiper, as on the home carousel; swipe, or drag with a mouse) and below it a line-up strip that highlights the current player, scrolls to keep them centred, and jumps to a tapped one. Previous / next arrows sit at the two ends of the strip and stop at the first and last player rather than loop. No grid or search: categories are small, and a nominee link opens straight on that player. One Vote button, in the footer, acts on the spotlighted player. `AwardVoteSheet` holds the whole vote (check → Lock In Vote → Vote Recorded, then Share Pick / Next Category). Vote counts stay hidden until results are visible.
- **Consistency rules.** Hub and show page share `AwardPoster`. Every page header reads "Fan Awards" over the show name. Winner states are gold, the viewer's own vote is brand blue. One wording each: "Vote Now", "Your Vote", "Fan Vote" / "Panel Pick" (`decisionLabel`). Vote and share sheets take the show's and category's colours as props, because dialogs render outside the page.
- **Results.** Ranked fan votes get a podium (2 · 1 · 3) and the full list below; a panel pick shows its winner alone; tied winners are shown together as Joint Winners.
- **Access.** Award admin routes and award media uploads need `admin.full`; Broadcast Operators get 403.
- **Production voting rules.** Voting can't open without `AWARDS_DEVICE_SALT`. `AWARDS_VOTE_PLATFORMS` and `AWARDS_ALLOW_TEST_ACCOUNTS` are for local testing and ignored in production. The browser needs `VITE_DEV_DEVICE_ID` too (dev server only).
- **Voting window.** `voting_open` is worked out on every read of the show page, never cached. The show page, category page and hub refetch when the countdown ends (`useAwardWindowRefresh`); its own clock never opens or closes the ballot. A vote re-checks the window under a shared lock on the show row, so none lands after voting closes.
- **Voting push.** Sent once per show when the window starts (`award_shows.voting_notified_at`), by the status listener or, for shows opened early, by `awards:notify-voting-open` every minute. Failures fail the queue job, which retries.
- **Ceremony.** `results_visible` is false until the first category is revealed; until then the app shows "Winners Soon" and never "See Winners".
- **Visitor IP.** `api.tapeya.com` is not proxied by Cloudflare (DNS checked 2026-12-22), so `$request->ip()` is the visitor and forwarded headers are not trusted. If it is ever proxied, restore the IP first or every per-IP limit counts shared Cloudflare addresses. Votes: 20 per user and 600 per IP a minute.
- **Stage artwork** (per show, optional per-category override) is tinted into the category stage, and into the lobby hero when the show has no cover. It is blended by luminosity at low opacity and masked out towards the bottom and left, so any upload stays behind the title. Backoffice asks for dark, simple art with the subject on the right (~1200×800).
- **Sharing** is path-based so links survive the deep-link allowlist (it keeps only the path): show `/awards/:slug`, category `/awards/:slug/c/:id`, nominee `/awards/:slug/c/:id/n/:nomineeId` (opens on that player). The share sheet offers WhatsApp, Copy Link and the system sheet. Rich link previews (Open Graph per nominee) would need server-rendered meta — not built.
- **Sections** are validated against the v1 type list on save (unknown types rejected server-side; clients still skip unknown types).

## API contract (as built)

All responses use the standard envelope `{ data, message?, type }`. Errors: `{ message, type, errors? }`.

### Admin (`/api/v1/admin`, `auth:api` + `admin.only`)

Every write below returns the **full show detail** (`data` = `AwardShow` detail) so the backoffice can replace its state.

| Method | Path | Body |
|---|---|---|
| GET | `award-shows` | query: `filter[status]`, `filter[search]`, `sort=-id`, `page`, `per_page` → paginated list rows (no categories) with `categories_count` |
| POST | `award-shows` | `name`*, `slug`, `description`, `theme{primary,secondary,background,text}` (#RRGGBB), `voting_opens_at`, `voting_closes_at`, `ceremony_enabled`, `hub_priority`, `sections[{id,type,props{title?,body?}}]` |
| GET | `award-shows/{id}` | → detail |
| PATCH | `award-shows/{id}` | same fields as POST; slug only while draft; `ceremony_enabled` frozen once announced |
| DELETE | `award-shows/{id}` | 204; only draft/published |
| POST | `award-shows/{id}/duplicate` | the whole new show: `name`, `description`, `voting_opens_at`, `voting_closes_at`, `ceremony_enabled`, `hub_priority`, `copy_theme`, `copy_sections`, `copy_cover`, `copy_stage_artwork`, `categories[]` (`source_id?`, `title`, `description`, `icon?`, `icon_svg?`, `color?`, `decision_mode`, `copy_stage_artwork`, `user_ids[]`), `sponsors[]` (`source_id?`, `name`, `url`, `category_index?`, `copy_logo`). Rows are saved in the order sent; `source_id` must belong to the show. Returns the detail plus `failed_images[]` |
| POST | `award-shows/{id}/transition` | `status` (next status), `winners?` `{ "<categoryId>": [nomineeId…] }` (announce only) |
| GET | `award-shows/{id}/tallies` | → `{ show_id, status, categories:[{ category_id, title, decision_mode, total_votes, is_tie, suggested_winner_ids[], warnings[], nominees:[{ nominee_id, user_id, display_name, avatar_url, votes, voters, rank, opted_out, is_winner }] }] }` |
| POST | `award-shows/{id}/reveal-next` | ceremony; → detail |
| POST | `award-shows/{id}/categories` | `title`*, `description`, `decision_mode`* (`fan_vote`\|`curated`). Returns the detail plus `created_id` |
| PUT | `award-shows/{id}/categories/order` | `ids` (every category id, new order) |
| PATCH / DELETE | `award-categories/{id}` | `title`, `description`, `icon` (null = automatic), `icon_svg` (required when `icon` is `custom`; max 20 KB, cleaned on save), `color` (#RRGGBB, null = automatic), `decision_mode` |
| POST | `award-categories/{id}/nominees` | `user_id`* (Tapeya user, type user) |
| PUT | `award-categories/{id}/nominees/order` | `ids` |
| PATCH | `award-nominees/{id}` | `opted_out` (bool) |
| DELETE | `award-nominees/{id}` | |
| POST | `award-shows/{id}/sponsors` | `name`*, `url`, `category_id` (null = show-level). Returns the detail plus `created_id` |
| PUT | `award-shows/{id}/sponsors/order` | `ids` |
| PATCH / DELETE | `award-sponsors/{id}` | `name`, `url`, `category_id` |
| POST | `media/award-show/{id}/cover` · `media/award-sponsor/{id}/logo` | multipart `file` (generic media endpoint) |

Rule violations → **422** `{ message }`. Enums: `GET admin/enums` → `award_show_status`, `award_decision_mode`, `award_section_type`. User picker: `GET admin/users/search?search=`.

**Detail shape:** `id, name, slug, description, cover_url, stage_artwork_url, theme{}, status, status_label, voting_opens_at, voting_closes_at, announced_at, sections[], ceremony_enabled, hub_priority, categories_count, categories:[{ id, title, description, icon, icon_svg, color, decision_mode, sort_order, revealed_at, nominees:[{ id, user_id, display_name, avatar_url, nickname, user_deleted, sort_order, opted_out_at, vote_count, rank, is_winner }] }], sponsors:[{ id, category_id, name, logo_url, url, sort_order }], available_transitions: string[], rules{ can_edit_content, can_reorder, can_add_fan_vote_category, can_add_curated_category, can_change_decision_mode, can_toggle_opt_out, can_delete }, created_at, updated_at`.

### App (`/api/v1`, `auth:api`)

| Method | Path | Notes |
|---|---|---|
| GET | `awards` | `{ current: HubCard[], past: HubCard[] }`; HubCard = `{ slug, name, cover_url, status, voting_open, results_visible, theme{}, timeline{voting_opens_at, voting_closes_at, announced_at}, categories_count, nominees_count }` (cached 30 s). `current` cards also get the viewer's `ballot{voted, total}` (null unless voting is open), read per request and never cached |
| GET | `awards/{slug}` | `{ show{ id, slug, name, description, cover_url, status, theme, timeline, voting_open, results_visible, realtime_channel }, sections[{id,type,props}], categories[{ id, title, description, decision_mode, revealed, nominees[{ id, display_name, avatar_url, playing_role, city, vote_count, rank, is_winner }], sponsors[] }], sponsors[{id,name,logo_url,url}] }` — `playing_role` / `city` come from the public profile (null for a deleted account); results null until announced / revealed; opted-out nominees omitted; cached 30 s, invalidated on every content write |
| GET | `awards/{slug}/me` | `{ can_vote, reason, reason_message, votes: { "<categoryId>": nomineeId } }`; reasons: `voting_closed`, `app_required`, `account_inactive`, `account_not_eligible` |
| POST | `awards/{slug}/categories/{categoryId}/vote` | `{ nominee_id }` + headers `X-Platform`, `X-Device-Id`; 201 `{ category_id, nominee_id }`; 409 `AWARD_VOTE_USER_EXISTS` (with `data` = existing vote) / `AWARD_VOTE_DEVICE_EXISTS`; 422 `AWARD_VOTE_NOT_ALLOWED` with `reason` |

Realtime (ceremony): public channel `awards.show.{id}`, event `.award.category.revealed` → `{ show_id, category_id, revealed_at, winners[{ nominee_id, user_id, display_name, avatar_url, vote_count }] }`.

## Phases

0. **Device id (ships in next app release).** `@capacitor/device`; Android `ANDROID_ID`, iOS Keychain UUID via `secureStorage`; `X-Device-Id` on every request. Update privacy policy / store labels.
1. **API foundation.** Migrations, models, enums, state machine, edit policy, admin CRUD for shows / categories / nominees / sponsors / sections, reorder, Duplicate (the whole edited show in one request), media types.
2. **Fan vote.** `config/awards.php` (`AWARDS_DEVICE_SALT`), eligibility, vote endpoint + throttle, `awards:close-expired`, tallies, Confirm & Announce.
3. **Backoffice.** Sidebar **Fan Awards**; shows list (status filter); New show blank or copied; detail tabs Overview · Categories & Nominees · Sponsors · Results · Ceremony; action bar with only valid transitions.
4. **Client.** `features/awards`: hub `/awards`, show `/awards/:slug` rendering `sections` (skip unknown), vote flow, guests browse, deep links.
5. **Ceremony.** Reveal next → `AwardCategoryRevealed` on `awards.show.{id}`; client listens and refetches.
6. **Push.** Voting open / results announced via the existing push pipeline.

Phases 0 → 1 → 2 are sequential. 3 and 4 run in parallel once the API contract is fixed. 5 and 6 last.

## Before launch checklist

- [ ] App release containing Phase 0 + 4 live on both stores before the first show opens voting
- [ ] `AWARDS_DEVICE_SALT` set in every environment (never rotate mid-show)
- [ ] Privacy policy + App Store / Play data-safety labels mention the device identifier
- [ ] Scheduler running (`awards:close-expired`) and `push-notifications` queue worker running
- [ ] Push template copy reviewed (Push Templates → Fan Awards Voting Open / Results Announced)
- [ ] Deep links `/awards/:slug`, `/awards/:slug/c/:id` and `…/n/:nomineeId` verified on both platforms
