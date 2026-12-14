# Production deploy — `tapeya-dev` ← `origin/main`

Ship **`origin/main`** onto production host **`tapeya-dev`** (`/var/www/tapeya`).

**Host:** `ssh tapeya-dev` → `/var/www/tapeya`  
**No** `migrate:fresh` / `migrate:refresh` / DB wipe.

This file is the runbook. Follow steps **in order**. Re-verify SHAs on deploy day — they drift.

---

## 0. Snapshot (as of 2026-12-15)

Verified live on the box and against local git:

| Ref | SHA / state | Notes |
|-----|-------------|--------|
| **Deployed on `tapeya-dev`** | `8a86504` | *Expose live ad takes on the watch stream bootstrap API.* (2026-11-24). Branch `main`, clean tracked tree. |
| **Local tip (`main` = `develop`)** | `9cd523f` | *Set iOS marketing version to 1.1.12.* |
| **`origin/main`** | `8a86504` | **Same as production.** Local merges are **not pushed** yet. |
| **`origin/develop`** | `6219c78` | *Bump iOS to 1.1.19 (59).* Behind local tip by the 1.1.12 commit (and whatever else you have not pushed). |
| **Delta to ship** | **34 commits** | `8a86504..9cd523f` once `origin/main` is updated. |
| **Server git status** | **clean tracked** | Only untracked: `api/.env.bak-pre-b2-*`, `api/opcache-preload.php`, `api/warmup.sh`. Safe to leave. |
| **Frontends on box** | present | `client/` exists; nginx `tapeya.com` → `/var/www/tapeya/client/dist`. Backoffice → `backoffice/dist/backoffice/browser`. Graphics → `app/dist-graphics`. |

**Stack on host:** PHP **8.3.6**, Node **v22.22.2**, npm **10.9.7**. Workers (queue / reels / reverb / scheduler) via Supervisor.

### Gate before any server pull

Production pulls **`origin/main`**. If laptop `main` is ahead of `origin/main` (it is today), **push first** or the box will stay on `8a86504`.

```bash
# laptop — confirm tips
git fetch origin
git rev-parse --short HEAD main develop origin/main origin/develop
# expect local main/develop == 9cd523f (or newer); origin/main may still be 8a86504 until push

# tapeya-dev — confirm deployed
ssh tapeya-dev 'cd /var/www/tapeya && git fetch origin && git rev-parse --short HEAD && git status -sb && git rev-list --left-right --count HEAD...origin/main'
```

Release tip = `origin/main` SHA at pull time (record as `RELEASE_SHA`).

---

## 1. Hard rules (read once)

1. **Never** run `php artisan migrate:fresh`, `migrate:refresh`, `migrate:reset`, or drop/recreate the production database.
2. **Do not** `git pull` on a dirty **tracked** tree. Untracked bak/warmup files are OK.
3. **Additive / intentional schema only.** Run **`migrate --force` only**. Expect the **8** migrations in §3 after this cut. If anything unexpected is pending, **stop**.
4. Deploy order: **push `origin/main`** → **backup** → **pull `main` on box** → **composer** → **`migrate --force`** → caches/workers → **rebuild backoffice + `client/`** → smoke. **Do not** rebuild/replace graphics unless intentional.
5. Do **not** commit secrets (`.env`, credentials, dumps).
6. Do **not** wholesale-run `SystemSettingsSeeder` (overwrites live settings).

---

## 2. Smooth development loop (keep branches aligned)

Goal: laptop and remotes stay boring so deploys are always “pull `main` + migrate + build”.

```text
feature work  →  develop
ready to ship →  merge develop → main  (FF preferred)
              →  push origin/main  (+ push origin/develop)
              →  deploy tapeya-dev from origin/main  (this doc)
after deploy  →  merge main → develop if they diverged; push develop
```

**Today’s laptop state:** local `main` and `develop` already both at `9cd523f`. Remotes are behind — push before deploy:

```bash
git checkout main
git push origin main
git checkout develop
git push origin develop
```

After that, `origin/main` should equal `9cd523f` (or whatever tip you ship).

---

## 3. What this release contains (`8a86504..9cd523f`)

High-signal themes (omit merge noise):

### API / product

- Soft-delete posts/reels (`deleted_at`); owner delete + counter/hashtag/repost fixes
- Silent user `region` / `region_updated_at` from client-context IP
- Super Over scoring + tournament / Quick Match revamp
- Watch ads: live overlay/break ads, VOD preroll/midroll, product-family campaigns
- Turnstile auth polish, reel upload + attach/watchdog hardening
- Analytics dashboard / traffic pages (backoffice)

### Consumer (`client/`)

- Shared UI kit rollout, auth redesign, brand posts, follow lists
- Reel create preview / playback fixes (iOS + Android WebViews)
- Shared ad player + banner frames for live + VOD
- Owner delete on feed PostCard + reels rail
- Native tips at tip: **iOS 1.1.12 (59)** · **Android 1.1.19 (31)**

### Out of scope for this host pull

- Publishing a new App Store / Play binary (optional, separate)
- Rebuilding **`app/dist-graphics`** / touching `graphics.tapeya.com`

---

## 4. Schema map — migrate vs seeders

### A. `php artisan migrate --force` — expect these **Pending** after pull

| Migration | Effect |
|-----------|--------|
| `2026_12_03_110000_add_is_ad_hoc_to_teams_table` | `teams.is_ad_hoc` |
| `2026_12_03_120000_create_tournament_team_players_table` | Squad pivot + `tournament_team` cleanup |
| `2026_12_04_100000_add_super_over_support` | Super Over columns on `matches` / `innings` |
| `2026_12_07_100000_add_matches_kind_status_index` | Index on matches kind/status |
| `2026_12_08_200000_add_ad_product_family_and_vod_ads_allowed` | `ad_campaigns.product_family`; `ads_allowed` on highlights + drama serials (**defaults existing campaigns to `in_feed`**) |
| `2026_12_08_210000_add_vod_midroll_cue_fields` | Mid-roll cue fields on highlights + drama episodes |
| `2026_12_12_100000_add_region_to_users_table` | `users.region`, `users.region_updated_at` |
| `2026_12_12_230000_add_soft_deletes_to_posts_table` | `posts.deleted_at` SoftDeletes |

**Already Ran on this host (do not expect pending):** everything through `2026_11_21_220000_update_post_liked_push_template_for_digests`, including cricket_format drop, UGC safety, ads tables, live ad takes.

Confirm with `migrate:status` before/after. If the pending set differs, **stop**.

### B. Seeders

**None required** for this cut. Do **not** run `SystemSettingsSeeder` wholesale. Demo/review seeders are not for production.

### C. Do **not** run

| Action | Why |
|--------|-----|
| `migrate:fresh` / `migrate:refresh` | Destroys production data |
| `SystemSettingsSeeder` | Overwrites live settings |
| Random one-offs under `api/database/scripts/` | None required for this cut |

---

## 5. Pre-flight

### 5.1 Laptop — push tip, record `RELEASE_SHA`

```bash
cd /path/to/tapeya
git fetch origin
git checkout main
# ensure main contains what you intend to ship (merge develop if needed)
git push origin main
git rev-parse --short HEAD   # RELEASE_SHA — expect 9cd523f or newer
git status -sb               # clean
```

Optionally keep develop aligned:

```bash
git checkout develop
git merge main               # should be FF / already up to date
git push origin develop
```

### 5.2 Backup on `tapeya-dev`

```bash
ssh tapeya-dev
cd /var/www/tapeya

git rev-parse HEAD | tee /tmp/pre-deploy-sha.txt
git status -sb | tee /tmp/pre-deploy-status.txt
# DB backup / managed snapshot — keep dumps off the git tree if huge
```

Tracked tree should already be clean. Untracked bak/warmup files can stay.

---

## 6. Production deploy — API (`tapeya-dev`)

Paths: `/var/www/tapeya/...`.

### 6.1 Pull `main`

```bash
cd /var/www/tapeya
git fetch origin
git checkout main
git status -sb                 # tracked tree must be clean
git pull origin main           # FF 8a86504 → RELEASE_SHA
git rev-parse --short HEAD     # must equal RELEASE_SHA
git status -sb
```

### 6.2 PHP deps

```bash
cd /var/www/tapeya/api
composer install --no-dev --optimize-autoloader
```

### 6.3 Migrations only

```bash
cd /var/www/tapeya/api
php artisan migrate:status | tail -30
php artisan migrate --force
php artisan migrate:status | tail -20
```

**Expect:** the eight `2026_12_*` migrations in §4. Stop if unexpected pendings appear.

### 6.4 Caches / workers

```bash
cd /var/www/tapeya/api
php artisan config:clear
php artisan config:cache
php artisan route:cache    # if you normally route-cache here
php artisan settings:clear-cache

sudo supervisorctl restart all
sudo systemctl reload php8.3-fpm
```

Nginx confs (`app.conf`, `api.conf`, `backoffice.conf`, `graphics.conf`) — reload only if this release changed published nginx files:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

Repo `nginx/app.conf` already points at `client/dist`; live vhost matches. **Do not** change `graphics.conf`.

---

## 7. Production deploy — frontends

### 7.1 Backoffice — **required**

```bash
cd /var/www/tapeya/backoffice
npm ci
npm run build:production
# serves: /var/www/tapeya/backoffice/dist/backoffice/browser
```

### 7.2 Consumer web (`client/` → tapeya.com) — **required**

```bash
cd /var/www/tapeya/client
npm ci
npm run build:production
# serves: /var/www/tapeya/client/dist
```

No nginx cutover needed unless `app.conf` drifted; current root is already `client/dist`.

### 7.3 Legacy `app/` — graphics only

Leave `app/dist-graphics` and `graphics.tapeya.com` alone unless shipping overlay changes:

```bash
cd /var/www/tapeya/app
npm ci
npm run build:graphics:production
# output must stay: /var/www/tapeya/app/dist-graphics
```

### 7.4 Native store binaries — **optional / separate**

```bash
cd client
# iOS 1.1.12 (59) — Xcode archive after cap sync
# Android 1.1.19 (31)
npm run build:production
npx cap sync
```

Web/API pull does **not** ship Cap binaries.

---

## 8. Post-deploy smoke (must pass)

### Platform

- [ ] `git -C /var/www/tapeya rev-parse --short HEAD` equals `RELEASE_SHA`
- [ ] All eight `2026_12_*` migrations show **Ran**
- [ ] `posts.deleted_at` exists; soft-deleted posts absent from feeds
- [ ] API boots; Supervisor workers up; no spike of 500s
- [ ] Reverb still connected for live chat

### Product

- [ ] Feed / reels / create reel preview
- [ ] Owner can delete own post (kebab) and own reel (trash); counts update
- [ ] Live watch ads / VOD preroll or midroll if creatives are live
- [ ] Tournaments / Quick Match / Super Over scoring desk
- [ ] Backoffice login + analytics / ads campaign family UI
- [ ] Graphics overlays still load from `graphics.tapeya.com`

### Hygiene

- [ ] Working tree clean (or only intentional untracked bak/warmup)
- [ ] `origin/main` and laptop `main` match `RELEASE_SHA`
- [ ] Prefer `develop` aligned with `main` after ship

---

## 9. Rollback (no refresh)

1. Record current SHA, then:

```bash
cd /var/www/tapeya
git fetch origin
git checkout main
git reset --hard 8a86504   # or your recorded pre-deploy SHA
# rebuild client + backoffice from that SHA; composer install; config:cache
sudo supervisorctl restart all
sudo systemctl reload php8.3-fpm
```

2. **Schema:** Prefer **leaving schema forward** if you roll code back. SoftDeletes / region / Super Over / ads columns are additive; only `migrate:rollback` if you have a tested down path and accept data loss on those columns.
3. Clear caches:

```bash
php artisan config:clear && php artisan config:cache && php artisan settings:clear-cache
```

---

## 10. Common failure modes

| Symptom | Cause | Fix |
|---------|--------|-----|
| Pull says already up to date at `8a86504` | Forgot to push `origin/main` | Push laptop `main`, then `git fetch` + pull on box |
| Unexpected pending migrations | Older host drift / wrong tip | Stop; compare `migrate:status` to `RELEASE_SHA` tree |
| `product_family` migrate fails on existing campaigns | Old migration path | Tip includes `aa06de4` — ensure that commit is in `RELEASE_SHA` |
| Consumer site still old | Forgot `client` `build:production` | Rebuild `client/dist` |
| Soft-delete 404 / counts wrong | API pulled but workers/cache stale | `config:cache`; restart queue workers |
| Reverb fails in Cap WebView | Missing origin allowlist | See [DEPLOYMENT.md](./DEPLOYMENT.md); restart Reverb |
| Store binary still old | Web pull does not ship Cap | Optional §7.4 |

---

## 11. Checklist summary (copy/paste)

```text
[ ] Laptop: main contains ship tip; push origin/main → RELEASE_SHA (expect 9cd523f+)
[ ] Optional: align + push develop
[ ] tapeya-dev: record HEAD 8a86504; git status; DB backup
[ ] git fetch && git pull origin main → HEAD == RELEASE_SHA
[ ] composer install --no-dev --optimize-autoloader
[ ] php artisan migrate --force  (expect eight 2026_12_* migrations)
[ ] config:cache + settings:clear-cache; restart workers; reload php8.3-fpm
[ ] backoffice: npm ci && build:production
[ ] client: npm ci && build:production
[ ] Leave graphics alone unless intentional
[ ] Smoke section 8
```

---

## Related

- [DEPLOYMENT.md](./DEPLOYMENT.md) — build commands / nginx sketches / Reverb origins
- Migrations through `2026_11_21_*` (ads, live takes, cricket_format drop, UGC) are **already applied** on this host as of `8a86504`
