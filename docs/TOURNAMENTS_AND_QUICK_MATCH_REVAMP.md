# Tournaments & Quick Match — Revamp Design

Status: **Implemented** (all 11 steps, 2026-12-03). Approved plan below; where the build differs from the plan, §5 *As built* wins.
Scope: `client/src/features/tournaments`, `client/src/features/matches` (setup, toss, quick match, fixtures; the ball-by-ball scoring desk is treated as a stable core), and the matching Laravel API (`routes/api/v1/user.php`, User controllers, `Services/Tournament`, `Services/QuickMatch`, `TournamentMatch`, `Team`, `Tournament`).
UI rules: `docs/APP_UI_KIT.md`. Auth screens are out of scope.

---

## 1. Current-state map

### 1.1 Data model (as built)

| Table / model | Role | Notes |
|---|---|---|
| `tournaments` / `Tournament` | Event | `tournament_type` open/private, `number_of_teams` (cap), `number_of_groups` (1 = single table), dates, venue, city/country, prize, `status` **active/inactive only**. No format, no default overs/players. |
| `event_team` pivot (`tournament.teams()`) | Teams in a tournament | `group_index` per team. |
| `teams` / `Team` | Club | Owner `user_id`, `created_by`. Global. |
| `team_user` (`team.players()`) | **Team roster = "tournament squad"** | One roster per team, shared by **every** tournament the team plays in and by quick matches. |
| `matches` / `TournamentMatch` | **One table for both kinds** | `kind` = `tournament` \| `quick`; `tournament_id` null for quick; `group_index`; schedule (date/time/venue); format (`overs`, `players_per_side`); toss; result; status `scheduled → toss_done → live → completed/cancelled`. |
| `match_squads` | Match squad (bench + XI candidates) | Per match per team. |
| `match_players` | Playing XI | Quick: promoted from squad at toss. Tournament: declared via Declare Squad screen inside the desk. |
| `innings`, `balls`, `player_match_*` | Scoring core | Shared by both kinds already. |

**Good news:** Quick Match and tournament fixtures already share one match/scoring core (same table, same desk, same scorecard, same channels). The duplication is in **setup** and **team/squad semantics**, not scoring.

### 1.2 Authorization (as built)

No Laravel policies — gates live on `User`: `canOperateTournamentInApp` (organizer / creator / broadcaster), `canOperateMatchInApp` / `canScoreMatchInApp` (kind-first: quick → owner, tournament → staff, admin break-glass), `canViewMatchScorecardInApp` (staff, quick = any user, tournament = only if open), `canManageTeam`.

### 1.3 Flows

#### A. Create tournament
- **Screens:** `/tournaments/create` → `CreateTournamentWizard` (2 steps: Details, Where & When) → lands on workspace.
- **API:** `POST /tournaments` (`StoreUserTournamentRequest` → `TournamentCreationService::createForUser`). Instant, no approval.
- **State:** created `active`.
- **Gaps:** no edit (`PATCH` exists only in admin), no delete/archive for organizers, no format or default overs/players, prize is force-prefixed with "PKR".

#### B. Organizer workspace
- **Screens:** `/tournaments/:id/workspace` → `TournamentDetailPage` (fetch + redirect non-managers to public) → renders `TournamentWorkspacePage` (fetches again, own loading/error chrome). Stage cards 1·Teams 2·Squads 3·Fixtures, team rows per group, footer with Squads / Add Fixture / Public Page.
- **API:** `GET /tournaments/:id`, `GET /tournaments/:id/teams`, `GET /tournaments/:id/squad-occupancy` (used to **count** squad sizes), `DELETE /tournaments/:id/teams/:team`.
- **Gaps:** organizer cannot **see the fixture list** in the workspace (only a count); no reschedule / cancel / delete fixture; "Score Match Day" jumps to the global `/matches` list, not this tournament's fixtures.

#### C. Teams & registration
- **Screens:** `ManageTeamDialog` (493 lines: search clubs, create club, attach to group).
- **API:** `GET /teams?search=`, `POST /teams`, `POST /tournaments/:id/teams` (`team_ids`, `group_index`), `PATCH /tournaments/:id/teams/:team` (group move — **unused by client**), `DELETE …`.
- **Gaps:** no self-registration / join request (organizer adds every team); quick-match ad-hoc teams appear in club search (see F).

#### D. Squads
- **Screens:** `/tournaments/:id/squad?team=` → `SquadTeamEditor` (team chips, search, autosave).
- **API:** `GET/POST /teams/:team/squad` (syncs **global** `team_user`), conflict check via `TournamentTeamSquadValidator` (a player can't be in two teams of the same tournament).
- **Problem:** the squad is **team-global**. Editing a team's squad for Tournament A silently changes it for Tournament B and for that team's quick matches; Quick Match create also appends walk-ups to the team roster. Occupancy rules are tournament-scoped but storage is not.

#### E. Fixtures & scheduling
- **Screens:** `/start-match?tournamentId=` → `StartMatchPage` / `useStartMatchForm` (pick tournament, group/knockout, sides, venue, date, time, overs, players, thumbnail) → **Start** (create + go to toss) or **Save fixture**.
- **API:** `POST /tournaments/:id/matches` (`TournamentMatchSchedulingService::schedule`), `GET /tournaments/:id/matches?all=1`.
- **Gaps:** fixtures are created one at a time (no round-robin generator); overs/players re-entered per fixture; no edit/cancel for organizers (service `update()` + `UpdateTournamentMatchRequest` exist but are wired only to admin); "Start a Match" always **creates a new fixture** — it can't start an already-scheduled one (that only happens from `/matches`).

#### F. Quick Match
- **Screens:** `/quick-match` → `QuickMatchFormBody` + `QuickMatchSetupPanels` + `AddQuickMatchPlayerSheet` (name sides, add players by account or name+phone, overs/players steppers) → **Toss** (only when both sides are full) or **Save**.
- **API:** `POST /quick-matches` (`QuickMatchService::create`), `POST /quick-matches/:id/teams/:team/players` (used by Declare Squad in-desk). `GET /quick-matches`, `GET/PATCH /quick-matches/:id`, `DELETE …/players/:user` are **not used by the client**.
- **Behaviour:** every quick match creates **two new `Team` rows** from free-text names (unless `team_id` sent — client never sends it), and walk-ups become `User` rows. Toss promotes squad → XI.
- **Gaps:** can't reuse a saved team or "rematch"; ScreenBar says "Step 1 of 2" on a single-screen form; team table pollution.

#### G. Toss → scoring desk → result (shared core)
- **Screens:** `/matches/:id/toss` (`MatchTossBody`), `/matches/:id/score` (`ScoringDesk` — redirects to toss if not recorded), lifecycle sheets (Declare Squad, crease setup, wicket, extras, end innings/match, declare result), `/matches/:id/settings`, `/matches/:id/graphics`.
- **API:** `PATCH /matches/:id/toss`, `PATCH …/crease`, `POST/PATCH/DELETE …/innings/:i/balls`, lifecycle endpoints, `GET …/match-state`, `GET …/scorecard`; Reverb `MatchStateUpdated` etc.
- **Bug:** `MatchTossController::update` has **no status guard** — re-PATCHing the toss on a live match overwrites the toss winner and sets status back to `toss_done` while innings (already created) keep the old batting order.

#### H. Public views
- **Screens:** `/tournaments/:id` (Live · Schedule · Table · Teams · Squads · Stats), `/upcoming-tournaments`, `/scorecard` (hub), `/match/:id` (fan match card).
- **API:** `GET /tournaments?all=1`, `GET /tournaments?all=1&with_matches=1` (**loads every open tournament with every match, unpaginated** for the scorecard hub), `/standings`, `/season-stats`.
- **Gaps:** upcoming fixtures on the public schedule aren't tappable (only live/result link to the match card); **private tournaments are readable by any signed-in user** via `GET /tournaments/:id`, `/teams`, `/matches`, `/standings`, `/season-stats` (only the per-match scorecard is gated).

### 1.4 Dead / duplicated code

| Item | Where |
|---|---|
| `TournamentDetailPage` wraps `TournamentWorkspacePage` — two loading/error shells, two fetches of the same tournament. | client tournaments/pages |
| Two match-setup forms (`StartMatchFormBody` 390 + `useStartMatchForm` 233; `QuickMatchFormBody` + panels + `useQuickMatchForm`) duplicating overs/players steppers, side pickers and submit plumbing. | client matches/ui |
| `tournamentNextAction` → "Score Match Day" → global `/matches`. | client tournaments/lib/nextAction.ts |
| Unused endpoints: `GET /quick-matches`, `GET/PATCH /quick-matches/:id`, `DELETE /quick-matches/:id/teams/:team/players/:user`, `PATCH /tournaments/:id/teams/:team`. | api user routes |
| `TournamentMatchSchedulingService::update` reachable only from admin. | api |
| Squad counts derived client-side from the occupancy endpoint instead of `teams` returning `squad_count`. | client + api |

---

## 2. Problems (ranked)

1. **Correctness / security:** toss can be re-recorded mid-match; private tournaments leak to any user.
2. **Organizer can't run a tournament end-to-end in-app:** no fixture list in workspace, no edit tournament, no reschedule/cancel fixture, no bulk fixtures, can't start a scheduled fixture from the tournament.
3. **Squads are team-global**, so tournaments and quick matches overwrite each other's rosters.
4. **Quick Match creates throwaway teams** every time and can't reuse saved sides.
5. **Two parallel setup forms** for what is one domain operation ("create a match between two sides with a format").
6. **Scorecard hub over-fetches** every open tournament + all matches.

---

## 3. Target architecture

### 3.1 Domain model

```
Tournament ─┬─ format: league | groups_knockout | knockout      (new)
            ├─ default_overs, default_players_per_side          (new, nullable → fixtures inherit)
            ├─ number_of_groups, number_of_teams (cap)
            └─ TournamentTeam (event_team: group_index)
                 └─ TournamentSquad  (new tournament_team_players: tournament_id, team_id, user_id)

Team ── team_user (club roster — the team's default pool; seeds tournament squads)
     └─ is_ad_hoc (new bool; quick-match one-off sides, hidden from club search)

Match (matches, kind = quick | tournament)  ← one core for both
     ├─ schedule (date/time/venue), format (overs, players_per_side), group_index, stage
     ├─ status: scheduled → toss_done → live → completed | cancelled   (guarded transitions)
     ├─ match_squads → match_players (XI) → innings → balls
```

Rules:
- **One match core.** Quick and tournament matches differ only in *who may operate* (owner vs tournament staff), *where sides come from* (any team vs attached teams), and *where the squad comes from* (ad-hoc picks vs tournament squad). Everything from toss onward is identical (already true).
- **Tournament squad is per tournament.** `tournament_team_players` is the source for a tournament match's squad; backfilled from `team_user` for existing tournaments. Club roster stays as a convenience pool.
- **Status transitions are enforced server-side** in one place (`MatchStatusTransitions` helper used by toss, reschedule, cancel, lifecycle).

### 3.2 API shape (additions/changes; existing routes stay compatible)

| Method & path | Purpose |
|---|---|
| `PATCH /tournaments/:id` | Organizer edits details, dates, cap, groups (groups/cap locked once fixtures exist), defaults, format. |
| `GET /tournaments/:id/teams` | Adds `squad_count` per team (drop client-side occupancy counting). |
| `GET/PUT /tournaments/:id/teams/:team/squad` | Tournament-scoped squad (conflict rule unchanged). |
| `POST /tournaments/:id/fixtures/generate` | Round-robin per group (or all teams for league); `dry_run=1` returns a preview; skips pairs that already have a fixture. |
| `PATCH /matches/:id` | Organizer/owner reschedule: date, time, venue, overs, players (pre-toss only). |
| `POST /matches/:id/cancel` | Cancel a scheduled fixture (pre-toss) — reuses `cancelled` status. |
| `PATCH /matches/:id/toss` | **Rejects** unless status `scheduled` (409). |
| `GET /matches/feed?state=live\|upcoming\|recent` | Paginated public match feed (open tournaments + quick matches) for the scorecard hub. |
| `POST /quick-matches` | Accept `home.team_id` / `away.team_id` (already supported server-side) — client starts sending it; new-name sides are created `is_ad_hoc`. |
| Visibility | One `canViewTournament(Tournament)` gate (open → anyone; private → staff + players in its squads) applied to show/teams/matches/standings/season-stats. |

Removed after client migration: `GET /quick-matches`, `GET/PATCH /quick-matches/:id`, unused remove-player route (kept if admin uses them — verified per route before deletion).

### 3.3 User workflows

**Organizer (workspace `/tournaments/:id/manage`):**
1. Create (wizard adds *Format* + *Default overs / players*) → workspace.
2. **Teams** tab: add/create teams per group, see squad readiness (`squad_count`).
3. **Squads**: tournament-scoped editor (seeded from club roster on first open).
4. **Fixtures** tab: list grouped by day with status; *Generate fixtures* (preview → confirm); *Add fixture*; per row: **Start / Resume scoring**, **Edit**, **Cancel**.
5. **Settings** sheet: edit tournament.
Public page button stays in the footer.

**Scorer:**
- `/matches` remains the "my matches" hub. *New match* → **Quick Match** or **Tournament Fixture**.
- Tournament fixture start: pick a **scheduled fixture** first (most common), with "Create a new fixture" as the fallback — fields prefilled from tournament defaults.
- Quick Match: each side is **a saved team** (search my teams, last opponents) **or a new name**; players as today. Single screen (fix "Step 1 of 2").
- Both funnel into the same toss → desk.

**Public:** tournament hub unchanged in structure; upcoming fixtures become tappable (match card shows pre-match info); scorecard hub uses the paginated feed.

### 3.4 Frontend structure

- `features/matches/setup/` — shared `MatchFormatFields` (overs/players steppers), `SidePicker` (team search + new), `ScheduleFields`, `useCreateMatch` (one submit path that branches on kind). Quick Match and Tournament Fixture pages become thin compositions.
- `features/tournaments/manage/` — workspace page with `Tabs` (underline variant): Overview · Teams · Fixtures; `FixtureRow`, `GenerateFixturesSheet`, `EditFixtureSheet`, `EditTournamentSheet`.
- Collapse `TournamentDetailPage` + `TournamentWorkspacePage` into one page; `/workspace` redirects to `/manage`.

---

## 4. Migration plan (ordered; each step leaves eslint, `tsc -b`, vitest, `npm run build`, and the API suite green)

| # | Step | Layer | Done when |
|---|---|---|---|
| 1 | **Toss guard** — 409 unless `scheduled`; feature test (re-toss on live match rejected). | API | Test passes; desk unchanged. |
| 2 | **Private tournament visibility** — `canViewTournament` gate on show/teams/matches/standings/season-stats + tests. | API | Non-member gets 403 on private; open unchanged. |
| 3 | **Organizer fixture management API** — `PATCH /matches/:id` (pre-toss reschedule), `POST /matches/:id/cancel`, `squad_count` on tournament teams; tests. | API | Tests cover staff/non-staff, pre/post toss. |
| 4 | **Workspace rebuild** — single page, Tabs Overview·Teams·Fixtures; Fixtures list with Start/Resume/Edit/Cancel; drop occupancy-count hack; `/workspace` → `/manage` redirect. | Client | Verified 320–412px; vitest for fixture-row state logic. |
| 5 | **Edit tournament** — `PATCH /tournaments/:id` + `EditTournamentSheet`; tournament `format`, `default_overs`, `default_players_per_side` migration; wizard gains Format + defaults. | API + Client | Create/edit round-trip; groups/cap locked once fixtures exist. |
| 6 | **Fixture generator** — service + `POST …/fixtures/generate` (dry run + commit), `GenerateFixturesSheet`. | API + Client | Round-robin counts correct per group in tests. |
| 7 | **Shared match setup** — extract `features/matches/setup/*`; Tournament Fixture start picks scheduled fixture first, prefilled defaults; Quick Match uses same fields; fix "Step 1 of 2". | Client | Both flows reach toss; existing payload tests still pass. |
| 8 | **Quick Match reuses saved teams** — `teams.is_ad_hoc` migration (backfill quick-only teams), club search excludes ad-hoc; client `SidePicker` sends `team_id`. | API + Client | New-name sides flagged; saved team rematch works. |
| 9 | **Tournament-scoped squads** — `tournament_team_players` + backfill from `team_user`; squad endpoints; validator reads it; tournament match squads seed from it; squad editor switches. | API + Client | Editing a squad in T1 no longer changes T2. |
| 10 | **Public polish** — tappable upcoming fixtures; `GET /matches/feed` + scorecard hub switch. | API + Client | Hub no longer loads all tournaments' matches. |
| 11 | **Cleanup** — remove unused routes/endpoints/components found above; update `docs/API.md`. | Both | No references remain; suites green. |

Risk notes:
- Steps 1–4 are low-risk and deliver the most organizer value; steps 8–9 touch data (migrations with backfill) and should land behind tests on a copy of seeded data.
- Seeded live match **32** is never mutated during verification (no toss/ball actions on it); new fixtures are created for click-through testing.
- Native app builds share the API: all API changes are additive until step 11.


---

## 5. As built (2026-12-03)

Everything below is uncommitted on `develop`; the API suite (1,763+ tests) and client eslint / `tsc -b` / vitest / `npm run build` were green after each step.

### 5.1 Deviations from the plan (and why)

| Plan | Built | Why |
|---|---|---|
| Tournament `format` column (league / groups_knockout / knockout) | **Not added.** Format stays derived from `number_of_groups` (1 = single table). | A second source of truth for the same fact; knockout stages are already created as ad-hoc fixtures. |
| `POST /matches/:id/cancel` | `DELETE /matches/:id` (scheduled fixtures only, refuses if a stream exists) + `PATCH /matches/:id` for edits. | Organizers asked for "remove", and a scheduled fixture has no data worth keeping. |
| `tournament_team_players` **backfilled** from `team_user` | **No backfill.** `tournament_team.has_own_squad` flags a saved tournament squad; until then the team falls back to its club roster (`team_user`). | The shipped Capacitor app (`app/`) still edits squads via `POST /teams/:id/squad`. A backfill would silently detach its edits from tournaments; the fallback keeps it working while the web editor writes tournament-scoped squads. |
| `GET /matches/feed?state=live\|upcoming\|recent` incl. quick matches | `GET /matches/feed?tournament_id=&page=&per_page=` — open-tournament fixtures only, server-sorted live → upcoming → results. | Matches the scorecard hub it replaces (open tournaments only). Quick matches are *unlisted*, not secret: kept out of feeds, but anyone signed in with the id (a shared link) can open the card. |
| `features/matches/setup/` with `SidePicker`, `ScheduleFields`, `useCreateMatch` | `setup/MatchFormatFields` only; Quick Match got a `SavedTeamPickerDialog`; Start a Match got a fixture-first list. | The two submit paths differ (quick sides + players vs. tournament teams + schedule); one shared hook would have been branching glue. |

### 5.2 API (user, `auth:api`)

| Endpoint | Notes |
|---|---|
| `POST /matches/:id/toss` | 409 unless `scheduled`, or `toss_done` with no balls (correcting a toss realigns innings 1/2). |
| Tournament reads (`show`, teams, squad-occupancy, matches, standings, season-stats, reactions) | 403 on private tournaments unless admin, staff, team owner, or on a squad (`User::canViewTournament`). |
| `GET /matches/:id`, `GET /matches/:id/teams/:team/squad`, `…/playing-eleven` | Same rule via `canViewMatchScorecardInApp` (private fixtures hidden from outsiders; quick matches viewable by id). |
| `PATCH /tournaments/:id` | Staff only. Cap ≥ attached teams; groups locked once fixtures exist; dates ordered (also when only one date is sent). Accepts `default_overs`, `default_players_per_side`. |
| `POST /tournaments/:id/fixtures/generate` | `{start_date, times[1..4], dry_run?}` → `{fixtures, created, skipped_teams}`. Circle-method round robin per group; skips existing pairs, so re-running fills gaps. `skipped_teams` lists teams with no group (group stage only). |
| `PATCH /tournaments/:id/teams/:team` | `{group_index}` — move a team to another group. Staff only; 409 once the team has a non-cancelled fixture (standings pair a team's group with each fixture's group). |
| `PATCH /matches/:id`, `DELETE /matches/:id` | Scheduled tournament fixtures, staff only. Swapping a side drops the old side's match squad / XI. |
| `POST /tournaments/:id/matches` | `venue_name`, `overs`, `players_per_side` optional — fall back to tournament venue / defaults (20 / 11). |
| `GET /tournaments/:id/teams` | Adds `squad_count` (effective tournament squad) and `own_squad`. |
| `GET` / `PUT` / `DELETE /tournaments/:id/teams/:team/squad` | Tournament-scoped squad (`{team_id, own_squad, players}`); PUT by staff or team owner, cross-team conflict checked per tournament. Admin `…/teams/:team/squad` writes the same table. |
| `GET /teams?mine=1` | My teams incl. Quick Match sides (`is_ad_hoc`). Club search (`GET /teams` without `mine`) hides ad-hoc sides. |
| `POST /quick-matches` | Typed side names create `is_ad_hoc` teams; `home.team_id` / `away.team_id` reuse a saved team. Attaching an ad-hoc team to a tournament promotes it to a club. |
| `GET /matches/feed` | `{items, tournaments, next_page}`. Order: live, then upcoming soonest-first (undated last), then results latest-first. Replaces `GET /tournaments?all=1&with_matches=1` in the web client (the old param stays for native). |

Migrations: `2026_12_03_100000_add_match_defaults_to_tournaments_table`, `2026_12_03_110000_add_is_ad_hoc_to_teams_table` (backfills quick-only teams), `2026_12_03_120000_create_tournament_team_players_table`.

Match squad rule (`MatchSquadRules::rosterSubsetError`): tournament fixtures must pick from the effective tournament squad; quick matches and legacy fixtures whose sides were never attached keep the club-roster rule.

### 5.3 Client

- `/tournaments/:id/manage?tab=teams|fixtures` — one workspace (old detail/workspace pages removed; `/workspace`, `/teams` redirect). Edit Tournament sheet, Fixtures tab (grouped by day, Start / Resume / View, Edit / Remove before toss), Generate Fixtures (preview → add).
- Start a Match: scheduled fixtures of the picked tournament are listed first (tap → toss); the form below creates a new fixture with the tournament's default format.
- Quick Match: shared `MatchFormatFields`; each side can be a saved team (roster pre-loaded) or a new name.
- Squad editor, Declare XI pool and the public squads tab read the tournament squad (`getSquadPool`).
- Public schedule: every fixture opens its match card. Scorecard hub pages through `/matches/feed` with server-side tournament chips.

### 5.4 Follow-ups

From the end-to-end review (P0 items are fixed above):

- **P1 UX (done 2026-12-03):**
  - Start a Match: when the tournament has scheduled fixtures, only those are shown (tap to toss), with a *Create a New Fixture* tile; there is a loading state for fixtures.
  - Quick Match: a labelled *Use Saved Team* button.
  - Manage page:
    - Stage cards are shortcuts (Teams / Fixtures tabs, Squads page).
    - The Fixtures tab has a sticky Generate / Add Fixture footer.
    - Public Page moved into the header.
  - Pre-match card shows the kickoff date and time.
  - One overs/players control (`MatchFormatFields`, 1–255 overs, 2–20 players) in Quick Match, Start a Match, the create wizard, Edit Tournament and Edit Fixture. Tournament `default_overs` now allows up to 255 in the API.
  - Squad editor says whether it follows the club roster and offers *Reset to Club Roster*. `DELETE /tournaments/:id/teams/:team/squad` is refused if the club roster would clash with another team.
- **P2 (closed 2026-12-03):**
  - Done:
    - Feed lists upcoming fixtures soonest-first (`MatchFeedTest`).
    - Generator allows up to 4 daily slots in both the UI and the API. The dry run returns `skipped_teams`, and the sheet warns about them.
    - Manage → Teams:
      - With groups, each team row has a menu with *Move to Group X* (only groups with a free slot) and *Remove Team*.
      - Teams with no group get their own *No Group* section with a warning. Before this they were shown in Group A, but the generator and standings leave them out.
      - The API refuses a move once the team has fixtures.
    - Declare XI for a tournament fixture with nothing declared yet starts from the whole tournament squad. The first *players-per-side* are in the XI and the rest are on the bench. Captain and keeper are still picked by hand.
    - Admin `squad_player_count` counts the effective squads: the tournament squad where a team has one, otherwise the club roster (`Tournament::scopeWithSquadPlayerCount`, `TournamentSquadPlayerCountTest`).
    - `docs/API.md` points to the endpoint list in §5.2.
  - Deferred, with reasons:
    - **Archive tournament.** `tournaments.status` (active/inactive) is a backoffice flag that no user endpoint filters on. Archiving needs a product decision first: what hides (discover, feed, my lists) and what becomes read-only.
    - **Drop quick-match routes.** The shipped Capacitor app (`app/src/store/api/quickMatchApi.js`) still calls GET/PATCH `/quick-matches`, and add/remove players, so they stay.
    - **`with_matches`.** Still used by native (`UpcomingTournaments`, `ScorecardHome`). Retire it once native moves to `/matches/feed`.

- Once native ships the tournament squad endpoints, retire the `has_own_squad` fallback with a one-off backfill.
- `GET /tournaments?with_matches=1` and the legacy quick-match GET/PATCH routes can be removed after native stops using them.
