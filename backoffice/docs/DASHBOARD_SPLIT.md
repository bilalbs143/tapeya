# Dashboard Split: Main Platform Home vs Cricket Ops

> **Status:** Implemented (uncommitted). Read §0 before changing auth or match-kind filters.  
> **Audience:** Engineers or agents implementing the split.  
> **Scope:** `backoffice/` routes + nav + pages; `api/` admin dashboard endpoints.  
> **Related:** `docs/UI_POLISH_HANDOFF.md` (shared chrome: `app-stat-card`, chart theme, tokens).

---

## 0. Blockers (fix before coding)

Two assumptions in the first draft of this brief were **wrong against the codebase**. Shipping the brief as originally written would double-count matches and leak platform stats to broadcast staff.

### 0.1 Quick matches already sit inside cricket match queries

Quick matches are **`TournamentMatch` / `matches` rows with `kind = 'quick'`** (`MatchKindEnum::QUICK`), created by `QuickMatchService`. They are **not** a separate table, and they are **not** absent from today's cricket payload.

`CricketDashboardController` never filters by `kind`. Today these all mix **tournament fixtures + quick matches**:

| Widget / field | Effect of missing `kind` filter |
|---|---|
| `matches_total` / `matches_completed` | Counts both kinds |
| `match_status_counts` + donut | Mixes both |
| `match_activity_*` (30d) | Mixes both |
| `top_teams_by_wins` | Casual quick wins inflate team rankings |
| `live_matches` / `recent_matches` | Quick rows appear with empty `tournament_name` |

**Required rule for every fixture (tournament) aggregate and list:**

```php
->where('kind', MatchKindEnum::TOURNAMENT)
```

**Required rule for every quick-match aggregate and list:**

```php
->where('kind', MatchKindEnum::QUICK)
```

If the brief is followed without that split, quick matches are counted **twice**: once inside “Matches” and again in a new Quick Matches KPI.

**“Live” for a match** = `status = MatchStatusEnum::IN_PROGRESS` (`'in_progress'`).  
Statuses: `scheduled`, `toss_done`, `in_progress`, `completed`, `cancelled`.

### 0.2 `admin.only` is not “full administrator”

`AdminOnly` allows anyone with `canAccessBackofficeApi()` — i.e. **full admins and broadcast-staff**. The UI hides most pages from broadcast staff; the API does not.

Registering `GET admin/dashboard-stats` with only `admin.only` would let a broadcast operator call the endpoint directly and see platform-wide user counts, growth, support backlog, and report counts.

**Required for the new Main endpoint:** middleware that requires `User::isAdmin()` (e.g. a small `admin.full` alias). A broadcast-staff caller must get **403**.

**Same gap today on** `GET admin/cricket/dashboard-stats`. Broadcast staff never load it from the UI, but they can call it. Harden it in the same pass.

**Out of scope for this brief (track separately):** most admin routes (users, support, posts, reports, …) sit behind `admin.only` only, so broadcast staff can reach them via the API. That needs its own security task.

---

## 1. Goal

Today **admin** `/dashboard` is the **cricket operations** screen (tournaments, matches, teams, players) with a few **platform-user** widgets bolted on (App Users KPI, Active Platforms donut, Player Growth).

We will split that into platform, analytics, and cricket homes:

| Role of page | URL | Who | Purpose |
|---|---|---|---|
| **Main Dashboard** | `/dashboard` | Full admins (default post-login) | Platform pulse: **users**, **live streams**, **highlights**, moderation/support counts — **no** external traffic / GA / quotas |
| **Analytics Dashboard** | `/dashboard/analytics` | Full admins | Cloudflare, Firebase Apps, Web (tapeya.com), YouTube API daily quota |
| **Cricket Dashboard** (relocated) | `/dashboard/cricket` | Full admins | Cricket-only ops: tournaments, **tournament** fixtures, teams, **quick matches** (separate KPIs), live/recent results |
| **Broadcaster Dashboard** (unchanged) | `/dashboard` via `canMatch` | Broadcast staff (non-admin) | Existing tournament ops home — **no Main / Analytics** |

eCommerce stays at `/ecommerce`.

Post-login default is already `safeReturnUrl()` → `/dashboard`. Admins landing on Main need **no login change**.

---

## 2. Current state (baseline)

### 2.1 Routing

`backoffice/src/app/pages/dashboard/dashboard.routes.ts`:

- `path: ''` + `broadcastStaffDashboardCanMatch` → `BroadcasterDashboardComponent`
- `path: ''` (fallback) → `CricketDashboardComponent` (title “Cricket Dashboard”, URL still `/dashboard`)

`app.routes.ts`: default redirect `''` → `/dashboard`.

The `canMatch` broadcaster route on `''` does **not** match `/dashboard/cricket`, so adding `path: 'cricket'` resolves cleanly.

### 2.2 Nav

`sidebar-data.ts` (admin Overview):

- “Cricket Dashboard” → `/dashboard` (`iconName: 'home'` — already in `tabler-icons.pick.ts`)
- “eCommerce Dashboard” → `/ecommerce` (`shopping-cart`)

Broadcast staff nav: “Dashboard” → `/dashboard` (broadcaster component).

**Icon rule:** any new Overview entry must use an icon already registered in `tabler-icons.pick.ts` (e.g. keep `home` for Main; use `cricket` for Cricket Dashboard — both are already picked). Otherwise `check:icons` fails.

### 2.3 Access control (frontend)

`backofficeScopeGuard` already restricts broadcast staff to:

- `/dashboard`
- `/tournaments-management/*`
- `/players-management/*`

Anything else (including `/dashboard/cricket`) redirects to `/tournaments-management/tournaments`.

**No new Angular guard is required for cricket.** Phase work should **not** add a dedicated cricket guard. Keep the existing redirect target (acceptable); changing it to `/dashboard` is optional product polish, not a blocker.

### 2.4 Access control (API)

| Middleware | Who passes |
|---|---|
| `admin.only` (`AdminOnly`) | `canAccessBackofficeApi()` → admin **or** broadcast staff |
| **Needed:** `admin.full` (new) | `isAdmin()` only |

Dashboard endpoints that expose platform or full cricket aggregates must use **`admin.full`**, not only `admin.only`.

### 2.5 Cricket page API

`GET /api/v1/admin/cricket/dashboard-stats`  
Controller: `api/app/Http/Controllers/Admin/CricketDashboardController.php`  
Client model: `backoffice/src/app/models/cricket-dashboard.models.ts`

**Payload today (grouped by ownership after the split):**

| Field / widget | Stays on Cricket | Moves to Main | Notes |
|---|---|---|---|
| `tournaments_total` / `tournaments_active` | ✅ | | KPI |
| `matches_total` / `matches_completed` | ✅ | | Must become **tournament-kind only** (§0.1) |
| `teams_total` | ✅ | | |
| `players_total` | ❌ drop | | Same set as App Users (`User::user()` / `type = user`). Do **not** show on Cricket. Main shows “App users”. |
| `phase_counts` + phase bar | ✅ | | |
| `match_status_counts` + donut | ✅ | | Tournament-kind only |
| `tournaments_by_type` | ✅ | | |
| `top_teams_by_wins` | ✅ | | Tournament-kind only |
| `match_activity_*` (30d) | ✅ | | Tournament-kind only |
| `tournaments_monthly_*` | ✅ | | |
| `live_matches` / `recent_matches` / `recent_tournaments` | ✅ | | Match lists: tournament-kind only |
| `app_users_total` | | ✅ | KPI “App users” |
| `users_by_active_platform` / `users_with_platform_total` | | ✅ | Platforms donut |
| `player_growth_*` | | ✅ | Relabel **User growth** on Main |

### 2.6 Cricket UI structure (today)

1. Hero welcome  
2. KPI strip (6): Tournaments, Matches, Teams, Players, **App Users**, Live Now  
3. Charts: phase · match status · type · match activity · **player growth** · **platforms** · tournaments created  
4. Top teams by wins  
5. Live matches + recent results  
6. Recent tournaments  

### 2.7 What does **not** exist yet on any dashboard

- Live streams aggregates  
- Highlights aggregates  
- Quick matches as **separate** KPIs (they already pollute fixture counts — §0.1)  
- Posts / reports / support pulse  

Those belong on **Main** (streams, highlights, content) or **Cricket** (quick matches, after kind split).

### 2.8 Broadcaster dashboard coupling

The broadcaster dashboard uses tournaments / matches **services**, not the cricket stats endpoint. Trimming or splitting the cricket payload will **not** break it.

---

## 3. Target information architecture

### 3.1 URLs

```
/dashboard                 → MainDashboardComponent          (admin)
/dashboard                 → BroadcasterDashboardComponent   (broadcast staff, canMatch first)
/dashboard/analytics       → AnalyticsDashboardComponent     (admin)
/dashboard/cricket         → CricketDashboardComponent       (admin)
/ecommerce                 → EcommerceDashboardComponent     (unchanged)
```

**Redirects / bookmarks**

- Prefer updating nav + breadcrumbs only (no soft alias required).  
- Post-login for **admin** remains `/dashboard` (now Main) via `safeReturnUrl()` — **no change**.  
- Cricket and Analytics are deliberate Overview items.  
- Broadcast staff hitting `/dashboard/cricket` or `/dashboard/analytics`: existing `backofficeScopeGuard` → `/tournaments-management/tournaments` (keep).

### 3.2 Sidebar (admin Overview)

```
Overview
  Dashboard              → /dashboard            (icon: home)
  Cricket Dashboard      → /dashboard/cricket    (icon: cricket — already in pick)
  Analytics Dashboard    → /dashboard/analytics  (icon: chart-area — already in pick)
  eCommerce Dashboard    → /ecommerce
```

Broadcast staff Overview stays a single “Dashboard” → `/dashboard` (broadcaster).

Other modules’ “Dashboard → `/dashboard`” breadcrumbs stay correct — they mean **home**, not cricket.

### 3.3 Breadcrumbs

Dashboard routes today use `hideBreadcrumb: true`, so a trail never renders even if `urls` are set.

**Decision:** keep `hideBreadcrumb: true` on Main and Cricket (same as other Overview dashboards). Do **not** claim a visible `Dashboard › Cricket Dashboard` trail unless someone flips `hideBreadcrumb` off later. Still set `data.urls` for consistency if breadcrumbs are re-enabled.

---

## 4. Main Dashboard (`/dashboard`) — product brief

### 4.1 Job to be done

Answer in one screen: **Is the platform healthy?** Users signing up? Streams live? Content flowing? Moderation backlog?

### 4.2 Suggested layout (use existing chrome)

Reuse `app-dashboard-grid`, `app-surface-card` / `--hero` / `--nested`, `app-stat-card`, Apex + `CHART_THEME`.

**Row A — Hero**  
Welcome + one-line platform summary + CTAs: Users, Live Streams, Highlights.

**Row B — KPI strip (v1)**

| KPI | Source | Link |
|---|---|---|
| App users | `users` where `type = 'user'` | `/users-management/users` |
| New users (7d) | same, `created_at` last 7 days | Users list |
| Live streams (live+starting / total) | `live_streams` — statuses in use: `live`, `starting`, `ended`. Count **`live` + `starting`** for the “on air” number (or label starting separately). | `/live-streams-management/live-streams` |
| Highlights (published / total) | `highlights` — **no `status` column**; published = `is_active = true`. Optional “most viewed” uses `views_count`. | `/content-management/highlights` |
| Open post reports | `post_reports` where `status = 'open'` (real values: `open`, `reviewed`, `dismissed`, `actioned`) | `/content-management/post-reports` |
| Support open | `support_messages` — `SupportMessageStatusEnum`: `open`, `in_progress`, `resolved`. **v1:** count `open` + `in_progress` as backlog (label “Open support”). | `/support` (confirm route) |

Defer drama / push / ads KPIs.

**Row C — Users**

- Active platforms donut (**moved from cricket**)  
- User growth (6 months) (**moved** from “Player Growth”)  
- Optional: recent signups list (name, platform, joined)

**Row D — Live & content**

- Live streams now (title, provider, status, timestamps) — **no `viewer_count` column**; do not invent it without a migration  
- Recent highlights (title, created; optional views)  
- Optional later: hero slider / drama pulse  

**Row E — Moderation & trust (v1 = counts only)**

- Open post reports / open user reports counts  
- Support backlog count  
- No recent-reports list in v1  

Do **not** duplicate cricket match lists on Main.

### 4.3 API: `GET /api/v1/admin/dashboard-stats` (new)

New controller e.g. `Admin\MainDashboardController` or `PlatformDashboardController`.

**Auth:** `auth:api` + **`admin.full`** (§0.2). Not `admin.only` alone.

**Performance:** wrap the payload build in `Cache::remember('admin.main-dashboard-stats', 60, …)` (≈60s). Invalidate is optional in v1 (staleness of one minute is fine for a pulse).

**Proposed payload (v1):**

```ts
interface MainDashboardStats {
  // Users
  app_users_total: number;
  app_users_new_7d: number;
  users_by_active_platform: ActivePlatformCount[];
  users_with_platform_total: number;
  user_growth_labels: string[];   // was player_growth_* on cricket
  user_growth_counts: number[];
  recent_users: Array<{
    id: number;
    name: string | null;
    nickname: string | null;
    active_platform: string | null;
    created_at: string | null;
  }>;

  // Live streams (no viewer_count)
  live_streams_total: number;
  live_streams_on_air: number;   // status in ('live', 'starting')
  live_streams_recent: Array<{
    id: number;
    title: string | null;
    provider: string | null;
    status: string | null;       // live | starting | ended
    updated_at: string | null;
  }>;

  // Highlights (is_active = published; views_count available)
  highlights_total: number;
  highlights_published: number;
  highlights_recent: Array<{
    id: number;
    title: string | null;
    views_count?: number;
    created_at: string | null;
  }>;

  // Moderation / support (counts only in v1)
  post_reports_open: number;     // status = 'open'
  user_reports_open: number;     // status = 'open' (confirm same vocabulary)
  support_open: number;          // open + in_progress
}
```

**External traffic and ops quotas live on Analytics** (`GET admin/analytics-dashboard-stats`), not Main. Main stays platform pulse only.

Register Main in `api/routes/api/v1/admin.php` next to the cricket route, under **`admin.full`**.

### 4.5 Analytics Dashboard (`/dashboard/analytics`)

**Job:** Answer “How is traffic and API quota burn looking?” — Cloudflare zone, Firebase app audience, tapeya.com web audience, YouTube Data API daily budget.

**API:** `GET /api/v1/admin/analytics-dashboard-stats` → `Admin\AnalyticsDashboardController` under **`admin.full`**. Outer cache ≈60s; CF/GA keep nested ≈10m caches.

**Payload (v1):**

- `cloudflare` — `CloudflareAnalyticsService` (soft-fail `configured: false`)
- `google_analytics` — `GoogleAnalyticsService` with `apps` (iOS+Android) + `web` (tapeya.com) + `realtime` (`runRealtimeReport`: active users / events / views, ~30m window, short cache)
- `youtube_quota` — `{ used, budget, percent_used, alert_threshold_percent }` from `YouTubeQuotaTracker` + `StreamingSettings`

FCM has no daily quota API (only a per-minute send limit in Google Cloud Console), so push is not surfaced here.

Property **app-tapeya** (`540016430`) has three streams: iOS, Android, and **Tapeya Web App** (`https://tapeya.com`, stream `15451130120`). Analytics splits them via Data API platform filters. Firebase Overview UI is **not embeddable**.

**Traffic env (api/.env):** `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ZONE_ID` (Analytics Read); `GA4_PROPERTY_ID=540016430` + `GA4_CREDENTIALS_JSON` or `GA4_CREDENTIALS_PATH` (service account with **Viewer** on the property — powers Core + Realtime); optional `GA4_WEB_STREAM_ID=15451130120`, `GA4_REALTIME_CACHE_TTL=30`.

**Front-end:** `pages/dashboard/analytics-dashboard/*`, `models/analytics-dashboard.models.ts`, `services/analytics-dashboard.service.ts`, route `path: 'analytics'`, Overview nav **Analytics Dashboard**.

### 4.4 Front-end files (new)

| Piece | Path |
|---|---|
| Page | `pages/dashboard/main-dashboard/main-dashboard.component.{ts,html}` |
| Service | `services/main-dashboard.service.ts` (or `platform-dashboard.service.ts`) |
| Models | `models/main-dashboard.models.ts` |

Wire as **default** `path: ''` after broadcast `canMatch` route.

---

## 5. Cricket Dashboard (`/dashboard/cricket`) — product brief

### 5.1 Job to be done

Answer: **How is cricket ops running?** Tournaments, tournament fixtures, quick matches, teams, who’s live on the field.

### 5.2 Remove from cricket UI + API

- KPI: **App Users**  
- KPI: **Players** (duplicate of App Users — §2.5)  
- Chart: **Active Platforms**  
- Chart: **Player Growth** (relabeled as user growth on Main)  

If cricket later needs a real “players” number, define it properly (e.g. users who appear in a squad) — **not** `User::user()->count()`.

### 5.3 Keep (cricket core) — tournament-kind only

Every `TournamentMatch` / `matches` query below **must** include `where('kind', MatchKindEnum::TOURNAMENT)`:

- KPIs: Tournaments, Matches, Teams, Live Now (`in_progress`)  
- Phase / match status / type / match activity / tournaments created  
- Top teams by wins  
- Live matches, recent results, recent tournaments  

### 5.4 Add — Quick Matches (required; kind-filtered)

Same table, **`kind = MatchKindEnum::QUICK`**. Do **not** leave these inside the fixture totals.

**New cricket fields:**

```ts
// Add to CricketDashboardStats
quick_matches_total: number;
quick_matches_live: number;          // status = in_progress
quick_matches_completed_7d: number;
quick_matches_activity_dates?: string[];
quick_matches_activity_counts?: number[];
recent_quick_matches: Array<{
  id: number;
  home_team: string | null;
  away_team: string | null;
  status: string | null;
  match_date: string | null;
}>;
```

**UI additions:**

- KPI: Quick Matches (caption: live / completed 7d)  
- Optional small chart: quick match creations (30d)  
- List card: recent quick matches → link `/tournaments-management/quick-matches`  

### 5.5 Index before aggregates grow

Add a composite index on `matches(kind, status)` (migration) **before** or **with** the quick-match aggregates. Today `kind` has no helpful index for these filters.

### 5.6 Optional cricket enrichments (phase 2)

- Interest campaigns active count  
- Matches scheduled today  
- Controllers / broadcast-ready tournaments  

Keep phase 1 focused on **kind split + extraction + quick matches**.

### 5.7 API changes

Same endpoint `GET …/cricket/dashboard-stats`:

1. Put the route on **`admin.full`** (same as Main — §0.2).  
2. **Filter** all fixture match queries by `kind = tournament`.  
3. **Add** quick-match aggregates (`kind = quick`).  
4. **Stop returning** user-platform + user-growth + `players_total` / `app_users_total` once Main ships — prefer **remove from payload** to avoid drift.  
5. Document breaking field removal in API changelog / this file.

---

## 6. Routing detail

```ts
// dashboard.routes.ts (target)
export const dashboardRoutes: Routes = [
  {
    path: '',
    canMatch: [broadcastStaffDashboardCanMatch],
    loadComponent: () => import('./broadcaster-dashboard/...'),
    data: { title: 'Dashboard', hideBreadcrumb: true, urls: [{ title: 'Dashboard', url: '/dashboard' }] },
  },
  {
    path: '',
    loadComponent: () => import('./main-dashboard/...'),
    data: { title: 'Dashboard', hideBreadcrumb: true, urls: [{ title: 'Dashboard', url: '/dashboard' }] },
  },
  {
    path: 'analytics',
    loadComponent: () => import('./analytics-dashboard/...'),
    data: {
      title: 'Analytics Dashboard',
      hideBreadcrumb: true,
      urls: [
        { title: 'Dashboard', url: '/dashboard' },
        { title: 'Analytics Dashboard' },
      ],
    },
  },
  {
    path: 'cricket',
    loadComponent: () => import('./cricket-dashboard/...'),
    data: {
      title: 'Cricket Dashboard',
      hideBreadcrumb: true, // keep; trail would not render otherwise (§3.3)
      urls: [
        { title: 'Dashboard', url: '/dashboard' },
        { title: 'Cricket Dashboard' },
      ],
    },
  },
];
```

**Access**

- Main + Analytics + Cricket **pages:** full admins via normal auth; broadcast staff never reach analytics/cricket UI because of existing `backofficeScopeGuard` (redirect to tournaments list). **Do not add a new route guard.**  
- Main + Analytics + Cricket **APIs:** `admin.full` (`isAdmin()`).  

---

## 7. Migration plan (implementation order)

### Phase 0 — Doc + agreement

- [x] This document (blockers + §10 answers locked)  
- [x] Players KPI: **drop from Cricket**; Main shows App users  
- [x] Moderation on Main: **counts only** in v1  
- [x] Broadcast + `/dashboard/cricket`: **keep existing scope-guard redirect**  
- [x] Exact Main KPI set: **defer** drama / push / ads  
- [x] Quick-match “live”: **`in_progress`**  

### Phase 1 — API (blockers first)

1. Add `admin.full` middleware (`isAdmin()` → 403 otherwise); register alias.  
2. Add migration: index `matches(kind, status)`.  
3. Add `MainDashboardController` + route `admin/dashboard-stats` under `admin.full`; `Cache::remember(…, 60, …)`.  
4. Harden cricket route to `admin.full`; add `kind = tournament` to every fixture query; remove moved user / players fields.  
5. Extend cricket payload with quick-match stats (`kind = quick`).  
6. **Feature tests from scratch** (neither dashboard endpoint has them today):  
   - Main + cricket happy-path smoke for an admin.  
   - **Broadcast-staff token → 403** on Main (and cricket).  
   - Kind split: tournament KPI ignores quick rows; quick KPI ignores tournament rows.  

### Phase 2 — Front Main

1. Models + service + `MainDashboardComponent`.  
2. Register route as admin default `path: ''`.  
3. Sidebar: rename/relabel Overview items; icons already in pick.  
4. Move/adapt platform + growth chart config from cricket (reuse chart option patterns + tokens).  
5. KPI links use real routes (e.g. `/live-streams-management/live-streams`).  

### Phase 3 — Front Cricket relocate

1. Change cricket route to `path: 'cricket'`.  
2. Drop App Users / Players / Platforms / Player Growth from template + component.  
3. Add Quick Matches KPIs + list (+ optional chart).  
4. Update any hard-coded `/dashboard` “cricket home” links inside cricket CTAs to `/dashboard/cricket`.  

### Phase 4 — Hardening

1. ~~Admin-only Angular guard on `/dashboard/cricket`~~ — **not needed**; rely on `backofficeScopeGuard`.  
2. E2E (local/staging only): login → lands Main; nav → Cricket loads; broadcast staff still lands broadcaster home.  
3. Lint / `check:icons` / production build.  
4. Short pointer from `UI_POLISH_HANDOFF.md` if dashboards are mentioned.  

---

## 8. Ownership matrix (widgets)

| Widget | Main | Analytics | Cricket | Broadcaster | eCommerce |
|---|---|---|---|---|---|
| App users / platforms / user growth | ✅ | ❌ | ❌ | ❌ | ❌ |
| Live streams | ✅ | ❌ | ❌ | ❌ | ❌ |
| Highlights | ✅ | ❌ | ❌ | ❌ | ❌ |
| Posts / reports / support pulse (counts) | ✅ | ❌ | ❌ | ❌ | ❌ |
| Cloudflare / Firebase Apps / Web (GA) | ❌ | ✅ | ❌ | ❌ | ❌ |
| YouTube API daily quota | ❌ | ✅ | ❌ | ❌ | ❌ |
| Tournaments / **tournament** fixtures / teams | ❌ | ❌ | ✅ | ✅ (ops lists) | ❌ |
| Quick matches (`kind = quick`) | ❌ | ❌ | ✅ | ❌ | ❌ |
| Live/recent cricket matches (tournament kind) | ❌ | ❌ | ✅ | ✅ (schedule-oriented) | ❌ |
| Shop KPIs | ❌ | ❌ | ❌ | ❌ | ✅ |

---

## 9. Design / engineering constraints

1. **Tokens first** — no new hex; charts use `--chart-*` / `--n-*` (see UI polish handoff).  
2. **Shared KPI chrome** — `app-stat-card`; Main should not reintroduce decorative icon-hero tiles.  
3. **One round-trip per dashboard** — keep single aggregate endpoints (same pattern as cricket today).  
4. **Do not break broadcast staff** — `canMatch` order must stay first on `path: ''`.  
5. **eCommerce untouched** in this project.  
6. **Players vs Users naming** — stop calling platform user growth “Player Growth”; Main uses “User growth” / “App users”. Never show the same `User::user()` count as “Players” on Cricket.  
7. **Kind filters are mandatory** on every match aggregate/list (§0.1).  
8. **API auth** — dashboard aggregates use `admin.full`, not bare `admin.only` (§0.2).  
9. **Cache Main** briefly (~60s).  
10. **Index** `matches(kind, status)` with the build.  
11. **Schema honesty** — no `viewer_count`; highlights use `is_active` / `views_count`; report/support statuses use real enums/strings.  
12. **Icons** — only names already in `tabler-icons.pick.ts`.  

---

## 10. Decisions (locked)

| # | Topic | Decision |
|---|---|---|
| 1 | Players KPI | **Drop from Cricket.** Main shows **App users**. Future cricket “players” needs a real definition (e.g. squad membership). |
| 2 | Moderation on Main | **Counts only** in v1 (no recent-reports list). |
| 3 | Broadcast staff + `/dashboard/cricket` | **Keep** existing `backofficeScopeGuard` redirect to `/tournaments-management/tournaments`. No new guard. |
| 4 | Exact Main KPI set | **Defer** drama / push / ads. |
| 5 | Quick-match “live” | **`status = in_progress`** (`MatchStatusEnum::IN_PROGRESS`). |
| 6 | Support “open” | Count **`open` + `in_progress`** as backlog. |
| 7 | Live streams “on air” | Count **`live` + `starting`**. |
| 8 | Breadcrumbs | Keep **`hideBreadcrumb: true`**; no visible trail until product flips that. |
| 9 | Login landing | Unchanged: `safeReturnUrl()` → `/dashboard` (becomes Main for admins). |

---

## 11. Success criteria

- Admin opens `/dashboard` → Main Platform home with users + streams + highlights (no tournament phase chart; **no** CF/GA/quota widgets).  
- Admin opens `/dashboard/analytics` → Cloudflare + Firebase Apps + Web + YouTube quota cards.  
- Admin opens `/dashboard/cricket` → cricket ops with **tournament-only** fixture KPIs **and** separate **quick matches**; no App Users / Players / Platforms widgets.  
- Broadcast staff `/dashboard` UI unchanged; **API 403** on Main, Analytics, and cricket dashboard-stats.  
- Sidebar labels match URLs; icons pass `check:icons`.  
- Feature tests exist for Main, Analytics, and Cricket endpoints (including broadcast 403 + kind split).  
- Main + Analytics payloads cached ~60s; `matches(kind, status)` indexed.  
- No production e2e targeting.  

---

## 12. File touch list (expected)

**API**

- `routes/api/v1/admin.php`  
- `Http/Middleware/AdminFull.php` (new) + alias in `AdminOnlyServiceProvider` (or equivalent)  
- `Http/Controllers/Admin/MainDashboardController.php` (new; no CF/GA)  
- `Http/Controllers/Admin/AnalyticsDashboardController.php` (CF/GA + YouTube quota)  
- `Http/Controllers/Admin/CricketDashboardController.php` (kind filters + quick matches + trim users)  
- Migration: `matches(kind, status)` index  
- Feature tests under `tests/Feature/Admin/…` (start from scratch)

**Backoffice**

- `pages/dashboard/dashboard.routes.ts`  
- `pages/dashboard/main-dashboard/*` (platform pulse only)  
- `pages/dashboard/analytics-dashboard/*` (traffic + quotas)  
- `pages/dashboard/cricket-dashboard/*` (slim + quick matches)  
- `layouts/full/shared/nav/sidebar-data.ts`  
- `models/main-dashboard.models.ts`, `models/analytics-dashboard.models.ts`, `services/…`  
- **Not:** a new admin-only cricket/analytics route guard  

**Follow-up (separate ticket)**

- Broader API lockdown: replace or layer `admin.only` so broadcast staff cannot call users / support / posts / reports admin routes.

---

*End of brief. §0 blockers and §10 decisions are closed; implementation may proceed against this document.*

## 13. Analytics dashboard v2 (`/dashboard/analytics`) — review + rebuild

Reviewed end to end and rebuilt for a non-technical reader. Same route, guard (`admin.full`) and endpoint (`GET v1/admin/analytics-dashboard-stats`); the payload is additive except the GA top-level legacy mirrors (`dau`, `wau`, `active_users_30d_*`, …), which were dropped — the FE was the only consumer.

**Bugs fixed**
- "Apps DAU 0": GA reports `active1DayUsers` for *today* as 0 until processing catches up. All periods now use complete days: "this week" = 7 days ending yesterday (GA property TZ), compared with the 7 before.
- Period/calendar dates were the server's UTC calendar; now anchored on GA's last returned day.
- Cold load ~15 s (≈13 sequential GA calls + an OAuth token fetch each time) → ~3 s: reports go out as `batchRunReportsAsync` (5 per batch) + realtime `runRealtimeReportAsync`, all in parallel via `Utils::all`; the OAuth token is cached (`FetchAuthTokenCache` → `storage/framework/cache/google-auth`).
- Charts rendered grey: ApexCharts can't derive gradients from `var(--token)`. Colours are resolved at runtime (`readPalette()`), re-read when `html.dark-theme` flips. Stacked *areas* overlap to the baseline in Apex → daily chart is stacked columns.

**API additions** (`GoogleAnalyticsService`, `CloudflareAnalyticsService`, controller)
- GA: `period`, `overview{current,previous,actives}`, per-block `current/previous`, `daily` (30d by platform + new users), `countries`, `heatmap` (7×24, 28d), `top_screens` / `top_pages` (humanised by `ScreenNameFormatter`, ids collapsed), `channels` (web), `app_versions` (+ "Older versions", `latest` flag), `new_vs_returning`, realtime `per_minute` / `countries` / `screens`. Insight reports fail soft.
- Cloudflare: one 48h hourly query → last 24h vs previous 24h, `hourly` series, `countries`, `status` classes, `cached_*`; falls back to the old totals queries.
- Controller: `generated_at`, `youtube_quota.resets_at` (midnight Pacific), cache 30 s.
- Tests: `AnalyticsDashboardTest` (4) + `ScreenNameFormatterTest` (4).

**UI** (`analytics-dashboard.component.*`, `analytics-dashboard.utils.ts` + spec)
Intro with live pill + refresh (silent auto-refresh every 60 s while visible) → 4 plain-English headlines → 6 KPI tiles with week-over-week trend (two with sparklines) → daily people by platform + "Right now" (per-minute bars, platforms, what they're doing) → countries / phones & website donut + new-vs-returning / app versions → when fans are online heatmap / most viewed (app ↔ website) → servers (Cloudflare facts + hourly cached-vs-origin bars + countries), YouTube budget meter, how people find tapeya.com. Uses shared `app-stat-card`, `app-surface-card`, `app-icon-badge`, `app-ui-button`, `p-selectbutton`; new widget CSS is component-scoped and tokenised. New icons registered in `tabler-icons.pick.ts`.
