# Fan Awards review

Review of the uncommitted Fan Awards work on `develop` (HEAD `5199d43c`). Code was read against `docs/FAN_AWARDS_DESIGN.md` and `docs/FAN_AWARDS_IMPLEMENTATION_PLAN.md`. Where they disagree, this note says which one matches the running app.

This is a review only. No code was changed.

> **Status, 2026-12-22.** The text below describes the code as first reviewed.
> Fixed since: F1–F9, F12, F14, F15, F16, F18, F22, F23. Wrong: F13 (Laravel's `env()` turns `false` into a real boolean). No action needed: F20, F21, F24.
> Still open: F10, F11, F19. F17 needs a browser check.
> F16: `api.tapeya.com` is not proxied by Cloudflare, so the API already sees each visitor's own IP. Only the per-IP vote cap changed (60 to 600 a minute).

---

## 1. Summary

**Not ready to release.**

The vote write path is in good shape: one vote per user and per device per category is enforced by unique indexes, a lost race becomes a 409, and the public document hides `vote_count`, `rank` and `is_winner` until results are visible. The blockers are around that core:

- Broadcast Operator accounts can call the award admin API, including live tallies, even though the backoffice UI hides Fan Awards from them.
- A missing `AWARDS_DEVICE_SALT` in production is not checked when voting opens. The first fan vote then fails with a 500.
- `AWARDS_VOTE_PLATFORMS` can enable web voting in production. `X-Platform` is a client header.
- If `GET /awards/{slug}/me` fails, the category page still renders and simply hides the Vote button.

Also unfinished for a real audience: ceremony copy says winners are out at announce, the public cache can stay stale for 30 seconds after a reorder, a push that was skipped because voting opened early is never sent later, and `@capacitor/device` is listed in `package.json` but is not installed in this workspace, so client typecheck and several award tests cannot run.

| Severity | Count |
|---|---|
| Critical | 1 |
| High | 3 |
| Medium | 14 |
| Low | 6 |
| **Total** | **24** |

Sound, in one line each:

- Public result hiding, ceremony reveal gating, and the public Reverb payload (winners only after that category is revealed).
- Vote uniqueness, device hashing, opt-out rejection, foreign nominee rejection, and self-vote allowed.
- Status machine locks, announce freeze, no un-announce, curated-only publish-to-announce.
- Sponsor URLs limited to http(s); rich text rendered as plain text.
- Admin foreign category/sponsor ids rejected on duplicate.
- Client skips unknown section types; unknown statuses get no pill; unknown decision modes get no vote controls.
- Fan media upload cannot target award types. Admin award uploads use the default image rule, max 5 MB.
- Reduced motion is covered by the global `prefers-reduced-motion` rule in `client/src/index.css`.
- Vote double-tap is guarded in `useAwardVote`; the unique index is the server backstop.
- Announce and reveal ask for confirmation in the backoffice. Delete of a show, category or sponsor does too.

---

## 2. How it works

Staff create a draft in the backoffice (`backoffice/src/app/pages/fan-awards/`), optionally by duplicating a past show (`AwardShowDuplicator`). They add categories, Tapeya-user nominees, sponsors, cover and stage art (`MediaRegistry` types `award-show`, `award-category`, `award-sponsor`), then publish.

Opening voting (`AwardShowStateMachine::toVotingOpen`) requires at least one `fan_vote` category with two active nominees, snapshots each nominee’s name and avatar, and sets `voting_opens_at` if it was empty. Fans load the hub and show document (`AwardController`, `AwardShowPresenter`, `AwardCache`, 30 s). Per-viewer state is a separate `GET /awards/{slug}/me`. A vote (`AwardVoteService`) requires an active user, a native `X-Platform`, and `X-Device-Id`. The device id is stored only as `hash_hmac('sha256', 'award:'.$deviceId, salt)`.

Voting is open only while status is `voting_open` and now is in `[voting_opens_at, voting_closes_at)`. The close bound is exclusive (`gte`). `awards:close-expired` flips expired shows to `voting_closed` every minute. Ops then confirm winners on the Results tab and announce. Tallies freeze onto nominee rows. If ceremony is off, winners are public immediately and everyone gets a results push, unless the template is off. If ceremony is on, the public document keeps each category hidden until ops clicks Reveal next (`AwardCategoryRevealed` on `awards.show.{id}`). Archive reveals anything the ceremony skipped. The client lives in `client/src/features/awards/`.

---

## 3. Findings

| ID | Severity | Area | Title | Status |
|---|---|---|---|---|
| F1 | Critical | Authorization | Broadcast Operators can read live tallies and run award admin APIs | Confirmed |
| F2 | High | Voting integrity | Missing production device salt is only caught on the first vote | Confirmed |
| F3 | High | Voting integrity | `AWARDS_VOTE_PLATFORMS` can turn on web voting in production | Confirmed |
| F4 | High | Client | A failed `/me` request hides voting and shows no error | Confirmed |
| F5 | Medium | Cache | Reorder writes skip model events, so fans can see the old order for 30 s | Confirmed |
| F6 | Medium | Client | Ballot follows the cached `voting_open` flag, not the local clock | Confirmed |
| F7 | Medium | Ceremony | Hub and timeline treat announce as “winners revealed” during a ceremony | Confirmed |
| F8 | Medium | Notifications | Opening voting before `voting_opens_at` skips the push, and nothing sends it later | Confirmed |
| F9 | Medium | Notifications | Push listener catches dispatch errors, so the queue job succeeds and does not retry | Confirmed |
| F10 | Medium | Ceremony | Archiving a ceremony show reveals leftover categories without a broadcast | Confirmed |
| F11 | Medium | Lifecycle | Voting dates stay editable after voting opens, including moving close into the past | Confirmed |
| F12 | Medium | Voting integrity | Vote window is checked on the show loaded at the start of the request | Confirmed |
| F13 | Medium | Voting integrity | `AWARDS_ALLOW_TEST_ACCOUNTS=false` is treated as true outside production | Confirmed |
| F14 | Medium | Backoffice | New category art and sponsor logos are attached by guessing the new id | Confirmed |
| F15 | Medium | Backoffice | Overview edits are discarded when leaving the tab | Confirmed |
| F16 | Medium | Voting integrity | Vote throttle allows 60 votes per minute per IP | Needs checking |
| F17 | Medium | Backoffice | Shared detail-page scroll change affects tournament, campaign, live stream and player stats | Needs checking |
| F18 | Medium | Data | Duplicate succeeds even when a media copy fails | Confirmed |
| F19 | Medium | Privacy | An opted-out nominee disappears, so a recorded vote can show as “Recorded” | Confirmed |
| F20 | Low | Hub | Public hub silently drops shows after the first 100 | Confirmed |
| F21 | Low | Cache | Deleting a nominated account does not bump the award cache | Confirmed |
| F22 | Low | Client | Vote sheet says winners appear when voting closes | Confirmed |
| F23 | Low | Config | `AWARDS_VOTE_PLATFORMS` is split on commas with no trim | Confirmed |
| F24 | Low | Contract | Client turns a null `is_winner` into `false` | Confirmed |

### F1. Broadcast Operators can read live tallies and run award admin APIs

**Location:** `api/routes/api/v1/admin.php` lines 64, 180–181 and 193–215 (tallies at line 201); `api/app/Http/Middleware/AdminOnly.php` lines 18–24; `api/app/Http/Middleware/AdminFull.php` lines 18–21; `api/app/Models/User.php` lines 180–186; `backoffice/src/app/guards/backoffice-scope.guard.ts` lines 14–21.

**Problem:** Award admin routes sit in the `admin.only` group. That gate allows any Broadcast Operator (`isUser()` plus the Broadcaster role). The backoffice UI then blocks those accounts from `/fan-awards`. The API does not. Dashboards use `admin.full`. Shop routes add a further permission check. Awards do neither. Award media upload uses the same `admin.only` media routes.

**Failure case:** A Broadcast Operator token calls `GET /api/v1/admin/award-shows/{id}/tallies` while voting is open and receives every nominee’s vote count. The same token can `POST .../transition`, `POST .../reveal-next`, or upload award cover art. The UI never shows them that screen. `AwardShowAdminTest::test_non_admin_cannot_reach_admin_endpoints` only uses a normal fan.

**Suggested fix:** Put award admin routes behind `admin.full`, matching the backoffice scope guard. Add a test that a Broadcast Operator gets 403 on tallies, transition and reveal.

**Effort:** S

### F2. Missing production device salt is only caught on the first vote

**Location:** `api/app/Services/Award/AwardVoteService.php` lines 69–76; `api/app/Services/Award/AwardShowStateMachine.php` lines 124–150; `api/config/awards.php` line 9.

**Problem:** Production requires `AWARDS_DEVICE_SALT`. The check runs only inside `deviceKey()`, which runs when a fan votes. Opening voting, publishing, and boot do not check it. Non-production falls back to `APP_KEY`.

**Failure case:** Production is deployed with `AWARDS_DEVICE_SALT` empty. Ops open voting. The first eligible fan vote throws `RuntimeException('AWARDS_DEVICE_SALT is not configured.')`. With debug off the client sees a generic 500. No vote is stored. Every later vote fails the same way until the salt is set. Setting it then is safe only if no votes were stored under a previous salt.

**Suggested fix:** Refuse `voting_open` (and refuse boot in production) when the salt is empty. Keep the vote-time check.

**Effort:** S

### F3. `AWARDS_VOTE_PLATFORMS` can turn on web voting in production

**Location:** `api/config/awards.php` lines 11–13; `api/app/Services/Award/AwardVoteService.php` lines 46–47.

**Problem:** The allow-list is whatever the env var says. There is no production guard. `AWARDS_ALLOW_TEST_ACCOUNTS` is ignored in production; this flag is not. `X-Platform` is supplied by the client. The design already treats the platform header as an honesty check, but the default is native-only. Adding `web` removes that check.

**Failure case:** Production or staging-copied-to-prod sets `AWARDS_VOTE_PLATFORMS=ios,android,web`. A browser script sends `X-Platform: web` and any `X-Device-Id`. The API accepts the vote if the account is otherwise eligible. Phone OTP remains the real barrier, but one account can mint unlimited device ids.

`VITE_DEV_DEVICE_ID` does not by itself weaken production: `deviceId.ts` returns it only when `import.meta.env.DEV` is true, and production web sends no device id. Combined with `web` on the API allow-list, a production web build still would not send a device id, but any other client can.

**Suggested fix:** In production, ignore the env override and keep `ios,android`. Document the local override in `.env.example`. Keep `VITE_DEV_DEVICE_ID` for the Vite dev server only.

**Effort:** S

### F4. A failed `/me` request hides voting and shows no error

**Location:** `client/src/features/awards/pages/AwardCategoryPage.tsx` lines 49 and 60–65; `client/src/features/awards/lib/voteRules.ts` lines 25–26; `client/src/features/awards/pages/AwardShowPage.tsx` lines 28 and 54.

**Problem:** The category page waits until `/me` is no longer loading, then renders with `viewer ?? null`. A query error also ends loading, with `data` undefined. `categoryBallot` hides vote controls when viewer is null. The page does not read `isError` for the viewer query. The show page has the same gap: categories render, Vote Now never appears, and there is no retry.

**Failure case:** The show document loads. `/me` returns 500 or the phone is offline for that request. The fan sees nominees and no Vote button, and no error. Pulling away and back may recover; the page itself offers nothing.

**Suggested fix:** If the viewer query fails, show the same page error and retry used for the show document. Do not treat a failed `/me` as “this viewer cannot vote”.

**Effort:** S

### F5. Reorder writes skip model events, so fans can see the old order for 30 s

**Location:** `api/app/Http/Controllers/Admin/Award/AwardShowContentController.php` lines 202–205; `api/app/Support/Award/AwardCache.php` lines 11–13; `api/tests/Feature/Award/AwardShowAdminTest.php` lines 527–530.

**Problem:** Cache invalidation is documented as model `saved`/`deleted` hooks. Reorder uses a query-builder `update`, which does not fire those hooks. The cache test even shows that a raw write stays invisible while cached. The reorder test only checks the admin response.

**Failure case:** Voting is open. Ops move “Bowler of the Year” above “Batter of the Year”. The backoffice detail refreshes from the database. Fans who already loaded the show keep the old category order, nominee order, or sponsor order for up to 30 seconds.

**Suggested fix:** After a successful reorder, call `AwardCache::invalidate($showId)`. Or update through the models.

**Effort:** S

### F6. Ballot follows the cached `voting_open` flag, not the local clock

**Location:** `api/app/Support/Award/AwardCache.php` line 17; `api/app/Services/Award/AwardShowPresenter.php` line 53; `client/src/features/awards/lib/voteRules.ts` line 30; `client/src/features/awards/ui/CategoryBoard.tsx` lines 14–15; `client/src/features/awards/lib/useNow.ts` lines 4–8.

**Problem:** The public document stores `voting_open` at cache-build time. The TTL is 30 seconds, and votes do not invalidate the cache. The countdown uses the local clock and disappears when the close time passes. The Vote button uses `show.votingOpen` from the document. The vote API checks the live window.

**Failure case:** A fan is on the category page at close. The countdown hits zero. The Vote button stays until the cached document is rebuilt and the client refetches. Tapping Vote gets 422. The opposite also happens at open: the countdown ends, and Vote stays hidden for up to about 30 seconds plus client cache.

**Suggested fix:** Have the client treat the window as closed when `voting_closes_at` is past, and refetch the show when the local countdown ends. Keep the API as the authority.

**Effort:** S

### F7. Hub and timeline treat announce as “winners revealed” during a ceremony

**Location:** `client/src/features/awards/lib/awardDisplay.ts` lines 76–80 and 149–153; `client/src/features/awards/ui/sections/TimelineSection.tsx` line 21; `client/src/features/awards/ui/AwardTicket.tsx` line 39; `client/src/features/awards/ui/sections/CategoriesSection.tsx` lines 55–56.

**Problem:** `awardPhase` returns 3 for any `announced` or `archived` show. Hub cards then say “See Winners”, and the timeline marks “Winners Revealed” done. Category cards correctly wait for `category.revealed`. The client schema does not need `ceremony_enabled` for that, but the hub card has no per-category reveal flag at all.

**Failure case:** Ceremony is on. Ops announce. No category has been revealed. The hub ticket says See Winners. Opening the show, the timeline shows Winners Revealed as done, while category cards say Winner to Be Revealed.

**Suggested fix:** Drive hub and timeline copy from whether any category is revealed, or send a hub-level `results_visible` flag. During a ceremony, announced-but-unrevealed should stay in the counting phase.

**Effort:** M

### F8. Opening voting before `voting_opens_at` skips the push, and nothing sends it later

**Location:** `api/app/Listeners/AwardShowStatusPushListener.php` lines 40–42; `api/app/Services/Award/AwardShowStateMachine.php` lines 146–148.

**Problem:** Ops may open voting while `voting_opens_at` is still in the future. The listener stays quiet because the window is not open. No scheduled job sends the push when the open time arrives.

**Failure case:** `voting_opens_at` is tomorrow 18:00. Ops tap Open Voting today so the roster freezes. Status becomes `voting_open`. No “Voting is open” push is sent tomorrow at 18:00. Fans only see the show if they open the app.

**Suggested fix:** Either block opening voting until the window starts, or schedule the push for `voting_opens_at`. If the queue runs the listener after the window has already closed, skipping is correct; add a test for the early-open case.

**Effort:** M

### F9. Push listener catches dispatch errors, so the queue job succeeds and does not retry

**Location:** `api/app/Listeners/AwardShowStatusPushListener.php` lines 53–64.

**Problem:** The listener is queued. If `dispatch` throws, the error is logged and the job finishes successfully. Laravel will not retry it.

**Failure case:** Voting opens, the template is active, and creating the push log or queueing `SendPushNotificationJob` throws. Fans get no notification. The only trace is a log line. A later status change does not resend.

**Suggested fix:** Let the exception fail the job so the queue can retry. Keep the “window not open” and “template inactive” returns.

**Effort:** S

### F10. Archiving a ceremony show reveals leftover categories without a broadcast

**Location:** `api/app/Services/Award/AwardShowStateMachine.php` lines 194–205; `client/src/features/awards/lib/useAwardCeremonyChannel.ts` lines 30–33.

**Problem:** Reveal next broadcasts. Archive sets `revealed_at` on remaining categories and does not dispatch `AwardCategoryRevealed`. Cache invalidation still happens through the category save. Apps that are sitting on the ceremony channel do not refetch until something else invalidates the client cache.

**Failure case:** Two categories are still unrevealed. Ops archive instead of revealing. A fan watching the show live still sees Winner to Be Revealed until they leave and reopen, or the query goes stale on its own.

**Suggested fix:** After archive commits, broadcast each newly revealed category, or broadcast a show-level “archived” event the client already knows to refetch on. Document that archive is the fallback reveal.

**Effort:** S

### F11. Voting dates stay editable after voting opens, including moving close into the past

**Location:** `api/app/Http/Requests/Admin/Award/AwardShowRequest.php` lines 39–40; `api/app/Http/Controllers/Admin/Award/AwardShowController.php` lines 58–76; `backoffice/src/app/pages/fan-awards/award-shows/show-detail/award-show-overview-tab.component.ts` lines 164–167.

**Problem:** Design edit rules freeze the roster, not the timeline. The API accepts a new `voting_closes_at` in any status. The vote window uses those dates immediately. Status stays `voting_open` until the close command or a manual close.

**Failure case:** Voting is open until 21:00. Ops save Overview with close time 20:00 by mistake, and it is already 20:05. New votes are rejected. The hub can still say Voting Open until the cached flag flips. There is no confirm on that date change.

**Suggested fix:** Lock timeline fields once voting is open, or require the same confirm as Close Voting when the new close time is in the past. At minimum, show the live window state on Overview.

**Effort:** M

### F12. Vote window is checked on the show loaded at the start of the request

**Location:** `api/app/Http/Controllers/User/AwardController.php` lines 83–96; `api/app/Services/Award/AwardVoteService.php` lines 43 and 101.

**Problem:** `findShow` loads the show, then `cast` checks `isVotingWindowOpen()` on that in-memory model and inserts. The show row is not locked or re-read. Close and announce lock the row; votes do not.

**Failure case:** A vote request loads a show that is still inside the window. Ops close voting. The insert still succeeds. The vote counts. The window is small, but it is a real late vote after close.

**Suggested fix:** Inside the vote transaction, `lockForUpdate` the show and re-check status and window before insert.

**Effort:** S

### F13. `AWARDS_ALLOW_TEST_ACCOUNTS=false` is treated as true outside production

**Location:** `api/config/awards.php` line 16; `api/app/Services/Award/AwardVoteService.php` line 61.

**Problem:** `(bool) env('AWARDS_ALLOW_TEST_ACCOUNTS', false)` is true for the string `"false"`. PHP `(bool) "false"` is `true`. Production still ignores the flag. Staging and local do not.

**Failure case:** Staging sets `AWARDS_ALLOW_TEST_ACCOUNTS=false`, intending to keep test phones out. Test OTP numbers can vote. The vote is stored and counted.

**Suggested fix:** Use `filter_var(..., FILTER_VALIDATE_BOOLEAN)`. Keep the production ignore. Add the flag to `.env.example` as local-only.

**Effort:** S

### F14. New category art and sponsor logos are attached by guessing the new id

**Location:** `backoffice/src/app/pages/fan-awards/award-shows/manage-award-category-dialog/manage-award-category-dialog.component.ts` lines 121–124; `backoffice/src/app/pages/fan-awards/award-shows/manage-award-sponsor-dialog/manage-award-sponsor-dialog.component.ts` lines 115–118.

**Problem:** Create returns the whole show, not the new row. Category art uses the highest category id. Sponsor logo uses the highest id that was not in the dialog’s original sponsor list.

**Failure case:** Admin A creates “Batter” with artwork. Before A’s upload runs, Admin B creates “Bowler”. A’s response includes both. `Math.max` picks Bowler. Batter’s artwork is stored on Bowler. Two admins adding sponsors at the same time can both attach logos to the later sponsor.

**Suggested fix:** Return the created category or sponsor id from the API, and upload to that id.

**Effort:** S

### F15. Overview edits are discarded when leaving the tab

**Location:** `backoffice/src/app/pages/fan-awards/fan-awards.routes.ts`; `backoffice/src/app/pages/fan-awards/award-shows/show-detail/award-show-overview-tab.component.ts` lines 128–146.

**Problem:** There is no `canDeactivate` and no unsaved-change prompt. Switching to Categories or leaving the show destroys the overview form.

**Failure case:** Ops edit the description, theme and close time, then open Results to check tallies. Coming back, the form is rebuilt from the last saved show. The edits are gone, with no warning.

**Suggested fix:** Prompt when the overview form is dirty and the route changes.

**Effort:** S

### F16. Vote throttle allows 60 votes per minute per IP

**Location:** `api/app/Providers/AppServiceProvider.php` lines 79–83.

**Problem:** Each vote is limited to 20 per user per minute and 60 per IP per minute. A fan voting in several categories is fine. A stadium or carrier NAT puts many fans on one IP.

**Failure case:** Needs checking on the real network path. If a few hundred fans share one public IP and vote in the first minute, later voters get 429 even though each account is under its own limit.

**What would settle it:** Confirm whether production traffic is mostly one IP per phone, and whether a first-show vote spike is expected behind shared NAT. If yes, raise or drop the IP cap and keep the per-user cap.

**Suggested fix:** Keep the per-user limit. Size the IP limit for shared networks, or key it more loosely than 60/minute.

**Effort:** S

### F17. Shared detail-page scroll change affects tournament, campaign, live stream and player stats

**Location:** `backoffice/src/app/shared/components/detail-page/detail-page.component.ts`; `backoffice/src/assets/scss/override-component/_detail-page.scss` lines 8–54; usages in tournament, campaign, live-stream and player-stats detail templates.

**Problem:** From 768 px the detail card is a fixed viewport height and only the body scrolls. List tabs that contain a sticky table get a nested flex scroll. This is shared chrome, not awards-only.

**Failure case:** Needs checking in the browser. A tournament detail table, campaign submissions table, or player stats page could clip, double-scroll, or jump to the top on tab change. Phone width is unchanged.

**What would settle it:** Open each of those detail pages at desktop and tablet widths, switch tabs, and scroll a long table.

**Suggested fix:** If any of those pages regress, scope the viewport scroll to award shows, or fix the shared layout until the old pages still work.

**Effort:** M

### F18. Duplicate succeeds even when a media copy fails

> **Fixed.** The draft is still created, but the response lists `failed_images` and the backoffice shows a warning that stays until dismissed.

**Location:** `api/app/Services/Award/AwardShowDuplicator.php` lines 103–124.

**Problem:** A missing file or a storage exception is logged and the copy’s path is set to null. The new draft is still created.

**Failure case:** Storage cannot copy the cover. Ops get “Show Duplicated” and a draft with no cover. They may publish it without noticing. The source show is unchanged.

**Suggested fix:** Fail the duplicate if a required copy fails, or return a warning the backoffice must show.

**Effort:** S

### F19. An opted-out nominee disappears, so a recorded vote can show as “Recorded”

**Location:** `api/app/Services/Award/AwardShowPresenter.php` lines 86–87; `client/src/features/awards/pages/AwardCategoryPage.tsx` lines 150–152 and 271–284; `client/src/features/awards/ui/nominees/CategoryResults.tsx` lines 64–65.

**Problem:** Public nominees omit opted-out players. `/me` still returns the nominee id the fan voted for. The category footer looks up that id in the visible list and falls back to “Recorded”. After reveal, vote shares are computed from visible nominees only, so opted-out votes are left out of the percentages. Tallies still counted those votes, and the opted-out player cannot win.

**Failure case:** A fan votes for Ali. Ali opts out. The fan reopens the category and sees Your Vote / Recorded, not Ali. After results, visible shares can add up as if Ali’s votes never existed.

**Suggested fix:** Keep opted-out nominees on the public document as hidden from the ballot but named for the voter’s own pick, or return the snapshot name on `/me`. Decide whether result shares include opted-out votes.

**Effort:** M

### F20. Public hub silently drops shows after the first 100

**Location:** `api/app/Http/Controllers/User/AwardController.php` lines 34–38.

**Problem:** The hub query orders by priority and id, then `limit(100)`, then splits current and past.

**Failure case:** 101 public shows exist. The lowest-priority or oldest current show never appears on the hub. Direct slug links still work.

**Suggested fix:** Paginate, or raise the cap and document it. Unlikely for v1, but the cut is silent.

**Effort:** S

### F21. Deleting a nominated account does not bump the award cache

**Location:** `api/app/Models/AwardNominee.php` lines 14–16; `api/tests/Feature/Award/AwardShowAdminTest.php` lines 461–463.

**Problem:** Nominee cache invalidation runs when the nominee row is saved. A user delete nulls or soft-deletes the account without saving the nominee. The public-profile test invalidates the cache by hand before asserting city and role are gone.

**Failure case:** A nominated player deletes their account. For up to 30 seconds the cached document can still show the old city and playing role.

**Suggested fix:** Invalidate award caches when a user who is a nominee is deleted. Or stop putting live profile fields on the cached document after the roster is frozen.

**Effort:** S

### F22. Vote sheet says winners appear when voting closes

**Location:** `client/src/features/awards/ui/AwardVoteSheet.tsx` line 68.

**Problem:** After the last vote, the sheet says “Winners are revealed when voting closes.” Winners are revealed at announce, and later still if ceremony is on.

**Failure case:** A fan finishes the last category during voting. The sheet tells them winners arrive at close. Close happens, and the app still says the winner will be revealed soon.

**Suggested fix:** Say winners are announced after voting closes.

**Effort:** S

### F23. `AWARDS_VOTE_PLATFORMS` is split on commas with no trim

**Location:** `api/config/awards.php` line 13; `api/app/Services/Award/AwardVoteService.php` line 46.

**Problem:** `explode` keeps spaces. Comparison is strict.

**Failure case:** Local env is set to `ios, android, web`. Android votes fail with `app_required` because the allow-list contains `" android"`.

**Suggested fix:** `array_map('trim', explode(...))` and drop empties. Still lock production as in F3.

**Effort:** S

### F24. Client turns a null `is_winner` into `false`

**Location:** `client/src/features/awards/model/schemas.ts` lines 85–96; `api/app/Services/Award/AwardShowPresenter.php` lines 94–96; `client/src/features/awards/model/schemas.test.ts` line 12.

**Problem:** The public API sends `is_winner: null` until results are visible. The Zod schema is `z.boolean().catch(false)`, so null becomes `false`. `vote_count` and `rank` keep null via `optionalNumber`. The category page only treats a nominee as the winner when `category.revealed` is true, so a hidden result does not show a trophy from this catch alone.

**Failure case:** A document arrives with `revealed: false` and `is_winner: null`. The parsed nominee has `isWinner: false`. Any later UI that reads `isWinner` without also checking `revealed` would treat every nominee as a non-winner. The current pages gate on `revealed`, so fans do not see a false winner today. The schema test expects `isWinner: false` for a null wire value, so it would not catch a leak of the real `true` either if the page still hid unrevealed results.

**Suggested fix:** Parse `is_winner` as `z.boolean().nullable()`, and keep the UI gated on `revealed`.

**Effort:** S

---

## 4. Simplification and code quality

| ID | Severity | Area | Title | Status |
|---|---|---|---|---|
| S1 | Low | API | Create responses should include the new category and sponsor id | Confirmed |
| S2 | Low | Client | Award colour tokens are not registered in `cn()` | Confirmed |
| S3 | Low | Backoffice | Reorder is up/down buttons; the design still says drag | Confirmed |

### S1. Create responses should include the new category and sponsor id

This is the simpler form of F14. The content controller already returns the full show. Adding `created_id` avoids `Math.max` and the sponsor set-difference. No new abstraction.

Before: client guesses the new id from the show payload.  
After: `data.created_id` (or return the created row) and upload to that id.

**Effort:** S

### S2. Award colour tokens are not registered in `cn()`

**Location:** `client/src/shared/lib/cn.ts`; `docs/APP_UI_KIT.md` line 5; `client/src/features/awards/ui/nominees/CategoryResults.tsx` line 36.

The UI kit says every custom token must be registered in `cn()`, or a conflict keeps the wrong class. Award screens use `cn()` with `bg-award-gold` and similar. I did not find a current call where two award colour classes fight. Register `award-gold`, `award-gold-text` and `award-accent` in the colour group so a later conflict cannot drop one.

**Effort:** S

### S3. Reorder is up/down buttons

The design backoffice section says drag to reorder. The categories and sponsors tabs use move buttons (`move-item.function.ts`). The buttons work and match a simpler backoffice pattern. Update the design; do not add drag unless product wants it.

**Effort:** S

No other dead award service or unused config stood out. (`AwardDuplicateOptions` has since been removed.) The vote pre-check plus unique index is deliberate, not duplicate logic. Presenter and admin resource both map sections; that duplication is small and the two payloads differ.

`docs/FORM_LAYOUT_STANDARDS.md` describes the legacy `app/` forms. Backoffice award forms use `FormFieldComponent`. That standard does not apply here.

---

## 5. Docs that don’t match the code

| Topic | Docs | Code | Which is right |
|---|---|---|---|
| Guest browse | Design §1, §2 and plan phase 4 say guests browse | `GET /awards*` is inside `auth:api`. Client routes sit under `RequireAuth`. The rest of the app is signed-in only. | Code matches the current app. Update the design unless public browse is a real requirement. |
| Viewer on the show document | Design §5 puts `viewer` on `GET awards/{slug}` | Plan and code split viewer state to `/me` so the document can be cached | Plan and code |
| Phone verified / banned | Design §7 | Login is OTP-only. Eligible means type user and status active. Plan records this. | Plan and code. Update the design. |
| Auto-engagement pool | Design says exclude the pool | Plan correctly notes the pool is ~80% of real users, and awards have no auto-engagement path | Plan and code |
| `@capacitor/device` | Design §7 says it is not installed yet | `package.json` lists it; Android and iOS project files reference it; this workspace’s `node_modules` does not contain it | Design is stale. The package still has to be installed before a native build. |
| Error type case | Design uses `award_vote_user_exists` | API and client use `AWARD_VOTE_USER_EXISTS` | Code. Plan already records the upper-case types. |
| Drag to reorder | Design §9 | Up/down buttons | Code, unless product wants drag |
| Ceremony archive replay | Design says archived shows replay reveals in `revealed_at` order | Archive fills missing `revealed_at` values. No separate cue table. | Code matches the data model. Live clients may miss the archive reveal (F10). |
| Push when voting opens early | Plan says the voting push is skipped if opened ahead of `voting_opens_at` | True, and nothing sends it later | Plan describes the skip. The missing follow-up is F8. |
| Hub limit | Not documented | Hard `limit(100)` | Document it or remove it |
| Cache invalidation | Plan API contract says the public document is “invalidated on every content write” | Reorder uses a query-builder update and does not bump the cache (F5). Votes also leave the cached `voting_open` flag until the 30 s TTL | Plan describes the intended contract. Code is wrong for reorder |
| Media types | Plan says types are `award-show` (cover) and `award-sponsor` (logo) | `MediaRegistry` also has `award-category` stage artwork, and `award-show` has stage artwork as well as cover | Code |
| Stage artwork column | Create migration has no `stage_artwork_path` | Resolved: the create migration now has every awards column, and the follow-up migrations are gone | Fixed |

`docs/APP_UI_KIT.md` was updated with award gold and accent tokens, which matches `index.css`. `docs/APP_REACT_PAGE_LAYOUT.md` still describes generic page shells; award pages use `DockScreen` and do not invent a second header.

---

## 6. Test gaps

Most important first:

1. Broadcast Operator is forbidden on award admin routes, especially tallies (F1).
2. Production with empty `AWARDS_DEVICE_SALT` cannot open voting, or at least fails before the first vote (F2).
3. Production ignores `AWARDS_VOTE_PLATFORMS=web` (F3).
4. Vote at the exact `voting_opens_at` succeeds, and at the exact `voting_closes_at` fails. Current tests use `subMinute` / `addHour`.
5. Reorder invalidates the public document (F5). The existing cache test would still pass if reorder stayed stale.
6. Early `voting_open` does not push, and whatever product decides for the later push (F8).
7. Push listener failure is retried (F9). `AwardPushTest` runs with `QUEUE_CONNECTION=sync` and would still pass if the catch swallowed errors, as long as the happy path wrote a log.
8. Client category page shows an error when `/me` fails (F4). Page tests always return a successful viewer.
9. Ceremony announce does not say See Winners / Winners Revealed before the first reveal (F7).
10. Concurrent vote after close, with the show re-checked under lock (F12).
11. `AWARDS_ALLOW_TEST_ACCOUNTS=false` does not enable test votes (F13).
12. Duplicate media copy failure is visible (F18).
13. Opted-out nominee still named on the voter’s recorded pick (F19).
14. Hub with more than 100 public shows (F20).
15. Unauthenticated award GET, once product decides guest browse (docs mismatch).
16. `is_winner: null` stays null in the client schema (F24). The current test expects `false`.

`schemas.test.ts` expects `isWinner: false` when the wire sends `is_winner: null`. That matches the client catch, and the UI only shows winners when `revealed` is true. The test would still pass if the API leaked `is_winner: true` while `revealed` was false, because the page gates on `revealed`. The API test does check null `is_winner` before reveal.

`deviceId.test.ts` checks that web returns null. It does not check `VITE_DEV_DEVICE_ID`.

---

## 7. Checks run

| Check | Result |
|---|---|
| `api/.env.testing` | Present. `DB_DATABASE=tapeya_test`. App `.env` uses `tapeya`. Tests were allowed. |
| `php -d memory_limit=2G vendor/bin/phpunit tests/Feature/Award` | **Did not execute the tests.** Postgres on `127.0.0.1:5432` refused the connection (`SQLSTATE[08006]`). 38 tests, 38 errors, 0 assertions. PHPUnit exit 2. Database name was `tapeya_test`. |
| `vendor/bin/pint --test` on the award PHP files | Passed. |
| `client`: `npm run typecheck` | Failed, exit 2. `src/shared/native/deviceId.ts`: cannot find module `@capacitor/device`. Two unrelated ads tests (`VodOverlayBanner.test.tsx`, `VodPrerollWall.test.tsx`) are missing `SponsoredBrand` fields `title`, `disclosureLabel`, `cta`. |
| `client`: `npm run lint` | Passed. |
| `client`: `npx vitest run src/features/awards src/shared/native/deviceId.test.ts` | Exit 1. Test Files 6 failed, 7 passed (13). Tests 46 passed. The 6 failed suites could not resolve `@capacitor/device` from `deviceId.ts`. |
| `backoffice`: `npm run lint` | Passed. “All files pass linting.” |

Could not verify:

- Award feature tests against the database.
- Browser UI, light/dark, small phones, or backoffice detail pages. This review did not change the app, and award pages need a signed-in session.
- Native device id on a real iOS or Android build.
- Production or staging env values for the awards flags. Local `api/.env` has no `AWARDS_*` keys. `.env.example` only documents `AWARDS_DEVICE_SALT`.
- Privacy policy and store labels.

No migrations, seeders, votes, status changes, notifications or uploads were run.

---

## 8. Unrelated changes in the working tree

These are not part of Fan Awards. They were not reviewed in depth.

- `api/app/Services/User/ClientContextService.php` — platform sync also bumps `last_active_at`.
- `api/tests/Feature/LiveStream/LiveCommentHistoryTest.php`, `LiveStreamListingTest.php`, `SelfServeBroadcastTest.php` — Redis extension guards and teardown order.
- `api/tests/Feature/Post/AutoCommentTest.php` — retry until a factory user is in the auto-engagement pool.
- `client/ios/App/App.xcodeproj/xcshareddata/xcodecloud/manifest.json` — untracked Xcode Cloud manifest. It has no award path in the filename. Contents were not readable in this review.

Award-related docs and client test server wiring are in scope: `docs/FAN_AWARDS_DESIGN.md`, `docs/APP_UI_KIT.md`, `client/src/test/server.ts`.

---

## 9. Recommended order of work

**Before release**

1. Lock award admin APIs to full admins (F1).
2. Require `AWARDS_DEVICE_SALT` before voting can open in production (F2). Set the salt in every environment and never rotate it mid-show.
3. Ignore `AWARDS_VOTE_PLATFORMS` and `AWARDS_ALLOW_TEST_ACCOUNTS` in production (F3, F13). Keep them for local testing only.
4. Install `@capacitor/device`, then re-run client typecheck and award tests. Ship the native device-id build before the first vote window.
5. Show an error when `/me` fails (F4).
6. Run `tests/Feature/Award` against `tapeya_test` once Postgres is up.
7. Confirm scheduler, push queue worker, deep links, and privacy labels from the implementation plan checklist.

**Soon after**

- Invalidate cache on reorder (F5).
- Refetch or locally close the ballot when the countdown ends (F6).
- Fix ceremony hub and timeline copy (F7).
- Send the voting-open push when the window actually starts, or forbid early open (F8).
- Let push failures retry (F9).
- Broadcast archive reveals (F10).
- Return created ids for media upload (F14).
- Guard unsaved Overview edits (F15).
- Re-check the vote window under a show lock (F12).

**Optional**

- Timeline lock after voting opens (F11).
- Duplicate media failure (F18).
- Opted-out nominee display (F19).
- Hub cap (F20), account-delete cache (F21), vote-sheet copy (F22), platform list trim (F23), nullable `is_winner` (F24), `cn()` tokens (S2).
- Visual pass on shared detail pages (F17) and stadium NAT vote limits (F16).

---

## 10. Questions for the product owner

1. Should signed-out people open `/awards` links, or is the app-wide login wall the rule? The design says guests browse. The app does not.
2. May Broadcast Operators see live tallies or run a ceremony, or are awards full-admin only?
3. If ops open voting before `voting_opens_at`, should fans get the push when the clock reaches that time?
4. After a ceremony announce, should the hub say See Winners before the first category is revealed?
5. May ops change voting open and close times after voting has started?
6. May ops pick a winner who is not rank 1 when the vote is not tied? The API allows any active nominee. The Results tab prefills the suggestion but does not force it.
7. After announce, is there any correction path, or is a wrong winner final until a later show?
8. Should result percentages include votes for nominees who opted out?
9. Is 60 votes per minute per IP acceptable for the first show’s audience?
10. Should `AWARDS_VOTE_PLATFORMS`, `AWARDS_ALLOW_TEST_ACCOUNTS` and `VITE_DEV_DEVICE_ID` remain as local-only tools, with production forced back to native voting?
