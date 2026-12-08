# Ads Management — Family Split Review Brief

**Status:** revised proposal — **approved direction**; implementation complete for steps 1–7 plus hybrid VOD mid-roll, Settings Ad Take desk, Live Takes list-only, live break ops-end-only (see [`FEED_AND_LIVE_ADS_DESIGN.md`](./FEED_AND_LIVE_ADS_DESIGN.md) “Shipped refinements”)   

**Audience:** product + engineering  
**Related:**
- [`FEED_AND_LIVE_ADS_DESIGN.md`](./FEED_AND_LIVE_ADS_DESIGN.md) — must be updated when building (Live scope / status / YouTube presentation)
- [`SPONSORED_BRAND_POSTS.md`](./SPONSORED_BRAND_POSTS.md) — in-feed campaign plan
- [`SPONSOR_PITCH_DECK_GUIDE.md`](./SPONSOR_PITCH_DECK_GUIDE.md) — commercial inventory narrative

---

## 1. Original product prompt

> We need to improve the Ads Management flow.
>
> I suggest categorising ads into two types:
>
> 1. **In-Feed Ads:** Images, reels, and other creatives displayed within the feed.
> 2. **Watch/Live Ads:** Ads used across live streams, highlights, and entertainment content. These can be images, banners, or videos.
>
> This is just my initial suggestion. Please review the existing codebase and architecture, then recommend the best structure and implementation.
>
> Don't worry about legacy support or existing data, as we haven't used the current system yet.

**Scope locked:** Watch includes **Live + Highlights + Entertainment**. No legacy data migration.

---

## 2. What the code confirms

- `AdSurfaceEnum` has only four surfaces: `home_feed`, `reels_feed`, `live_overlay`, `live_break`. Highlights and Entertainment have **no** ad wiring.
- Backoffice campaign dialog only offers Home Feed and Reels Feed ([`manage-ad-campaign-dialog.component.ts`](../backoffice/src/app/pages/ads-management/campaigns/manage-ad-campaign-dialog/manage-ad-campaign-dialog.component.ts)).
- [`LiveAdTakeService`](../api/app/Services/Ad/LiveAdTakeService.php) allows a feed-only campaign to air on live (“Feed-only campaigns may still air…”).
- Together, those last two mean **every live ad today goes through that loophole**.
- Live breaks already mute/pause `YoutubeProxyPlayer` while `LiveBreakAd` runs — conflicts with any “YouTube = overlay only” rule.
- `pickCreativeForSurface` sorts by campaign priority then creative id and takes the first; `weight` is stored but unused.
- `max_ads_per_response` does not match its name: the injector has a **single insert point**, so it never adds more than one ad.
- Live streams already have `ads_allowed`. Highlights / drama do not.

---

## 3. Approved direction

**Keep:** one shared catalog, two product families, automatic selection for Highlights and Entertainment.

```text
brand_partners → ad_campaigns(+product_family) → ad_creatives → posts (sponsored_only)
                 │
                 ├─ in_feed → AdFeedInjector (home_feed, reels_feed)
                 └─ watch   → LiveAdTake (manual) + VodAdResolver (auto on Play)
                              └─ shared POST /ads/events
```

| Keys | UI label |
|------|----------|
| `in_feed` | In-Feed |
| `watch` | Watch: Live, Highlights, Entertainment |

Avoid `live_vod` (joins two ideas) and `entertainment` as the family key (one surface name).

**Family on campaign:** correct grain. Surfaces remain source of truth; validate `product_family` against surfaces. No placements table yet. Missing layer is **format per surface** (§4.3), not placements.

**Same creative on feed and live (old open decision):** one-family-per-campaign answers it. Brand running both creates **two campaigns**. `post_id` is not unique on `ad_creatives`, so both can share the same post.

**“No auto-scheduler”** applies to **live only**. VOD uses automatic eligibility on Play. Document that explicitly when updating the locked design doc.

---

## 4. Pre-build locks (must fix before / while building)

### 4.1 YouTube presentation — flip the earlier proposal

Earlier draft said YouTube = overlay only, skip pre-roll. **That is backwards.**

Live already does the opposite for breaks: mute/pause YouTube under `LiveBreakAd`. Pre-roll is the easy case: play the ad **before** the YouTube player loads, so nothing sits on top of YouTube. Overlay **on** the YouTube iframe is what is most likely to clash with YouTube API rules.

| Placement | Upload content | YouTube content |
|-----------|----------------|-----------------|
| **Pre-roll / break** | Yes | **Yes** — run before player load / while muted-paused |
| **Overlay** | Yes — on player / chrome | **No on-top-of-iframe.** Banner **under** the player (or chrome below stage) only |

**Follow-up (not blocking schema, but needed):** quick check of YouTube’s API terms on ads around embedded videos — applies to **existing live** as well as VOD.

**UX:** VOD preroll/midroll — Skip after ~5s (`skip` / `complete`). **Live break** — no viewer Skip; ops Ends the take.

### 4.2 Weighted rotation among top-priority creatives

`pickCreativeForSurface` must not always return the same creative.

**Lock:** among creatives from the highest-priority eligible campaign(s), select with **weighted random** using `ad_creatives.weight`. Both In-Feed and Watch use this.

Without it, one brand wins every highlight/episode Play.

**Related:** treat feed injection as **at most one ad per response** in practice. Either cap `max_ads_per_response` to `1` in validation/UI or rename/document that multi-insert is unimplemented — do not leave a misleading control.

### 4.3 Creative format per surface

A creative is a sponsored post shaped for feed (often 9:16). That does not fit 16:9 pre-roll or a thin overlay. **Validate format when attaching/approving a creative for surfaces:**

| Surface group | Accepts |
|---------------|---------|
| Pre-roll / break (`*_preroll`, `live_break`) | Video up to a set max length, **or** image held on screen |
| Overlay (`*_overlay`, `live_overlay`) | Landscape banner image |
| Feed (`home_feed`, `reels_feed`) | Current post rules |

Ops must not be able to “approve” creatives that render badly in the player. Exact max duration / aspect checks: implement as creative attach/approve validation (details in implementation).

### 4.4 Ads-off per video / serial

Mirror live `ads_allowed`:

- `highlights.ads_allowed` (default `true`)
- `drama_serials.ads_allowed` (default `true`); **episodes inherit** from their serial

Licensed content (`drama_serials.provider`) may forbid ads — flag at serial level.

Resolver / client: no ad payload when flag is false (same spirit as live).

### 4.5 Guests

Highlight and drama-episode show routes are public. Locked docs: Phase 1 measured ads are **authenticated only**.

**Lock:** Highlight / entertainment detail requires `auth:api` (same as the rest of the app). Guests never hit these endpoints, so they never receive `ad` payloads.

### 4.6 Ship the live loophole close with the Watch dialog

Requiring live takes to come from **Watch** campaigns **must ship in the same step** as the backoffice dialog offering Watch surfaces. Otherwise ops cannot air anything — today they rely on the feed-only loophole.

Same release must include:

1. `product_family` + Watch surfaces in campaign UI  
2. Live take eligibility: campaign is `watch` and includes the take mode surface  
3. Drop “feed-only may still air on live”

---

## 5. Surfaces and control models

| Family | Surfaces | Control |
|--------|----------|---------|
| **In-Feed** | `home_feed`, `reels_feed` | Automatic density injection |
| **Watch** | `live_overlay`, `live_break` | Manual ops takes |
| **Watch** | `highlight_preroll`, `highlight_overlay` | Automatic on Play |
| **Watch** | `entertainment_preroll`, `entertainment_overlay` | Automatic on Play |

Keep **explicit VOD surfaces** including mid-roll (`highlight_*` / `entertainment_*` preroll, overlay, midroll — metrics per surface). In the campaign dialog, **group** them under Live / Highlights / Entertainment.

**VOD binge guard:** light client-side cooldown — e.g. no second pre-roll within a few minutes when binge-watching episodes. Mid-roll cues: `null` = defaults, `[]` = off, list = custom. Overlay can still show per product rules; pre-roll is the one that needs cooldown.

**Rails / list grids:** out of v1 (editorial CMS only).

---

## 6. API shape (revised)

1. `AdProductFamilyEnum` (`in_feed` \| `watch`) + required `ad_campaigns.product_family`.
2. Extend `AdSurfaceEnum` with four VOD surfaces; helpers map surface → family; validate campaign surfaces against family.
3. **Do not** add separate `GET .../ad` endpoints. Embed in detail resources (same pattern as `LiveStreamResource` + `active_take`):

   ```text
   HighlightResource / DramaEpisodeResource (authed only):
     ad: { preroll: SponsorshipEnvelope|null, overlay: SponsorshipEnvelope|null }
   ```

   Guests / `ads_allowed=false` / global kill → `ad: null` or both slots null.

4. Weighted pick in `AdEligibilityService` (priority band → weighted by `weight`).
5. Tighten [`AdEventIngestService`](../api/app/Services/Ad/AdEventIngestService.php): creative must belong to campaign **and** event `surface` must be one of the campaign’s surfaces (blocks junk VOD metrics).
6. Migrations: `highlights.ads_allowed`, `drama_serials.ads_allowed`.
7. Creative attach/approve: surface-format validation (§4.3).

---

## 7. Backoffice IA

```text
Ads Management
├── Brand Partners          (shared)
├── In-Feed
│   └── Campaigns           (family=in_feed; Home + Reels + density)
├── Watch
│   ├── Campaigns           (family=watch; surfaces grouped Live / Highlights / Entertainment)
│   └── Live Takes          (multi-stream desk; watch campaigns only; no feed-only loophole)
└── Creatives               (shared; filter by family/campaign; format hints by surface)

Live Streams Management (operator desk)
└── live-streams/:id/settings
    ├── Live Monitor (existing player)
    └── Ad take panel — creative → auto mode → Preview / Play / Stop for THIS stream

Ads Management
└── live-takes (list only) — filters + End / End all + eye → Settings
```

Campaign dialog: **Product family** first → surfaces filtered/grouped by family. Feed density fields only for In-Feed.

### 7.1 Operator Play / Stop on stream Settings (shipped)

**URL:** `/live-streams-management/live-streams/:streamId/settings`

**Why Settings:** monitor player + situational Play/Stop on one desk.

**Ad take panel (locked):**

| Control | Behavior |
|---------|----------|
| Creative select | Approved **Watch** creatives; labels show Image / Video |
| Mode | **Not in UI** — image/banner → `overlay`, video → `break` (API still gets `mode`) |
| Preview | Inline creative media under actions |
| Note | Optional |
| **Refresh / Preview / Play** | Play → `POST v1/admin/live-ad-takes` with `stream_ids: [current]`, `replace: true` |
| On Air | Creative + mode + elapsed timer → **Stop** |
| `ads_allowed` | Disable Play when off |

**Live Ad Takes list** (`/ads-management/live-takes`): status / mode / stream filters; End / End all; eye opens Settings. **No Make Live form.**

Reuse [`LiveAdTakeService`](../backoffice/src/app/services/ad/live-ad-take.service.ts) + shared [`live-ad-take-mode.function.ts`](../backoffice/src/app/shared/functions/live-ad-take-mode.function.ts).

---

## 8. Client scope (`client/` only)

- In-Feed: existing injector + **weighted** selection server-side; metrics hooks in `features/ads`.
- Live: `features/live` take UI — overlay local dismiss OK; **break has no Skip** (ops End clears take).
- Highlights + Entertainment: shared **`useVodAdPlayback`** + VOD walls; preroll cooldown; midroll cues; Skip after ~5s on VOD walls only.
- No legacy `app/` work.

---

## 9. Implementation order

1. **Schema + enums + family validation + ads_allowed** on highlights / drama_serials.  
2. **Weighted selection** + event ingest surface check + feed `max_ads_per_response` honesty.  
3. **Same release:** Watch surfaces in campaign dialog **and** close live feed-only loophole + Live Takes filter.  
4. **Stream Settings Ad take panel** (Play / Stop / choose under Live Monitor) — same release as §3 so ops have a desk after the loophole closes.  
5. Creative format validation on attach/approve.  
6. Embed `ad` on highlight/episode detail resources + client player wiring (pre-roll, overlay, skip, cooldown).  
7. Docs: update `FEED_AND_LIVE_ADS_DESIGN.md` (Watch family includes Highlights/Entertainment; “no auto-scheduler” = live only; status line — live client exists; YouTube presentation; open decision §13.5 closed by one-family-per-campaign; operator Settings desk).

---

## 10. Explicit non-goals (this pass)

- Legacy data migration  
- Auctions, frequency caps, hide-ad, partner portal  
- SSAI / burn-in into YouTube encode  
- Paid Highlights/Entertainment **rail or grid** units  
- Timer-based live mid-rolls as default product  
- Guests with unmeasured ads  
- Full ads KPI dashboard (optional light campaign stats later)  
- Host/mobile producer take strip (backoffice Settings desk is enough for v1)

---

## 11. Review Q&A (resolved)

| Question | Answer |
|----------|--------|
| Family on campaign? | Yes. Surfaces validate family. No placements table yet. Format-per-surface is the missing layer. |
| Automatic VOD? | Yes. “No auto-scheduler” = live only. Add client pre-roll cooldown. |
| Formats? | Pre-roll + overlay + mid-roll; YouTube rule (§4.1). VOD Skip after ~5s; live break ops-end only. |
| Rails/grids out of v1? | Yes. |
| Naming? | `in_feed` / `watch`; UI “Watch: Live, Highlights, Entertainment”. |
| Doc clashes? | Update `FEED_AND_LIVE_ADS_DESIGN.md` §1 (Live ≠ full Watch family), status line (live client exists), §13.5 (two campaigns share post). |

---

## 12. Decision log

| Item | Value |
|------|--------|
| Author prompt | §1 |
| Direction | Shared catalog; families `in_feed` / `watch`; VOD auto-select |
| YouTube | Pre-roll yes; overlay not on iframe (under-player / upload-only on-stage) |
| Selection | Priority band + weighted `weight` |
| Format gates | Per surface group on creative attach/approve |
| ads_allowed | highlights + drama_serials (episodes inherit) |
| Guests | No ads |
| Live loophole | Close in same release as Watch campaign UI |
| Operator desk | Play/Stop/choose ad on live stream **Settings** under Live Monitor |
| Detail API | Embed `ad: { preroll, overlay }` — no extra `/ad` round-trip |
| Events | Reject surface not on campaign |
| Legacy | No support required |
