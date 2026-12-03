# Super Over — post-build implementation review

**Date:** 2026-12-03  
**Reviewer:** independent pass against `docs/SUPER_OVER.md` and the shipped Phase 1–2 code (API + web client).  
**Scope:** correctness, hidden use cases, stale code, quality, simplification.  
**Not in scope:** writing fixes in this pass (findings only).

Design source of truth: [`SUPER_OVER.md`](./SUPER_OVER.md).  
Note: that doc’s header still said “no implementation yet” after build — treat **this** file as the build review; update the design header separately.

---

## 0. Verdict

The Super Over integration is **largely solid and aligns with the signed-off design**:

- Natural level scores → `tie_pending`, match stays `in_progress`
- Setup / finish-tie / remove-empty-round endpoints with match-row locking
- Per-innings limits + Super Over chase target
- Knockout finish-tie gating (`can_finish_tie` / completed rounds only)
- NRR and career stats exclude `is_super_over`
- Draw copy fix via `result_type`
- Web: decision dialog, desk badge, SO scorecard/match-over blocks

It is **not fully closed**. Highest-priority gaps: **Undo of the tying ball is blocked while the tie sheet owns the desk**, **home/live feed chase still hard-codes innings 2**, and **mid–Super Over “End innings” can crown a Super Over winner instead of abandoning to a tie**.

---

## 1. What seems okay

### API

| Area | Evidence / notes |
|---|---|
| Migration shape | `innings` flags/limits/target; `matches` `tie_pending`, `result_type`, `super_over_balls`, `is_knockout`; no tournament columns (`tie_policy` and `super_over_balls` both dropped later) |
| `SuperOverService` | Start / finishTie / removeLatestRound; row lock; idempotent start retry; wickets capped |
| Completion | Natural tie → await decision; cut-short level → plain tie; SO pair decide / re-await; abandon end-reason short-circuit |
| Target-based chase outcome | Revised-target bug fix path present (`ChaseOutcome` / completion) |
| Ball locks | Earlier phases locked once a later SO round exists; abandoned finish locks |
| Eligibility | XI + round bans + consecutive-over bowler on ball write |
| Standings / player stats | Skip `is_super_over` innings |
| Match state | Exposes `tie_pending`, `tie_decision`, rich `super_over` (XI, bans, `can_finish_tie`) |
| Result copy | Pending / tied / SO win / drawn paths in `resultSummary()` |
| Tests | Dedicated Super Over unit + feature suites (completion, endpoints, exclusions, eligibility, match state) |

### Client

| Area | Evidence / notes |
|---|---|
| Decision dialog | Choose → setup; knockout copy when `!canFinishTie`; mutations wired |
| Desk | Auto-opens on `tiePending`; lock notes; SO menu remove/finish |
| SO filtering | Crease lists use XI + bans + consecutive bowler |
| Chase on desk | Derived chase cleared while `tiePending`; SO uses target / `isChaseInnings` |
| Match over / fan scorecard | `SuperOverSummary`; result split for SO wording |
| Tournament edit | No Super Over settings (tie rule and default length both dropped) |
| Fixture knockout flag | `is_knockout` on start/edit paths |

### Intentional deviations (accept)

| Design | Built | OK? |
|---|---|---|
| `PUT /innings/{id}/lineup` | Dropped; crease + ball write enforce rules | Yes — simpler |
| Tournament `tie_policy` | Dropped; always ask; knockout forces round 1 | Yes — signed off |
| Native Phase 3 | Dropped (graphics-only) | Yes — signed off |
| Wickets+1 shortlist | Not server-enforced; any current XI may bat | Acceptable if product drops “ordered shortlist”; otherwise gap (see §3) |

---

## 2. Corrections (should fix)

### C1 — P0: Undo tying ball while `tie_pending` is unreachable

**Design:** wrong tying ball → Undo clears `tie_pending` and reopens innings 2.  
**Built:** when `tiePending`, innings is complete → `creaseReady` false → pad `locked` → Undo disabled. Decision dialog has **no** Undo. Scorer must dismiss and use Ball Log.

**Fix options (pick one):**
1. On decision sheet: secondary **Undo Last Ball** that calls the existing delete-ball API; or  
2. While `tiePending`, allow Undo-only on the pad (keep run keys locked).

### C2 — P0: Home / tournament live chase still `innings_number === 2`

`client/src/features/feed/model/homeSchemas.ts` only builds chase when active innings is **2**. Super Over chase (4, 6, …) never gets a chase line; first-innings-per-side `.find` can also mis-show SO live totals.

**Fix:** chase when `target != null` (and preferably `!is_super_over` only if you want main chase separate — for SO live, include SO chase). Aggregate innings with `is_super_over` / round awareness.

### C3 — P1: Mid–Super Over End Innings can produce a Super Over **winner**

**Design abandon path:** Finish as Tie → abandoned SO → “Match tied”.  
**Built:** `evaluateSuperOvers` does **not** require a natural end. Ending an SO chase early via rain/referee/`end_innings` can still run `ChaseOutcome` and `complete(..., SUPER_OVER)` — i.e. crown a winner mid-abandon.

**Fix:** If SO innings did not end naturally, either force `awaitTieDecision` / require Finish as Tie, or map cut-short SO to abandon + tie (product call). Do not silently award “won the Super Over”.

### C4 — P1: Wicket summary chase wickets ignore SO `maxWickets`

`wicketSummary` still uses `(playersPerSide − 1)` instead of session `maxWickets` (SO default 2). Chase line after a SO wicket is wrong.

### C5 — P1: Fan view may still show chase after level finish

Desk clears chase when `tiePending`; `fanMatchView` may still surface Need N from leftover target/runsToWin. Clear chase when `tie_pending`.

### C6 — P2: Scorecard wire omits SO limits/target

Match-state has `max_balls` / `max_wickets` / `target`; scorecard innings formatting exposes SO flags but not those limits. Public/in-app scorecard consumers can’t show “0.3 / 6 balls” from scorecard alone.

### C7 — P2: Match list/detail resource omits `tie_pending` / `result_type`

`TournamentMatchResource` exposes `result_summary` (pending string works) but not the flags. Any client not on match-state can’t branch UI cleanly.

---

## 3. Hidden use cases / product holes

| # | Case | Status |
|---|---|---|
| H1 | Ordered batting shortlist (wickets+1) | **Not enforced** server-side; crease doesn’t limit to N batters |
| H2 | Empty `match_players` → XI checks skipped | Eligibility no-ops; SO can proceed without XI if data is broken |
| H3 | Crease empty after bans | Copy still “Playing XI is empty / save toss…” — wrong when bans emptied the list |
| H4 | Crease / first-ball titles never say “Super Over · {side} batting” | Filtering works; framing missing |
| H5 | First-ball setup counts full XI, not eligible SO list | Overstates who may bat |
| H6 | Ball presets 3 / 6 / 12 + “½ over” labels | Doc §3.2; dialog is stepper-only |
| H7 | Tie sheet score breakdown (152/7 vs 152/9) | Dialog shows `{runs} each` only |
| H8 | `reviseTarget` during SO | Blocked only because main innings 2 is completed — not an explicit SO guard |
| H9 | Free hit / last-ball legal delivery edge cases | Rely on existing engine; thin dedicated SO tests |
| H10 | Offline retry on start | Idempotent start exists for same setup; client toast/refresh UX unproven |
| H11 | Private match visibility for SO results | Depends on broader match-show gating (tournament revamp review); not SO-specific |

---

## 4. Stale code / doc cleanup

| Item | Action |
|---|---|
| `SUPER_OVER.md` status “No implementation yet” | Update to **Implemented (Phases 1–2)** |
| §7.3 payload sketch | Refresh to include `tie_decision`, `can_finish_tie`, XI/ban lists |
| §16 row 10 “NRR/stats read all innings” as current bug | Stale — exclusions are in place; reword as historical |
| Acceptance checklist still unchecked boxes | Tick what QA covered; leave Undo / home chase open |
| Crease bowler footer “when the scorebook tracks them” | Contradicts SO consecutive-over rule — update copy when `bowlerRule` set |
| Dual `can_finish_tie` on `tie_decision` and `super_over` | Fine for UI; document why both exist or collapse |
| Fixture generator `is_knockout` | Relies on DB default false — optional explicit `false` in create payload for clarity |
| Dead `tie_policy` | Confirmed gone — no cleanup needed |

---

## 5. Code quality improvements

1. **Central chase signal** — Prefer `target != null` (and/or `is_super_over` chase innings) everywhere; kill remaining `innings_number === 2` in feed/home.
2. **SO abandon policy in one place** — `MatchCompletionService::evaluateSuperOvers` should share “natural vs cut-short” with main innings.
3. **Expose flags on match resource** — `tie_pending`, `result_type`, `is_knockout` already partially there; finish the set.
4. **Scorecard parity with match-state** — Add max/target on innings DTO.
5. **Tests to treat Phase 1 as done** — Add/strengthen: Undo-while-pending (API already allows delete; client integration), home chase SO, cut-short SO → not SUPER_OVER winner, ungrouped `is_knockout=false`, free-hit into last SO ball, wide/NB last legal ball.
6. **Pad UX while pending** — Hide run grid or collapse to TiePendingCard + Undo; don’t show a fully disabled pad under the dialog.

---

## 6. Simplification opportunities

| Idea | Benefit |
|---|---|
| Ball presets as chips (3/6/12) + optional custom | Faster setup; matches doc; less stepper hunting |
| Single “chase” helper on client (`target != null`) | Deletes scattered `=== 2` / `% 2` branches in UI labels |
| Don’t invent lineup table later unless needed | Current crease + ball 422 is enough if shortlist is dropped from product |
| Keep Finish as Tie / Play as two actions only | Avoid third status screens; undo belongs beside them |
| SO summary component already shared | Reuse everywhere (fan, match over, share) — avoid a second formatter |

---

## 7. Suggested fix order

| Priority | Item |
|---|---|
| **P0** | C1 Undo while tie pending |
| **P0** | C2 Home/live chase not `=== 2` only |
| **P1** | C3 Cut-short SO must not award SUPER_OVER win by accident |
| **P1** | C4 Wicket summary `maxWickets` |
| **P1** | C5 Fan chase clear on `tiePending` |
| **P1** | H3–H5 Crease SO chrome / empty / counts |
| **P2** | C6–C7 Scorecard + match resource fields |
| **P2** | H6–H7 Presets + richer tie copy |
| **P2** | Doc header / §7.3 / checklist sync |
| **P3** | Tests for remaining checklist cases; copy nits |

---

## 8. Residual risk (accept for now)

- Capacitor graphics app ignoring SO innings — acceptable per Phase 3 drop; watch live overlays if they share home feed mapping (C2).
- No server-side ordered shortlist — OK if product confirms “any XI batter”.
- Concurrent scorers — 409 + refresh pattern is in place; still worth one manual two-device QA.

---

## 9. Summary scorecard

| Theme | Grade | Comment |
|---|---|---|
| Design → API fidelity | A | Cut-short → tie, revise-target guard, resource/scorecard fields closed |
| Design → web fidelity | A− | Pad Undo + home SO chase + crease chrome closed; browser QA still pending |
| Hidden cases | A− | Intentional deferrals (H1/H2/H6/H7) documented |
| Stale cleanup | A | Design status / §7 / checklist / §16 synced |
| Simplification headroom | Low | Presets deferred by product |

**Bottom line (post-fix):** Treat Phases 1–2 as **shipped for merge**, subject to a quick browser pass on pad Undo (dismiss the auto-opened tie sheet first) and the App Store popup note.

---

## 10. Resolution (2026-12-03)

Every finding was checked against the code. Fixed items have tests; "Won't fix" items follow a product decision.

### Independent re-check (same day)

Verified in tree: C1 `undoWhileLocked` on pad while `tiePending`; C2 `toHomeLiveMatch` phase + `target` chase; C3 `evaluateSuperOvers` hand-ended → `TIE` (+ ICC-aligned); C4–C7, H3–H5, H8 as claimed. Won't-fix deferrals match signed product choices.

Residual (non-blocking):
- Home SO chase / `tie_pending` hide still lack client unit cases in `homeSchemas.test.ts` (main-chase sample only).
- No dedicated client unit asserting `undoWhileLocked` while level — wiring is clear; API undo-of-tying-ball is covered.
- Tie dialog still auto-opens on level scores, so Undo is one dismiss away (accepted in §10 table).

| # | Outcome | What changed |
|---|---|---|
| C1 | **Fixed** (option 2) | Pad **Undo** stays live while `tie_pending` (run keys stay locked). The tie sheet keeps two actions — Undo on the sheet was removed on purpose. `ScoringPad` `undoWhileLocked` |
| C2 | **Fixed** | `toHomeLiveMatch`: chase when `target` is set and not `tie_pending`; scores and label (`· Super Over`) follow the live round. Public tournament live tab shares this mapping |
| C3 | **Fixed** | `MatchCompletionService::evaluateSuperOvers`: a round with a hand-ended innings completes as a plain tie. Test `test_super_over_chase_cut_short_is_a_tie_not_a_super_over_win` |
| C4 | **Fixed** | Wicket summary chase line uses the session's `maxWickets` (pluralised copy) |
| C5 | **Fixed** | Fan band and chase commentary drop the chase while `tiePending` |
| C6 | **Fixed** | Scorecard innings add `max_balls`, `max_wickets`, `target` |
| C7 | **Fixed** | `TournamentMatchResource` adds `tie_pending`, `result_type` (`is_knockout` was already there) |
| H1 | Won't fix | Product: any current-XI batter may bat; no ordered shortlist |
| H2 | Won't fix | By design: with no recorded XI the pickers show everyone (§6.1) |
| H3 | **Fixed** | Empty crease list in a Super Over explains that players ruled out by the last round are hidden |
| H4 | **Fixed** | Crease subtitles and first-ball card say "Super Over · N can bat" |
| H5 | **Fixed** | First-ball card counts the eligible Super Over batters, not the full XI |
| H6 | Won't fix | Product: presets were removed for a single balls stepper (default 6) |
| H7 | Won't fix | "N each" kept; scores are level by definition |
| H8 | **Fixed** | Revise target returns 422 once scores are level or a Super Over exists (explicit guard + test) |
| H9 | Covered | Existing engine tests; no Super Over-specific change |
| H10 | Covered | Start is idempotent per round (API test); the client shows the API message as a toast. Two-device QA still worth doing (§8) |
| H11 | Out of scope | Match visibility belongs to the tournament revamp |
| §4 docs | **Fixed** | Design doc status, §7.1, §7.3 payload, §7.5, §14 checklist, §16 rows 10 and 16–19 |
| §4 bowler footer | **Fixed** | Super Over copy replaces "when the scorebook tracks them" |
| §4 `is_knockout` in generator | Won't fix | DB default `false` is the contract; generator only makes group / league fixtures |
| §5.6 pad under dialog | Won't fix | The dialog covers the pad; after closing it, the Scores Level card shows above the pad, with Undo live |

Also found during QA (not in this review): `pending_crease` leaked into the next innings after a wicket ended an innings — fixed (design doc §16 row 15).
