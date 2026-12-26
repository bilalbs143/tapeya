# Fan Awards – Design

**Status:** In progress — see [FAN_AWARDS_IMPLEMENTATION_PLAN.md](FAN_AWARDS_IMPLEMENTATION_PLAN.md).
**Goal:** Run award shows entirely from the backoffice. Copy a past show, pick what to keep, change categories / nominees / order / layout / sponsors, and publish — **no app release** for content or configuration changes.

**Related systems (do not reuse their tables):** Ad campaigns (`ad_campaigns`), Interest campaigns (`tournament_interest_campaigns`). Avoid the word "campaign" in awards UI/API.

**Building blocks that already exist:**

- Admin user creation — `POST admin/users` / Players → **Add Player**
- Device id idea — `PostViewService` reads `X-Device-Id` (client does **not** send it yet; awards adds it)
- Secure storage — `client/src/shared/native/secureStorage.ts`
- Realtime — Echo / Reverb (`client/src/shared/config/realtime.ts`)

---

## 1. Locked decisions

| Topic | Decision |
|-------|----------|
| Unit of work | **Award Show** |
| Nominees | **Tapeya users only** (`user_id` required). Someone not on Tapeya → ops creates their account via **Add Player**, then nominates it. No external / name-only nominees. |
| Same user in several categories | Allowed |
| How a category is decided | `fan_vote` (public app vote) or `curated` (shown everywhere as "Panel Pick": ops picks the winner — covers jury, committee and stats-based picks) |
| Reuse | No separate templates: **Duplicate** opens any show as an editable copy and saves it as a new draft (§3). Later edits never affect copies. A draft nobody publishes can serve as a starting point |
| Fan voting | Eligible, phone-verified account · **1 vote per category per user** · cannot change · **native app only** (guests browse) |
| Device check | Also **1 vote per device per category** (hashed). An honesty check, not fraud-proof. |
| Self-voting | Allowed |
| Results | Hidden until announce. Tallies **frozen** onto nominees at announce. Ops confirms winners; ties → joint winners or ops pick. |
| Reopen voting / un-announce | No |
| Several shows at once | Allowed |
| Layout | Server sends an ordered `sections` list; the app renders known section types and **skips unknown ones** |
| Ceremony | Optional: ops reveals winners **one category at a time**, live over Reverb |

### What needs an app release

| No release needed | Release needed |
|-------------------|----------------|
| New show, copy a past show | A brand-new **section type** (new visual component) |
| Add / remove / reorder categories, nominees, sections, sponsors | A new interaction the app doesn't already have |
| Change copy, cover, colours, timeline | |
| Open / close voting, announce, reveal, archive | |

Old app versions keep working: they skip section types they don't know.

---

## 2. Flow

```text
Ops:  New show (blank or copy of a past show) → edit categories, nominees, sections, sponsors
      → Publish → Open voting → Close voting → Confirm winners & Announce
      → [Reveal categories one by one, if ceremony on] → Archive

Guest: browse /awards and /awards/:slug (no tallies until announced)
User:  vote once per fan_vote category in the app → after announce, see winners
```

### Statuses

`draft → published → voting_open → voting_closed → announced → archived`

| Transition | Rule |
|------------|------|
| draft → published | Visible on the hub (browse only) |
| published → voting_open | Needs ≥1 `fan_vote` category. **Freezes the roster** and snapshots each nominee's name and avatar. |
| published → announced | Only when the show has **no** `fan_vote` categories |
| voting_open → voting_closed | Manual or at `voting_closes_at` |
| voting_closed → announced | Ops confirms winners → results frozen |
| announced → archived | Stays readable on the hub under past shows |

**Voting is open only if** status is `voting_open` **and** `now` is inside `voting_opens_at`…`voting_closes_at` (when set). If they disagree, the vote is rejected.

---

## 3. Data model

```text
award_shows
  ├── award_categories
  │     └── award_nominees  (user_id required)
  │           └── award_votes
  └── award_sponsors   (show-level, or per category)
```

**`award_shows`**

- `name`, `slug`, `description`, `cover_path`, `theme` JSON (colours)
- `stage_artwork_path` nullable — background art the app tints into the award stage (theme colours, faded so text and cards sit on plain colour). `award_categories.stage_artwork_path` overrides it per category; the public document sends both and the app uses the category's, else the show's. Uploaded through the generic admin media endpoint (`award-show` / `award-category`, field `stage_artwork`); copied on duplicate, deleted with its show or category.
- `status`, `voting_opens_at`, `voting_closes_at`, `announced_at`
- `sections` JSON — ordered `[{ id, type, props }]` (see §5)
- `ceremony_enabled` bool
- `hub_priority` int

**`award_categories`** — `show_id`, `title`, `description`, `icon` nullable (null = the app picks one from the title), `icon_svg` nullable (the cleaned markup of a `custom` icon; kept in the row, not on S3, so there are no files to copy or delete), `color` nullable (#RRGGBB; null = by position), `decision_mode` (`fan_vote` | `curated`), `sort_order`, `revealed_at` nullable (ceremony).

**`award_nominees`**

- `category_id`, `user_id` (required), `sort_order`
- Snapshot at voting open: `display_name`, `avatar_path`
- `opted_out_at` nullable
- Frozen at announce: `vote_count`, `rank`, `is_winner`
- Unique `(category_id, user_id)`

**`award_votes`**

- `category_id`, `nominee_id`, `user_id` nullable (`ON DELETE SET NULL` — never delete votes), `device_key`, `weight` default `1`, `platform` (analytics only), `created_at`
- Unique `(user_id, category_id)` and `(device_key, category_id)`
- Insert-only. Tallies use `SUM(weight)` so paid / multi-vote can come later without a migration.

**`award_sponsors`** — `show_id`, `category_id` nullable, `name`, `logo_path`, `url`, `sort_order`.

### Duplicate (show → new draft)

Opens a full page (`/fan-awards/shows/{id}/duplicate`) filled in from the source show. Ops edit the new show there; nothing is saved until **Create Show**, which saves the show, categories, nominees and sponsors together or not at all. Images are separate (see below).

| Tab | What can be changed |
|---|---|
| Details | Name, description, voting dates (start empty), hub priority, ceremony, cover and stage artwork (keep, replace or remove). Theme colours and page sections are copied or not; edit them on the Overview afterwards |
| Categories & Nominees | Edit, add, leave out, restore and reorder categories. In each: title, mode, description, artwork, and nominees (add, remove, reorder, copy from another category, restore removed ones). One button clears every nominee for a fresh season |
| Sponsors | Edit, add, leave out, restore and reorder: name, link, logo, whole show or one category. A sponsor whose category is left out shows for the whole show |

- Players who opted out, or whose account was deleted, are not brought over. Opting out is per show, so ops can still add such a player to the new one by hand; the API allows it on purpose.
- A category or sponsor that is left out goes back to its own place when restored.
- Votes, results and status never are. The source show is never changed.
- Images are copied, so deleting one show's files never breaks another. If one can't be copied or uploaded, the show is still created and ops are told which images to add again.
- Leaving the page with unsaved changes asks first.

---

## 4. Edit rules

| What | draft / published | voting_open | voting_closed | announced+ |
|------|-------------------|-------------|---------------|------------|
| Copy, cover, theme, sections, sponsors | Yes | Yes | Yes | Yes (not results) |
| Add / remove category | Yes | `curated` only | No | No |
| Reorder categories | Yes | Yes | Yes | Yes |
| Add / remove nominees | Yes | `curated` only | No | No |
| Change decision mode | Yes | No | No | No |

**Opt-out after voting opens:** set `opted_out_at`, hide from the ballot, keep their votes, not eligible to win (ops sees a warning if they had votes).

**Account changes after voting opens:** a rename or new avatar doesn't change the ballot (it uses the snapshot). If the user is deleted, their votes still count and the nominee row keeps its snapshot.

---

## 5. App config (no-release layout)

`GET /api/v1/awards/{slug}` returns one document:

```json
{
  "show": {
    "slug": "fan-awards-2026",
    "name": "…",
    "status": "voting_open",
    "theme": {},
    "timeline": { "voting_opens_at": "…", "voting_closes_at": "…" },
    "viewer": { "can_vote": true, "votes": { "12": 45 } }
  },
  "sections": [
    { "id": "s1", "type": "hero", "props": {} },
    { "id": "s2", "type": "categories", "props": {} },
    { "id": "s3", "type": "sponsors", "props": {} }
  ],
  "categories": [
    { "id": 12, "title": "Batter of the Year", "decision_mode": "fan_vote", "revealed": false, "nominees": [] }
  ],
  "sponsors": []
}
```

- `vote_count`, `rank` and `is_winner` are **null** until the show is announced. With ceremony on, they stay null per category until that category is revealed.
- The app renders `sections` in order and **skips unknown types**.

### Section types (v1)

| Type | Shows |
|------|-------|
| `hero` | Cover, title, status, main button |
| `timeline` | Voting opens / closes / results dates. Right after `hero` they are drawn inside its poster; anywhere else they get their own card |
| `categories` | Category list → nominees. The vote button appears automatically on `fan_vote` categories while voting is open; winners appear after announce / reveal. |
| `sponsors` | Show sponsors (category sponsors show inside their category) |
| `rich_text` | Rules, terms, ops copy |

Five types cover v1. Add more only when a design needs a new visual.

---

## 6. Ceremony (optional)

- When `ceremony_enabled`, announcing freezes results but shows **no** winners yet.
- Ops clicks **Reveal next** → the next category (by `sort_order`) gets `revealed_at` → broadcast `AwardCategoryRevealed` on public channel `awards.show.{id}` → apps show that winner.
- Archived shows replay reveals in `revealed_at` order — no separate cue table.
- Old apps that miss the event still get winners on refetch.

---

## 7. Vote integrity

### Who can vote (`fan_vote`)

- Active (not banned / suspended) and phone-verified
- Not a test phone, not in the auto-engagement pool (auto-engagement never touches awards)
- Native app only (`X-Platform` ios / android)
- A user banned after voting: their votes still count

### Device check

| Platform | Device id | Survives reinstall? |
|----------|-----------|---------------------|
| Android | `ANDROID_ID` (`@capacitor/device` `getId()` — not installed yet, add it) | Yes (Android 8+, same signing key); resets on factory reset |
| iOS | UUID in Keychain via `secureStorage` | Best-effort |

- App sends `X-Device-Id` on vote requests; the API returns 422 if missing.
- `device_key = hash_hmac('sha256', 'award:'.$deviceId, config('awards.device_salt'))`. Env `AWARDS_DEVICE_SALT` — separate from `APP_KEY`, never rotated mid-show.
- Doesn't stop scripted fake ids. Phone OTP and eligibility are the real barriers. Later: Play Integrity / App Attest.
- Update privacy labels and the privacy policy when this ships.

### Errors

| Case | HTTP | Code |
|------|------|------|
| User already voted in this category | 409 | `award_vote_user_exists` (returns the existing vote) |
| Device already voted in this category | 409 | `award_vote_device_exists` |
| Voting closed / not eligible / web client | 422 | `award_vote_not_allowed` |

Rate-limit the vote endpoint.

---

## 8. API

**Admin:** shows CRUD, **Duplicate** (edited on its own page before it is created), status transitions, categories, nominees (user picker), sponsors, sections, live tallies (ops only), **Confirm & Announce**, **Reveal next**.

**User:**

- `GET awards` — hub: current shows by `hub_priority`, past shows below; each with category and nominee counts and the viewer's ballot progress
- `GET awards/{slug}` — config document (§5)
- `POST awards/{slug}/categories/{id}/vote` — `{ nominee_id }` + `X-Device-Id`; create-only, no change or delete

---

## 9. Backoffice

Sidebar **Fan Awards** → **Shows** list (status filter, search).

- **New show**: start blank, or pick a show to copy, which opens the duplicate page. **Duplicate** (on the list and on a show) opens the same page.
- Show tabs: **Overview** (details, theme, timeline, sections) · **Categories & Nominees** (drag to reorder; user picker; **Add Player** shortcut for people not on Tapeya) · **Sponsors** · **Results** (live tallies, tie handling, Confirm & Announce) · **Ceremony** (Reveal next)
- The action bar shows only the next valid transition

---

## 10. Phases

1. API — migrations, show / category / nominee / sponsor CRUD, Duplicate, status transitions, edit rules
2. Fan vote — eligibility, device id, uniqueness, freeze at announce, tests
3. Backoffice — shows (new / copy), categories & nominees, results, announce
4. Client — hub, show page from `sections`, vote flow, skip unknown types
5. Ceremony — reveal + Reverb + replay
6. Push — voting open, results announced

## 11. Not in v1

Non-Tapeya nominees · jury score entry and stats auto-suggest (ops decides via `curated` instead) · weighted fan/jury blending · changing votes · live public leaderboards · web voting · reopening voting · device attestation.
