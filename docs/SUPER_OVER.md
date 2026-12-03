# Super Over — product & technical design

**Status:** **Phases 1–2 built** (API + web). Design signed off (§12); pre-build code review (§16). Post-build review: [`SUPER_OVER_IMPLEMENTATION_REVIEW.md`](./SUPER_OVER_IMPLEMENTATION_REVIEW.md).  
**Date:** 2026-12-03  
**Scope:** Tournament fixtures and Quick Matches that share the Tapeya scoring core (`matches` / `innings` / `balls`).  
**Out of scope for v1:** DRS, fielding restrictions, boundary count-back, graphics theme packs beyond a SUPER OVER badge.

---

## 0. One-line product

When the two main innings finish **level**, the match does **not** auto-complete as a tie. The scorer chooses **Play Super Over** or **Finish as Tie**. A Super Over is two short extra innings (custom ball count), scored with the normal pad. The final line reads like ICC: **“Match tied (Karachi won the Super Over)”**.

---

## 1. Problem today

| Fact | Implication |
|---|---|
| `MatchCompletionService` completes the match when innings 1 & 2 finish with equal runs and `winning_team_id = null` | Scorer never gets a choice; tie is immediate |
| `TournamentMatch::resultSummary()` returns `"Tie"` whenever completed + no winner | Declared **Draw** also shows as **“Tie”** (bug) |
| Exactly two innings created at toss; limits = match overs × 6 and `players_per_side − 1` | No per-innings ball/wicket/target columns |
| Many code paths treat **innings 2 = chase** | Super Over innings 3+ would break target/UI unless generalized |
| Native app reads `innings[0]` / `innings[1]` only | Must not crash; Super Over UI can wait |
| NRR / career stats loop all innings | Super Over runs would pollute tables unless excluded |
| Man of the Match requires `status = completed` | Must **not** complete while a Super Over decision is pending |

---

## 2. Goals & non-goals

### Goals
1. Give scorers a clear path from **scores level** → Super Over or Tie.
2. Reuse the existing ball-by-ball engine (no parallel scorer).
3. Keep NRR and career stats honest (ICC-style: Super Over out of those aggregates).
4. Support Quick Match (incl. small sides) and knockouts.
5. Stay safe for the shipped Capacitor app (graphics only; no native Super Over work planned, §11).

### Non-goals (v1)
- Automatic boundary count-back.
- Modeling Powerplay / fielding circles in the Super Over.
- Forcing the native app to score Super Overs in v1.

---

## 3. Scorer UX (happy path)

### 3.1 Tie moment (not “match completed” yet)

When innings 2 ends **naturally** and totals are equal:

> **Scores Level — 152 each**  
> Lahore 152/7 (20) · Karachi 152/9 (20)  
>
> **[Play Super Over]** (primary)  
> **[Finish as Tie]**

| State | Value |
|---|---|
| `status` | stays `in_progress` (`MatchStatusEnum` has no `live` value) |
| `tie_pending` | `true` |
| `winning_team_id` | still null |
| Public copy | `resultSummary` returns “Scores level — Super Over pending” while `tie_pending` (not “Match tied” yet) |

Leaving the desk and returning must reopen this sheet. The sheet stays to two choices; a wrong tying ball is fixed with the pad's normal **Undo**, which clears `tie_pending` if innings 2 is no longer complete/level.

### 3.2 Setup (one sheet)

1. **Balls** — default **6**; presets **3** / **6** / **12**; custom **1–12** (see §12). Labels: “1 over”, “½ over (3 balls)”, “2 overs”.
2. **Wickets** — default **2** (3 batters). Cap at `players_per_side − 1`. For 2-a-side Quick Match → **1** wicket. Advanced: editable 1…cap.
3. **Who bats first** — default **side that batted second in the match** (ICC); scorer can flip.
4. **Confirm** → creates the next Super Over **pair** of innings and clears `tie_pending`.

Balls pre-fill with 6, or the last round's length in round 2+. There is no tournament setting (§5.3).

### 3.3 Players (reuse “Set the first ball”)

Per Super Over innings, before the pad unlocks:

| Side | Picks |
|---|---|
| Batting | Up to **wickets + 1** batters from the **current playing XI** (after any substitutions: a replaced player is out, the substitute is in), ordered. First two open; rest enter on dismissals. Next-batter sheet is limited to this list. |
| Fielding | **One bowler** from the current playing XI. Super Overs longer than 6 balls get an over change, and **the previous over's bowler can't bowl the next one**. Today nothing enforces that, on the client or the server, so the Super Over adds it on both: the picker hides that bowler, and the API returns 422. No per-bowler cap beyond that: the client's `floor(overs / 5)` rule must not use the match overs during a Super Over. |

Sheet chrome: **“Super Over · Lahore batting”** (reuse `CreaseSetupSheet` with filtered lists).

### 3.4 Scoring

- Same pad: runs, extras, wickets, free hit, Undo.
- **SO innings A** ends on balls used or wickets down.
- **SO innings B** chases **stored target = SO A runs + 1** (same idea as a normal chase). Ends on target / balls / wickets.
- Wides and no-balls: re-bowled + penalty, as today. `max_balls` counts **legal** balls, the same as `legal_balls` today.
- **No free hit carries over** from innings 2 into the Super Over, or from one Super Over innings into the next. A free hit only follows a no-ball within the same innings.

Desk chrome: **SUPER OVER** badge; over/ball limit from `max_balls`; chase line from stored `target`.

### 3.5 After Super Over

| Outcome | Result |
|---|---|
| One side ahead | Match **completes**; `result_type = super_over`; winner set; copy **“Match tied (X won the Super Over)”**; then MOTM |
| Level again | `tie_pending` again; sheet **“Super Over tied — 11 each”** → **Play Another** or **Finish as Tie** |
| Abandon mid-SO | Match menu **End Super Over → Finish as Tie**; open SO innings marked abandoned; copy **“Match tied”**; SO still visible on scorecard |

Rounds are unlimited (ICC since 2020); practice is scorer judgment.

---

## 4. Cricket rules (simplified ICC)

| Rule | Product |
|---|---|
| Team batting second in the match bats first in SO | Default; editable |
| 6 balls, 2 wickets | Defaults; balls custom |
| Players from playing XI only | Enforced |
| Batter out in SO can’t bat next SO round | Enforced round 2+ |
| Bowler who bowled a SO round can’t bowl next round | Enforced round 2+ |
| SO runs out of NRR / career | Enforced |
| Boundary count-back | **Not** offered — repeat Super Overs |
| Free hit after a Super Over no-ball | Applies within that Super Over innings only |
| Concussion / other substitutes | Eligible if they are in the current playing XI |

---

## 5. When the choice appears

### 5.1 Qualifying end
Super Over option only if innings 2 ended **naturally** (all out, overs/balls done, or scores level on the last ball) **and** the scores are level **against the target**.

- **Level** means the chasing side's runs equal **target − 1**. Without a revised target, that's the same as equal totals. With a revised target (DLS / reduced overs set before or during innings 2), level means scoring par = revised target − 1, and that tie **does** go to a Super Over (ICC).
- **Bug found during review:** `MatchCompletionService` ends the chase at `runs >= chaseTarget` (the revised target is respected). But it then picks the winner by comparing **raw totals** with innings 1, so a successful revised-target chase is recorded as a loss, and a par score isn't a tie. Phase 1 must decide win, loss and tie against the target, with a regression test.

**Not** offered when:

- Result declared (award / draw)
- The match was **ended early** by rain, referee or out-of-time (innings 2 closed by `endMatch` / declare, not by balls, wickets or target)
- Match already cancelled / no-result
- The match is already **completed** (Finish as Tie). A finished tie is final: no Super Over can be added later.

### 5.2 Quick Match
Same as every match: the scorer chooses (§5.3).

### 5.3 No tournament settings

**No tie rule.** Every level result asks the scorer: the tie sheet offers Play Super Over and Finish as Tie. (An earlier draft had a per-tournament rule — ask / always / never — which was dropped to keep one flow.)

The tournament sets nothing for Super Overs: the length (default 6 balls) and wickets are picked in the tie sheet when the tie comes. (An earlier build had a tournament **Super Over Length**; it was dropped too.)

**Knockout fixtures:** there is **no stage field today**. The client's "Knockout" match type just means `group_index = null`, so in an ungrouped (league) tournament every fixture would look like a knockout. Phase 1 adds an explicit **`matches.is_knockout`**:
- Start a Match sends it ("Knockout" chip).
- The fixture generator sets false (it only makes group / league fixtures).
- Edit Fixture can toggle it until the toss.

Knockout fixtures must play round 1: the sheet is Play-only. Round 2+ may still offer Finish as Tie as last resort (organizer then uses Declare Result) — see §12 Q4.

---

## 6. Data model (proposal)

Reuse `innings` + scoring engine. Do **not** invent a second scorer.

### 6.1 `innings` (new columns)

| Column | Type | Notes |
|---|---|---|
| `is_super_over` | bool, default false | Exclusion key for NRR/stats/native hide |
| `super_over_round` | tinyint null | 1, 2, 3… |
| `max_balls` | smallint null | null → match overs × 6 |
| `max_wickets` | tinyint null | null → pps − 1 |
| `target` | smallint null | SO chase innings: SO1 runs + 1; else null and compute as today |

- SO innings numbers: **3–4** (round 1), **5–6** (round 2), … Unique `(match_id, innings_number)` unchanged.
- New `InningsEndReasonEnum` value **`super_over_abandoned`** for open Super Over innings closed by Finish as Tie.
- Lineups: **no lineup table** (decided at build). The rules are checked from the balls themselves on every Super Over delivery (`SuperOverEligibility`): current XI, round-2 bans (dismissed batters, previous bowlers), and no consecutive overs. The client filters its pickers with the same lists from match state. Nothing can drift from what actually happened.

### 6.2 `matches` (new columns)

| Column | Type | Notes |
|---|---|---|
| `tie_pending` | bool, default false | Tie / SO-tied decision sheet |
| `result_type` | enum: `normal`, `tie`, `super_over`, `no_result`, `declared`, `draw` | Stops guessing “completed + no winner = Tie”; fixes Draw label |
| `super_over_balls` | smallint null | Last setup; pre-fills next round |
| `is_knockout` | bool, default false | Explicit stage flag (see §5.3); drives the forced Super Over |

Existing fields stay: `winning_team_id`, win-by runs/wickets, declare_* columns.

### 6.3 `tournaments`

No new columns: the tie rule and the default length were both dropped (§5.3).

---

## 7. Backend behaviour

### 7.1 Completion (`MatchCompletionService`)

1. **Per-innings limits** via one helper: `max_balls ?? overs×6`, `max_wickets ?? pps−1` (replace inline copies).
2. **Main innings level against the target (natural end; see §5.1):**
   - → `tie_pending = true`, status stays live (the scorer decides)
3. **Super Over pair finished:**
   - unequal → complete, winner = higher SO total, `result_type = super_over`
   - equal → `tie_pending = true` again
   - either innings of the round ended by hand (rain, referee, out of time, captain) → complete as a plain **tie**, never a Super Over win (same rule as a cut-short main innings)
4. **Undo / edit locks:**
   - Undo tying ball while `tie_pending` → clear flag, reopen innings 2
   - **Lock rule (single definition):** main innings 1–2 balls are locked from the moment a Super Over round is **created** (setup confirmed). Writes return 409 "Remove the Super Over first". `DELETE /matches/{id}/super-over`, allowed only while that round has zero balls, unlocks them again.
   - SO balls undo normally; undoing a deciding SO ball can reopen the match (clear winner / MOTM)

### 7.2 Endpoints (operator-only; broadcast `MatchStateUpdated`)

| Method | Path | Body / notes |
|---|---|---|
| `POST` | `/matches/{id}/super-over` | `{ balls, wickets?, batting_first_team_id }` — only if `tie_pending`; creates next round pair |
| `POST` | `/matches/{id}/finish-tie` | Completes as `result_type = tie`; mid-SO marks open SO innings abandoned |
| `DELETE` | `/matches/{id}/super-over` | Drops latest SO round **only if that round has zero balls** (undo setup) |

### 7.3 Match state

Match-state payload (as built):

- `tie_pending`
- `tie_decision` (while `tie_pending`): `{ next_round, can_finish_tie, default_balls, default_wickets, max_wickets, default_batting_first_team_id }` — drives the tie sheet
- `super_over` (while a round is played): `{ round, can_finish_tie, balls, wickets, batting_first_team_id, batting_xi_ids, bowling_xi_ids, banned_batter_ids, banned_bowler_ids }` — drives the crease pickers and the action menu's **End Super Over**. `can_finish_tie` sits on both because each object is read alone by a different screen.
- active innings: `is_super_over`, `super_over_round`, `max_balls`, `max_wickets`, `target`

Also exposed: scorecard innings carry `is_super_over`, `super_over_round`, `max_balls`, `max_wickets`, `target`; the match resource carries `is_knockout`, `tie_pending`, `result_type`; the live feed carries `tie_pending` and per-innings Super Over flags.

**Target rule:** stored `innings.target` wins; else today’s “second main innings” chase. Kill hard-coded `innings_number === 2` as the only chase signal.

### 7.4 Result copy (`resultSummary`)

| `result_type` | Copy |
|---|---|
| normal | “X won by N runs/wickets” (unchanged) |
| tie | **“Match tied”** (was bare “Tie”) |
| super_over | **“Match tied (X won the Super Over)”** |
| draw | **“Match drawn”** (bugfix vs today’s “Tie”) |
| no_result / cancelled | unchanged |

### 7.5 Exclusions & standings

| Consumer | Rule |
|---|---|
| NRR / standings runs & overs | `is_super_over = false` only |
| Points | Super Over winner = **full win points (2)**, loser 0; unresolved tie = 1 each. Optional footnote “won via Super Over” |
| Career / match player aggregates | Exclude SO balls from batting & bowling career; show SO lines on **this match scorecard** only |
| Win probability | Main innings only (or skip SO matches) |
| Live feed / graphics | SUPER OVER badge + SO target; never treat innings 3 as a fresh first innings |
| Revise target / DLS | Main innings 2 only; refused (422) once scores are level or a Super Over exists |

---

## 8. Web client

| Surface | Work |
|---|---|
| Tie sheet | New desk sheet on `tie_pending` |
| Setup sheet | Balls / wickets / batting first |
| Lineup | Reuse crease setup, filtered |
| Desk | Badge, limits, chase from `target` |
| Match over | Show main innings + Super Over block(s); new result string; stop “first innings per side only” |
| Scorecard | Super Over section/tab per round |
| Tournament Edit | No Super Over settings |
| Chase assumptions | Fix ~10 files that use `innings ≥ 2` / `=== 2` — chase = `target != null` |

---

## 9. Native app (`app/`)

| Topic | Approach |
|---|---|
| Display | Main two innings still work; hide `is_super_over` innings if native ever shows live scores (not planned, §11) |
| Result string | Comes from API — shows Super Over wording for free |
| Scoring SO | If unsupported: block pad while `tie_pending` or SO active → **“Continue on web”** |
| Risk | Live views that assume only two innings — API flag + hide is the mitigation |

---

## 10. Use cases (checklist)

### Happy paths
1. Tie → Finish as Tie → “Match tied”; 1 point each; MOTM.
2. Tie → 6-ball SO → chase side wins → “Match tied (X won the Super Over)”; winner 2 pts; NRR ignores SO.
3. Chase ends early on target.
4. SO1 all out cheaply; chase target = that total + 1.
5. Custom **3** balls: no over-change prompt.
6. Custom **12** balls: over change at 6; no consecutive overs same bowler.
7. SO ties → round 2 with dismiss/bowl bans.
8. SO ties → Finish as Tie; SO innings remain on scorecard.

### Small sides / Quick Match
9. 2-a-side: 1 wicket, 2 batters.
10. Fewer XI than needed batters: pick all available; wickets follow.
11. Quick Match: the scorer chooses, like any league fixture.

### Corrections
12. Undo tying ball from Tie sheet → reopen innings 2; clear `tie_pending`.
13. Setup by mistake, no balls → DELETE super-over → Tie sheet.
14. Edit/delete main-innings ball after SO started → **409**.
15. Undo deciding SO ball → match reopens; clear winner/MOTM.
16. Edit SO ball that flips winner → result recalculates; MOTM kept (scorer can change).

### Interruptions
17. Leave app on Tie sheet → sheet returns; public “decision pending”.
18. Abandon mid-SO → Finish as Tie; SO marked Abandoned.
19. Rain / referee ends level → **no** SO prompt; declare / DLS flows.
20. Declared Draw → **“Match drawn”** (not “Tie”).

### Tournament
21. ~~Policy never~~ — dropped with the tie rule (§5.3).
22. ~~Policy always~~ — dropped with the tie rule (§5.3).
23. Knockout → force SO round 1; if eventually Finish as Tie → workspace “Declare a winner”.
24. Standings mix of SO wins + plain ties → points + NRR covered by tests.
25. Can’t remove fixture/team after SO (same as any played match).

### Viewers & media
26. Fan/live/overlay: badge + target; no “first innings” mislabel on SO.
27. Feed / share / push use new result string.
28. Native during SO: no crash; scoring → web if unsupported.

### Concurrency & auth
29. Two scorers: both see `tie_pending`; second `POST super-over` → 409; client refreshes.
30. Non-operator → 403 on SO endpoints.
31. Broadcast failure on setup: write still succeeds (existing pattern).

### Extra cases to cover in tests
32. Free hit carrying into last ball of SO.
33. Wide/no-ball as the “last” legal ball when max_balls counts legal deliveries (match current legal-ball rules).
34. Striker/non-striker swap mid-SO after odd runs.
35. Substitution during the match: the Super Over picker uses the **current** XI (substitute in, replaced player out).
36. Finish as Tie completes the match: no Super Over endpoint accepts it afterwards (409). MOTM can't exist while `tie_pending`, because MOTM requires `completed`.
37. Generator / standings after SO win in group stage.
38. Private tournament: SO result only visible to viewers who can see the match.
39. Revised-target chase ends exactly on par (target − 1) → Tie sheet, Super Over allowed. A revised-target chase that reaches the target is a win, not a loss (bug fix, §5.1).
40. Offline / flaky network on Confirm setup: `POST super-over` is idempotent per round. A retry after success returns the existing round (200), not a second pair.
41. 12-ball Super Over: the same bowler can't bowl both overs; the picker hides them and the API returns 422.
42. A no-ball on the last ball of innings 2 that levels the scores: no free hit carries into the Super Over.
43. Ungrouped league tournament: a tie asks the scorer, not the knockout rule (`is_knockout` is false).

---

## 11. Phasing

### Phase 1 — API
Migrations (`innings`, `matches` incl. `is_knockout`); limits helper; target-based win/tie decision (bug fix); `tie_pending` completion; endpoints; consecutive-bowler rule for Super Overs; match-state; result_type + Draw fix; NRR/stats exclusions.  
**Done when:** PHPUnit covers cases 1–25, 29–31 and 35–43, including the revised-target bug fix.

### Phase 2 — Web client
Tie + setup + lineup; desk badge/limits; match-over + scorecard SO; tournament settings; purge `innings === 2` chase assumptions.  
**Done when:** QA at 360px through round-2 SO and Finish as Tie.

### Phase 3 — Native (not planned)
Dropped: the legacy `app/` is only used for graphics, so no Super Over scoring or display work is planned there. §9 stays as a note on what it would need if that changes.

---

## 12. Decisions (final)

Signed off 2026-12-03.

| # | Question | Decision | Why |
|---|---|---|---|
| 1 | Super Over winner points | **Full win (2)** | ICC / league practice; table stays simple |
| 2 | Custom balls range | **1–12** | Covers ½–2 overs; unbounded invites typos (60-ball “SO”) |
| 3 | Career stats | **Exclude SO from career**; show on match scorecard | Matches ICC NRR/stats spirit; scorecard still tells the story |
| 4 | Knockout “Finish as Tie” | **Allow from round 2+ only** as last resort; round 1 forced SO. Organizer then Declare Result | Avoids infinite forced rounds when ground/time is gone |
| 5 | Native | **“Continue on web” is OK for v1** | Unblocks web scorers; Phase 3 later dropped (§11) |

---

## 13. Risks & mitigation

| Risk | Mitigation |
|---|---|
| ~10 web files + API services assume innings 2 = chase | Centralize on stored/computed `target`; audit list in Phase 2 |
| Native only shows two innings | `is_super_over` + hide; web CTA while pending |
| SO leaks into NRR/career | Hard exclude on `is_super_over` + tests |
| Editing main innings after SO invalidates tie-break | Lock main balls once SO started |
| Two scorers race on setup | 409 + refresh |
| Draw still labeled Tie | `result_type` + resultSummary fix in Phase 1 |
| Revised-target results decided on raw totals (existing bug) | Decide against the target in Phase 1; regression test |
| "Knockout" inferred from `group_index = null` | Explicit `is_knockout` column |

---

## 14. Acceptance criteria (product)

Ticked items are covered by API/client tests and, where noted, manual QA at 360px (matches 38–41).

- [x] Level scores after natural innings-2 end → Tie sheet, match **not** completed. *(tests + QA)*
- [x] Finish as Tie → “Match tied”, points 1–1, MOTM. *(tests + QA)*
- [x] Play Super Over with any length 1–12 balls (stepper, default 6); lineup; pad; chase target. *(tests + QA)*
- [x] SO win → “Match tied (X won the Super Over)”; winner 2 pts; NRR unchanged by SO runs. *(tests + QA)*
- [x] SO tie → another round or Finish as Tie. *(tests + QA)*
- [x] Declared Draw → “Match drawn”. *(tests)*
- [x] ~~Native does not crash; scoring SO can defer to web.~~ Native dropped (§11).
- [x] Main-innings ball edit blocked once a SO round is created; removing an empty round unlocks it. *(tests + QA)*
- [x] Revised-target chase: reaching the target wins, and par is a tie that offers a Super Over. *(tests)*
- [x] Super Over over change: the previous over's bowler can't bowl the next one. *(tests)*
- [x] Wrong tying ball → pad **Undo** (live while scores are level) reopens the chase. *(API test + client wiring; not re-checked in the browser)*
- [x] A Super Over round cut short by hand → plain tie, never a Super Over win. *(tests)*

---

## 15. Doc history

- 2026-12-03 — Initial design (proposal). No code.
- Same day — Expanded use cases, clarifications on completion vs `tie_pending`, proposed answers to open questions, extra edge cases 32–40.
- Same day — End-to-end review against the code (§16); decisions finalised; corrections applied; cases 41–43 added.
- Same day — Built (Phases 1–2). Undo Last Ball dropped from the tie sheet; Phase 3 native dropped (graphics-only app); §16 rows 14–15 found in QA.
- Same day — Tournament tie rule (ask / always / never) removed: every tie asks the scorer; knockouts still must play round 1. Column `tournaments.tie_policy` dropped.
- Same day — Independent post-build review → `SUPER_OVER_IMPLEMENTATION_REVIEW.md`; findings resolved (resolution table + §16 rows 16–19).
- Next day — Tournament **Super Over Length** removed (column `tournaments.super_over_balls` dropped). The scorer picks the length in the tie sheet; it defaults to 6, or the last round's length.

## 16. Review against the code (2026-12-03)

Each claim was checked in the code; the fixes are already applied in the sections above.

| # | Doc said | Code says | Fix |
|---|---|---|---|
| 1 | Status stays "live" | `MatchStatusEnum` is scheduled / toss_done / in_progress / completed / cancelled | `in_progress` (§3.1) |
| 2 | Extra overs use "today's no-consecutive-overs rule" | No such rule exists, on the client or the server (the bowler sheet only says limits apply "when the scorebook tracks them") | Super Over adds it on both sides (§3.3, case 41) |
| 3 | Knockout = "stage / knockout" | No stage column; "Knockout" = `group_index` null, which is ambiguous in ungrouped tournaments | New `matches.is_knockout` (§5.3, §6.2, case 43) |
| 4 | Revised target ending the match → no Super Over | Valid DLS par ties should go to a Super Over. Also, `MatchCompletionService` picks the winner from raw totals and ignores the revised target (bug) | Target-based decision (§5.1, §7.1, case 39) |
| 5 | Case 39: `players_per_side = 1` | All create/update requests enforce `min:2` | Case replaced |
| 6 | Case 35: is the XI frozen? | The XI can change via `MatchSubstituteController` (replaced player, substitute) | Picker uses the current XI (§3.3) |
| 7 | Main innings lock "with balls (or SO created)" | Ambiguous | One rule: lock on round creation; an empty round can be removed (§7.1) |
| 8 | Abandoned SO innings | `InningsEndReasonEnum` has no fitting value | New `super_over_abandoned` (§6.1) |
| 9 | Toss correction could swap innings teams after a SO | Toss correction is only allowed while the match has no balls | No change needed |
| 10 | MOTM / completion, NRR, stats, native, chase assumptions | At design time: MOTM needs `completed`; NRR/`PlayerStatsService` read all innings; native `innings[0]`/`[1]`; ~10 web files treat innings ≥ 2 as chase | Covered in §7.5, §8, §9. **Post-build:** NRR/stats exclusions are in place, and the home / live feed chase now keys off `target` and the live round (review C2 fixed) |
| 11 | Lineup table + `PUT /innings/{id}/lineup` | Picks already flow through the crease endpoint; bans can be derived from balls | Dropped at build: rules enforced on `POST …/balls` for Super Over innings (422), lists exposed in match state (§6.1) |
| 12 | Penalty runs credited across innings | `crossInningsPenaltyRuns` summed every innings, so main-innings penalties would reach a Super Over total | Scoped to the same phase (main, or one Super Over round) |
| 13 | Main-ball lock | — | Also covers earlier Super Over rounds once a later one exists, and every innings after Finish as Tie mid-Super Over |
| 14 | Finish as Tie after "round 1 played" | `finishTie` counted a round as played once it existed, so a knockout fixture could stop halfway through round 1 | `TieRules::roundsPlayed()` counts only fully completed rounds; match state exposes `super_over.can_finish_tie`, which greys out **End Super Over** |
| 15 | Crease picks between innings | `pending_crease` survived an innings that ended on a wicket (e.g. a Super Over's first-ball wicket left the not-out opener pending for the chase) | Cleared when a ball or **End Innings** completes the innings |
| 16 | Pad Undo while scores are level | The innings counts as complete, so the whole pad (Undo too) locked; the tie sheet has no Undo by choice | Pad Undo stays live while `tie_pending`; the run keys stay locked |
| 17 | Super Over round cut short | `evaluateSuperOvers` ignored how the round ended, so rain / referee mid-chase crowned a Super Over winner | A hand-ended round completes as a tie (§7.1) |
| 18 | Home / live feed during a Super Over | Chase only when innings 2; side scores from the first innings found | Chase keys off `target` (off while `tie_pending`); scores and label follow the live round |
| 19 | Chase copy after a tie / in a Super Over | Fan view kept "Need 1 from 0" at a level finish; wicket summary used players − 1 instead of the round's wicket cap | Both fixed |
