# QA — Tournaments & Quick Match (manual, browser)

Date: 2026-12-03 · Local dev (client :5180, API :8000, Reverb :8080) · Logged in as the seeded organizer.
Test data, all created through the UI:
- Tournament **QA Cup** (id 25): 2 groups, 4 teams, 1 over, 2-a-side.
- Fixtures: 34 (completed), 35 (toss done).
- Quick Match 37: QA Lions vs QA Falcons (completed).

Seeded tournament 21 and live match 32 were not touched.
Viewports: 360px was the main one; I spot-checked 320px and 412px.

Legend: ✅ pass · ❌ bug (see Bugs) · ⚠️ works, but has an issue · ⏭️ not tested (reason given)

## Checklist

### A. Create tournament
- ✅ The wizard opens from My Tournaments and from Start a Match.
- ✅ Validation works for name, short name, dates (end before start is blocked), team cap and groups.
- ✅ Tournaments carry no format; each fixture and Start a Match picks overs / players per side (20 / 11 by default).
- ⚠️ Create, then the success screen, then Open Workspace. Found bugs 5 and 6, both fixed.

### B. Teams, groups, squads
- ✅ Add a new club team into a group.
- ✅ Add an existing team (search, then attach).
- ❌ Group caps and the full state: bug 1 (fixed).
- ✅ Move a team between groups from the ⋯ menu. Moving is blocked (409) once the team has fixtures.
- ✅ Remove a team (with confirm). Removal is blocked while the team has fixtures.
- ✅ Squad editor: add and remove players, autosave, and the "Taken" conflict with another team.
- ✅ Reset to Club Roster.
- ❌ Squad readiness counts: bugs 2 and 3 (fixed).

### C. Fixtures
- ✅ Generate: preview, then add. Left-out teams are listed.
- ✅ Re-running Generate only fills gaps ("Nothing to Add").
- ✅ Edit a fixture (date, time, venue, overs). ⚠️ Swapping sides is not offered (see Suggestions).
- ✅ Remove a fixture.
- ✅ Add a single fixture via Start a Match; the defaults come from the tournament.
- ✅ A group move is blocked once fixtures exist.

### D. Tournament match
- ❌ Start from a fixture, then the toss: bug 15 (fixed). Bug 1-b (fixed) was found here too.
- ✅ Declare XI is pre-filled from the tournament squad, with the first N players marked as playing.
- ✅ Scoring to a result:
  - openers, bowler, runs, Undo, a wide;
  - the innings switch and target;
  - wicket to all out;
  - result, then Man of the Match.
- ❌ Over runs and "Last 6" exclude the wide/no-ball penalty: bug 2-b (fixed).
- ✅ The result shows on the workspace, the public Schedule and the Table.
- ❌ NRR is wrong for an all-out side: bug 3-b (fixed).

### E. Public views
- ✅ Public page tabs: Live, Schedule, Table, Teams, Squads.
- ✅ Scorecard feed: live first, then upcoming soonest-first, then results latest-first. Tournament chips work.
- ✅ Match card shows the pre-match, live and result states.

### F. Quick Match
- ✅ Typed side ("QA Falcons") plus search-added players. Players already on the other side are hidden.
- ⚠️ Saved team: it loads the club roster. QA Lions has no club players, so the roster loaded empty with no explanation (see Suggestions).
- ⚠️ Walk-up needs a phone number (see Suggestions).
- ❌ Toss & Start, then toss, then score: bug 15 (fixed). After the fix the scoring went cleanly to "QA Falcons won by 1 wicket" (correct for 2-a-side), and Skip Man of the Match works.
- ✅ The match appears in My Matches under Done.
- ❌ The starting hint showed as a red error: bug 14 (fixed).

## Bugs

| # | Severity | Area | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| 15 | High | Toss (all matches) | Save the toss and tap Start Scoring. | The score pad opens. | The toss saves, but the score page reads the stale cached fixture ("no toss") and redirects back to the toss sheet, which resets. The scorer is stuck. | **Fixed**: the toss mutation seeds the fixture cache from its response (`matchScoringApi.updateToss.onQueryStarted`). |
| 1-b | High | Realtime / scoring | Score any ball while Reverb is down. | The ball saves and the request succeeds. | The ball saves but the request returns a raw "Pusher error: cURL error 7". The scorer retries and records duplicate balls. | **Fixed**: `MatchStateUpdated::dispatch` logs broadcast failures and no longer throws. Unit test added. |
| 3-b | High | Standings | A side is all out in 0.3 of 1 over. | NRR charges an all-out side its full quota. | The winner showed −9.000. | **Fixed**: `TournamentStandingsService`, with test `TournamentStandingsNrrTest`. |
| 2-b | Medium | Scoring pad | Bowl a wide. | The over chip and "Last 6" include the 1-run penalty. | The penalty was missing. | **Fixed**: `ballTokenRuns` helper, used by OverTimeline, MatchBand and the desk. |
| 1 | Medium | Groups | Add a team to a group that is already full. | Refused, and full groups can't be picked. | The team was accepted, giving "3 / 2 full" and a contradictory "Group B needs 2 more". | **Fixed**: the server refuses (422) on attach and move; the Add Team picker disables full groups ("Group A · Full"). Test added. |
| 2 | Medium | Squads | A 2-a-side tournament. | Readiness uses players per side. | It was hard-coded to 11: "short of 11", "x / 11 Min XI", Needs N. | **Fixed**: `tournamentXi()` is used by the workspace, the squad editor and the fill bar. Later replaced: tournaments have no players per side, so a squad is ready at `SQUAD_MIN_PLAYERS` (2). |
| 3 | Medium | Squads page | Open Squads. | "N of M ready" and per-team chip counts. | It counted only the selected team ("1 of 4" while the workspace said 3/4), and only the selected chip had a count. | **Fixed** |
| 4 | Low | Copy | Look at the group labels. | One naming scheme everywhere. | "Group 1/2" in Add Team, Start a Match, the squad editor, the public Teams/Schedule and the standings API; "Group A/B" elsewhere. | **Fixed**: `groupName()` everywhere; the API `group_name` is now "Group A". |
| 5 | Low | Wizard | Success screen at 360px. | The buttons fit. | "Open Workspace" overflowed by 1.5px. | **Fixed** |
| 6 | Low | Wizard | Step 1, then Continue. | Step 2 starts at the top. | It kept the step-1 scroll, so Venue was hidden. | **Fixed** |
| 7 | Low | Match over | Tap "Back to fixtures". | The tournament's Fixtures tab (or Matches for a quick match). | It always went to /matches. | **Fixed**: the label and destination now depend on the match type. |
| 8 | Low | My Matches | Look at fixture times. | "16:00". | "16:00:00". | **Fixed**: `timeOf` drops the seconds. Test added. |
| 9 | Low | Workspace | Look at the team rows in a group stage. | The same row action on every row. | Rows mixed the ⋯ menu and ✕, depending on whether a move target existed. | **Fixed** |
| 10 | Low | Copy | A 1-over match. | "1 over". | "1 overs" and "Max 1 overs" (toss, bowler sheet, cards). | **Fixed**: shared `plural()` helper. |
| 11 | Low | Wicket sheet | Take a wicket in the first over. | "Over 1 · Ball 3". | "Over 0 · Ball 3". | **Fixed** |
| 14 | Low | Quick Match | Open a new Quick Match. | A neutral hint. | A red error with `role="alert"` before any input. | **Fixed** |
| 12 | Low | Wicket sheet | A Bowled dismissal. | No "Runs Completed". | It offered 1–3 runs; the API ignores runs for every dismissal except a run out. | **Fixed**: the field shows only for Run Out. |
| 13 | Low | Toss / desk | Crests. | Team codes (KNG / QAL). | Initials (KK / QL), while the workspace shows codes. The desk header avatar and the result crest also used the name or 2 letters. | **Fixed**: club sides use their code; Quick Match sides (random codes like `QAFAY66H`) keep initials. Test added. |

## Improvement suggestions

**Wizard and teams**
- The overs and players steppers (1–255) can't be typed into; allow direct input.
- The city list (458 options) needs search.
- The end-date picker allows dates before the start. It's blocked on submit, but the picker should grey those dates out.
- Add Team:
  - carry the searched name into New Team Name;
  - style "No team found" as neutral, not an error;
  - default the city to the tournament's city;
  - give the new-team inputs real labels instead of placeholder-only (a11y).
- Short Name max is 64 while Name max is 60.
- The success screen shows both a toast and a success page. Its step list omits Squads.
- Team rows show "0 icons"; hide it when the count is zero.

**Squads**
- The player search clears after each add, so adding several players means retyping.
- Removing a squad player has no undo.

**Fixtures**
- Edit Fixture can't swap sides (the API supports it).
- The Edit Fixture date button has no accessible name.
- "Add Fixture" from the workspace should open the create form directly.
- Knockout fixtures have no label in the list.
- The generator suggests today as the start date even when today's slots are taken.

**Quick Match**
- Use Saved Team: when the club roster is empty, say so ("QA Lions has no club players — add them below").
- Walk-up requires a phone number, which creates an account. Allow a name-only walk-up.
- The player search sheet closes after each add, and its search field isn't auto-focused.
- The toss copy says "locks this fixture" on a Quick Match.

**Scoring and wording**
- Use "Player of the Match" (ICC wording). "How Was He Out?" is gendered; use "How Out?".
- Use "Batter" rather than "Batsman" ("Add Batsman", "Select Batsman").
- Batter-picker placeholders are truncated at 360px.
- The 4 and 6 pad keys look highlighted while the pad is locked.
- Past-dated fixtures in the feed still read "SCHEDULED".

**Engineering**
- Other `ShouldBroadcastNow` events (LiveHubUpdated, the MatchGraphic* events) have the same unguarded broadcast-failure pattern as bug 1-b.

## Verification

- API: full PHPUnit suite, 1778 tests, all passing. AutoCommentTest is known to be flaky and passed on this run.
- Client:
  - eslint ✅
  - `tsc -b` ✅
  - vitest: all tests ✅ (re-run after the bug 12 and 13 fixes)
  - `npm run build` ✅
- I re-checked every fixed bug in the browser at 360px, except bug 5's button width and the full-group chip. Bug 5 was a 1.5px overflow; both are covered by code review and the server test.
