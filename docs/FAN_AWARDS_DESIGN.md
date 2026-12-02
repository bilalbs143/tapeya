# Fan Awards – Design (for review)

**Status:** Design only — not implemented. Updated after codebase review (Android reinstall, eligibility, frozen results, ties, voting window).  
**Purpose:** Single reference for a first-party fan voting / awards product before building.

**Related existing systems (do not reuse tables):**

- Ads “campaigns” → `ad_campaigns` / Ads Management
- Tournament interest campaigns → `tournament_interest_campaigns` / Interest flow
- Post views → server reads `X-Device-Id` in `PostViewService` (hashing *idea* only; client does **not** send this header today — awards must add it)
- Secure storage → `client/src/shared/native/secureStorage.ts` (Keychain / secure prefs). Android backup rules **exclude** `WSSecureStorageSharedPreferences` and Capacitor storage (`backup_rules.xml` / `data_extraction_rules.xml`), so prefs **do not** survive uninstall on Android

---

## 1. Naming

| Layer | Choice |
|-------|--------|
| Product / UI | **Fan Awards** |
| Code / DB prefix | `award_*` |
| Admin routes | `/fan-awards` (backoffice) |
| Client routes | `/awards`, `/awards/:slug` |
| API | `award-seasons`, user `awards/{slug}` |

Avoid bare “Campaigns” in UI/API so we do not collide with Ad Campaigns or Interest Campaigns.

---

## 2. Locked product decisions (v1)

| Decision | Choice |
|----------|--------|
| Nominees | **Tapeya users only** (`user_id` required). |
| Same user in multiple categories | **Allowed** (e.g. Batter + Player of the Year). |
| Voting | Authenticated **eligible** account; **1 vote per category per user**; **locked**. |
| Platforms that can vote | **Native app only** (iOS / Android). Guests may **browse**; vote requires login on app. Web vote out of v1. |
| Device honesty check | **1 vote per device per category** (hashed key), *in addition* to per-user. Not a defence against scripted abuse. |
| Nominations | Ops selects nominees. Notify nominees; support ops **opt-out**. |
| Self-voting | **Allowed** (nominee may vote for themselves). |
| Results | Hidden until announce. **Freeze** tallies onto nominees at announce. **Ops confirms** winners (top tally pre-selected; ties need ops break or joint winners). |
| Past seasons | Current season prominent; past seasons listed below on the same hub (no separate archive page). |
| Paid / multi-vote | Not in v1. Keep `weight` default `1`; tallies use **`SUM(weight)`** from day one. |

---

## 3. End-to-end flow

```text
Admin: create season → add categories → add Tapeya users as nominees (notify / opt-out)
     → publish → open voting → close voting → confirm & announce results → archive

Guest: browse /awards/:slug (nominees, timeline; no tallies until announced)
User (app): login → vote once per category → “Voted”
     → after announce, see frozen winners + counts/percentages
```

### Season status timeline

`draft` → `published` (browse only) → `voting_open` → `voting_closed` → `results_announced` → `archived`

Optional timestamps: `voting_opens_at`, `voting_closes_at`, `results_at`.

### Single source of truth: is voting open?

Voting is allowed **only if all** of:

1. `status === voting_open`
2. If `voting_opens_at` is set → `now >= voting_opens_at`
3. If `voting_closes_at` is set → `now < voting_closes_at`

If status and timestamps disagree (e.g. status still `voting_open` but close time passed), **votes are rejected**.

### Manual transitions (v1)

| From | To | Allowed? |
|------|-----|----------|
| draft → published | Yes | |
| published → voting_open | Yes (roster freeze + snapshot display fields) | |
| voting_open → voting_closed | Yes | |
| voting_closed → results_announced | Yes (ops confirm winners; freeze tallies) | |
| results_announced → archived | Yes | |
| **Reopen** voting (`voting_closed` → `voting_open`) | **No** in v1 | |
| Move **back** from `results_announced` | **No** in v1 (corrections = support/ops process, not a status rewind) | |

---

## 4. Domain model

```text
award_seasons
  └── award_categories
        └── award_nominees (user_id required; snapshot fields; frozen tallies)
              └── award_votes
```

| Table | Role |
|-------|------|
| `award_seasons` | name, slug, cover, description, status, timeline timestamps |
| `award_categories` | `season_id`, title, `sort_order` |
| `award_nominees` | See below |
| `award_votes` | See below |

### `award_nominees`

- `category_id`, **required** `user_id`, `sort_order`
- unique `(category_id, user_id)`
- **Ballot snapshot** (written when voting opens, or when nominee is added if already open): `display_name`, `avatar_path` (or URL snapshot) so mid-season rename/delete does not rewrite the ballot
- **Frozen results** (written only at announce): `is_winner`, `vote_count`, `rank` (nullable until announced)
- `opted_out_at` / ops flag if nominee opts out before voting opens (remove or hide from ballot)

### `award_votes`

- `user_id` (nullable FK with **`ON DELETE SET NULL`** — or soft-delete users so rows remain; **never cascade-delete votes**)
- `category_id`, `nominee_id`
- `device_key` (HMAC), `weight` default `1`, `voted_at`, `platform` (client-reported analytics only — **not** for enforcement)
- **Insert-only** while voting is open
- Indexes: `unique(user_id, category_id)` where user_id not null; `unique(device_key, category_id)`; index `(category_id, nominee_id)` for tallies

### Vote uniqueness

1. Same **account** cannot vote twice in a category  
2. Same **device_key** cannot vote twice in a category (blocks uninstall → new account on Android when using `ANDROID_ID`, and on iOS when Keychain survives)

### Frozen results at announcement

Live `SUM(weight)` during the season is **ops-only**. On announce:

1. Ops reviews tallies; ties require explicit choice (joint winners **or** ops breaks tie — UI supports both via multi-select / confirm)
2. Persist `vote_count` + `rank` (+ `is_winner`) on each nominee
3. Public API serves **these frozen fields**, not a live recount

Deleting/banning a voter after announce must **not** change published numbers.

---

## 5. Device honesty check (not a strong defence)

### Goal

Raise the cost of casual “uninstall → new account → vote again on same phone.”  
**This is not protection against deliberate abuse.** A script can send a new `X-Device-Id` on every request. Real barriers:

1. **Phone OTP account cost** (primary)
2. Eligibility rules below (verified, non-test, non-pool, not banned)
3. Device key uniqueness (honesty / casual reinstall only)

State this plainly so nobody treats the device rule as fraud-proof.

### Client — how to get a stable id

| Platform | Source | Survives uninstall? |
|----------|--------|---------------------|
| **Android** | `ANDROID_ID` via `@capacitor/device` `getId()` (or small plugin). Prefer this as the **sole** input for the header value on Android. | **Yes** (Android 8+, same signing key). Resets on factory reset. App prefs / secure storage / backup **do not** survive uninstall in this app (excluded from backup). |
| **iOS** | UUID in Keychain via existing `secureStorage` (`ThisDeviceOnly`). | **Best-effort** — typically survives deletion; Apple does not guarantee it. |
| **Web** | N/A for **voting** in v1. Browse-only. | — |

- Send `X-Device-Id` on award vote requests (and ideally app-wide once built).
- **Phase note:** Client `baseApi` today sends `X-Platform` only. Device id is **new work**, not reuse of an existing client pattern.
- Privacy: persistent install/device id is device data — update App Store privacy labels, Play Data safety form, and privacy policy when shipping.

### Server

- Require `X-Device-Id` for votes (422 if missing) on native platforms
- Hash with a **dedicated secret**, not `APP_KEY`:

  `device_key = hash_hmac('sha256', 'award:'.$rawDeviceId, config('awards.device_salt'))`

  Use env `AWARDS_DEVICE_SALT`. **Do not rotate mid-season** (rotation would reset every device_key and quietly defeat the rule). Do **not** reuse `config('app.key')` like `PostViewService`.

- `platform` from `X-Platform`: analytics only

### Error codes (distinct for the client)

| Case | HTTP | Machine code (example) | Client UX |
|------|------|------------------------|-----------|
| User already voted | 409 | `award_vote_user_exists` | Show “Voted” + existing nominee |
| Device already voted | 409 | `award_vote_device_exists` | Explain this device already voted |
| Unique race (double tap) | 409 | same as above after catch | Catch unique violation → return **existing vote** body so UI settles on “Voted”, not a generic error |

Mirror unique-constraint → domain error pattern used elsewhere (e.g. ad event ingest).

### Honest limits (corrected)

| Case | Outcome |
|------|---------|
| Android uninstall + reinstall, same phone | Same `ANDROID_ID` → same `device_key` → second account **blocked** |
| Android factory reset | New id → allowed |
| iOS uninstall + reinstall, Keychain kept | Same key → blocked (best-effort) |
| iOS Keychain cleared / new device | New key → allowed |
| Shared family tablet | Second account blocked (accepted) |
| Scripted random `X-Device-Id` | **Not stopped by device rule** — rely on OTP + eligibility |
| Web | No vote in v1 |

**Later:** Play Integrity / DeviceCheck / App Attest.

---

## 6. Voter eligibility

“Authenticated” alone is **not** enough. To cast a vote the user must be **all** of:

| Rule | Detail |
|------|--------|
| Active account | Not banned / suspended |
| Phone-verified | Not `VERIFICATION_PENDING` (or equivalent); phone verified |
| Not a test phone | Exclude numbers that get OTP in API responses / test-phone shortcuts (`sendOtpHandlingTestPhoneSmsFailure` style flows) if those work in production |
| Not auto-engagement pool | Exclude `AutoEngagementUserPool` users; keep auto-engagement **entirely off** awards |
| Native app client | Reject web (and undocumented platforms) for vote |

**Banned / suspended after voting:** existing votes **still count** toward frozen tallies (and live ops tallies until announce). Do not cascade-delete votes.

---

## 7. Nominees, roster lock, and identity

### When voting opens

- **DB-enforced roster freeze:** cannot remove a nominee who has votes; prefer block all removals once `voting_open`
- Snapshot `display_name` + avatar onto `award_nominees` for ballot rendering
- Live profile is not the ballot source of truth after open

### Mid-season account changes

| Event | Behaviour |
|-------|-----------|
| Rename / new avatar | Ballot keeps snapshot |
| User deleted | Votes kept (`user_id` null or soft-delete); nominee row remains with snapshot |
| Banned nominee | Still shown on ballot (snapshot); ops may hide only before open |

### Opt-out / notice

- Notify nominated users when added (push/in-app)
- Ops can record **opt-out** before voting opens and remove them from the ballot
- After voting opens, opt-out does not delete votes already cast (edge: prefer opt-out only pre-open)

### Self-voting

Allowed.

---

## 8. API (proposed)

### Admin

- CRUD seasons, categories, nominees (user picker), opt-out
- Status transitions per §3 table
- Live tallies / export (ops only until announce)
- **Announce:** require ops confirmation of winners (pre-select top `SUM(weight)`); on confirm write frozen `vote_count` / `rank` / `is_winner`

### User

- `GET awards` — current season first, past below
- `GET awards/{slug}` — guest-readable browse payload; tallies/winners only after announce (frozen fields); viewer’s votes when authenticated
- `POST awards/{slug}/categories/{id}/vote` — `{ nominee_id }` + `X-Device-Id`; create-only; eligibility + voting-open checks; distinct 409 codes; on unique race return existing vote

No DELETE / change-vote.

---

## 9. Backoffice

New sidebar section **Fan Awards**:

1. Seasons list + manage dialog (name, slug, cover, status, timeline)
2. Detail tabs: Overview | Categories | Nominees | Votes / Tallies
3. Nominees via user search/picker; notify + opt-out controls
4. Actions: Publish | Open voting | Close voting | **Confirm & announce results** | Archive  
5. Announce UI: show tallies, pre-select leaders, resolve ties, confirm freeze

---

## 10. Client

Feature slice: `client/src/features/awards/`

| Route | Behaviour |
|-------|-----------|
| `/awards` | Hub: current season prominent; past seasons below |
| `/awards/:slug` | Guest browse OK; timeline; category tabs; nominee cards from **snapshots**; Vote (app + eligible) once → “Voted” |
| After announce | Winner badge + **frozen** counts and/or **percentages** |

Also:

- Build durable device id helper (`ANDROID_ID` on Android, Keychain UUID on iOS); attach `X-Device-Id` on votes
- Login gate for vote CTA; guests see browse + “Sign in to vote”
- `APP_PATHS.awards` + routes + drawer / side nav
- Follow client-standards

---

## 11. Security / integrity checklist

- [ ] Voting open = status **and** time window (§3)
- [ ] Eligibility gate (§6)
- [ ] User + device unique constraints; race → 409 + existing vote
- [ ] Distinct error codes for user vs device conflict
- [ ] `AWARDS_DEVICE_SALT` (no mid-season rotation)
- [ ] Tallies public only as **frozen** fields after announce
- [ ] Votes never cascade-deleted with users
- [ ] Nominee removals blocked after open / when votes exist
- [ ] Rate-limit vote endpoint
- [ ] Privacy labels / Data safety / privacy policy for device id
- [ ] Auto-engagement never touches awards

---

## 12. Delivery phases (when approved to build)

1. **API** — migrations (incl. snapshots, frozen fields, FKs), eligibility, locked vote, device_key + salts, race handling, tests  
2. **Client device id** — Android `getId` / ANDROID_ID, iOS Keychain UUID, header on votes  
3. **Backoffice** — CRUD, roster freeze, announce-with-confirm  
4. **Client awards UI** — hub, guest browse, app vote, results (% + counts)  
5. **Push in v1** — “voting open” and “results out” (primary traffic driver; not optional polish)  
6. Nav entry, empty states, privacy copy updates  

---

## 13. Out of scope (v1)

- Manual / non-user nominees  
- Changing or clearing votes  
- Public nomination intake  
- Paid votes / bundles (schema ready via `weight`)  
- Live public leaderboards during voting  
- Web voting  
- Reopening voting or un-announcing  
- Expert / panel scoring  
- Ceremony export packs  
- Device attestation APIs  

---

## 14. Resolved review decisions

| Topic | Decision |
|-------|----------|
| Past seasons | Same hub; current first, past below |
| Multi-category nominee | Allowed |
| Winner selection | Ops confirmation required; top tally pre-selected; ties explicit |
| Web voting | App-only votes in v1; guest browse OK |
| Android reinstall | Use `ANDROID_ID`, not prefs |
| Device rule strength | Honesty check; OTP + eligibility are the real barriers |
| Results integrity | Freeze counts at announce; no cascade delete of votes |
| Voting window | Status ∧ timestamps |
| Push | In v1 (voting open + results) |

---

## 15. Review checklist

- [ ] Naming accepted  
- [ ] Eligibility + app-only vote accepted  
- [ ] Android `ANDROID_ID` + iOS Keychain story accepted  
- [ ] Frozen results + ops-confirm announce accepted  
- [ ] Guest browse / login-to-vote accepted  
- [ ] Nominee notify + opt-out accepted  
- [ ] Privacy labeling noted for ship  
- [ ] Ready to schedule implementation (or revise first)
