# Hillen League Database

SQLite database of Hillen Youth League (驍籃青少年籃球聯賽) data, scraped from
https://www.hillen-sports.com/hillenyouth/ for analysis.

**Current contents:** Three seasons of **Youth Girls** data, plus all **30 Youth Boys divisions in season 33**.

Season 33 has 37 divisions: 7 girls and 30 boys (U9 ×3, U11 ×7, U13 ×6, U15 ×8, U17 ×5, U20 ×1). Girls is the default; the Girls/Boys switch beside Light/Dark separates overview, fixtures, and pickers. U20 can include 18- and 19-year-olds; these are Youth League divisions, not an open-age adult league.

The 6 November captured dataset contains **259 fixtures and 5,948 box-score rows**, across 175 global team IDs and 2,152 player IDs. The girls-only counts below describe the historical baseline. Scheduled refreshes now include all 30 boys divisions in the same process, retaining serial requests and the 0.4-second courtesy delay.

* **Season 33** (第三十三屆驍籃青少年籃球聯賽) — the **live season**:
  YOUTH GIRLS U9 GROUP A (25), U9 GROUP B (26), U11 GROUP A (11), U11 GROUP B (27),
  U11 GROUP C (28), U13 (16), U15 (29) — 28 teams, 19 games (15 played, one forfeit). The league
  lists seven Youth Girls divisions this season; U15 is registered but has no teams yet.
* **Season 32** (第三十二屆驍籃青少年籃球聯賽): U9 (27), U11A (28), U11B (31),
  U13 (26), U15 (30) — 27 teams, 66 games.
* **Season 31** (第三十一屆驍籃青少年籃球聯賽): YOUTH GIRL U9 (25), U11 GROUP A (26),
  U11 GROUP B (27), U13 (28), U15 (29) — 25 teams, 71 games.

Combined: 61 teams, 837 players, 156 games, 3,789 player-game box-score rows.

A group is scraped whether or not it has results, so the dashboard's group
switcher mirrors the league's division list instead of silently dropping quiet
ones (see *Re-scraping / adding more data*).

The schema and scraper are parameterised, so other groups/seasons can be added with one command.

## Files

| File | Purpose |
|---|---|
| `hillen_league.db` | The SQLite database (this is what you query) |
| `schema.sql` | Full schema: tables, indexes, analysis views |
| `scraper.py` | Stdlib-only scraper (urllib + re + sqlite3) that builds the DB |
| `start.sh` | **One command** to refresh all data from the live site, validate, rebuild the static export, and push to GitHub — run regularly / manually. Prints a *what changed* summary (new/updated/removed games) |
| `refresh_diff.py` | Snapshot/diff helper used by `start.sh`: captures the games state before a refresh and reports what it changed afterwards |
| `server.py` | Stdlib-only dashboard server: static files + read-only JSON API + the static exporter |
| `react-dashboard/` | **The published dashboard** — React + Vite port of the "Courtside Orange" design (built by `server.py --export`) |
| `dashboard/` | The legacy vanilla frontend (no build step); still what `python3 server.py` serves locally |
| `validate.py` | Data validation suite (box-score/standings reconciliation) |
| `crosscheck.py` | **Deployed-vs-source validator**: samples 10 random stats per game per player from the deployed site and compares them against hillen-sports.com |
| `.github/workflows/refresh.yml` | GitHub Actions **scheduled refresh**: runs `./start.sh` in the cloud on a cron and pushes the result (auto rebuilds Pages) |
| `cache/` | Raw HTML snapshots so re-runs are fast and idempotent |

## Dashboard (web UI)

A zero-dependency web dashboard over the database:

- **Standings** — official group table, ordered by points (official listing order as the tiebreak) + points for/against bars
- **Teams** — rosters, season leaders, results, and a points-for/against trend chart
- **Players** — sortable/searchable season stats (incl. +/-), **shooting efficiency (eFG%, TS%)**, per-game points chart, radar vs group average, full game logs
- **Games** — box scores, scoring-by-quarter table, team performance, full per-player lines
- **Leaders** — the league's own top-5 leaderboards per category (MVP, 得分王, 三分王, 助攻王, 偷截王, 罰球王, 籃板王, 封阻王), with CSV
- **Landing page = the season overview** — a bare visit
  (`https://hellovic.github.io/hillen-league/`) opens `#/season/33`: every group of
  that season as one small card — teams, games played, and the leader with its
  record — each linking to that group's standings. Two cards per row on a phone,
  as many as fit on a desktop. One request feeds it (`/api/season?season=`,
  pre-exported into `league-bootstrap.js`), so it costs nothing per group; the
  export also carries each group's top scorer, which the card does not show.
  Below the cards, **Latest games played** lists the season's eight most recent
  results (newest first, each tagged with its group's short name such as `U11 A`;
  games recorded as not played are left out) and **Upcoming games** lists the next
  five fixtures with their tip-off time where the score would be. A row opens that
  game's page. The default season is `meta.default_season`; an unknown season
  id lists the seasons that exist.
- **Season/group live in the URL** — `#/standings?season=33&group=11` opens exactly that table, so a standings link is shareable like a game link. Changing either dropdown (or clicking a tab) writes the pair into the fragment with `history.replaceState`, so the address bar always describes what you are looking at while Back still leaves the page instead of rewinding through every season you tried. `route()` validates the values — an unknown season is ignored and an unknown group falls back to that season's first group — and the older positional form `#/players/<id>/<season>/<group>` is still accepted. Compare links carry the context too, since their pickers list one season's group.
- **Compare** — pick two players or two teams: side-by-side stats (better value highlighted), radar, per-game charts, and head-to-head meetings with series record (shareable URL `#/compare/p/<idA>/<idB>`)
- **Global search** — header box that finds player names across Boys and Girls. Teams and games follow the selected division
- **Light/dark theme toggle** (persisted), and a footer **data-through** date
- **CSV export** — a ⬇ CSV button on every table (standings, teams, players, games, box scores, game logs, rosters, leaders); Excel-friendly (UTF-8 BOM)
- Mobile-friendly, age-group-sorted group switcher, live API mode locally / static mode on GitHub Pages
- **Dynamic page titles** per route (e.g. `YOUTH GIRLS U11B - 2026-09-06 - 可立U11 vs 青出於籃U11 - Hillen League Dashboard`) set from each page's data.
- **Open Graph / share previews**: `og:` + `twitter:` meta tags so links shared on WhatsApp/Telegram/etc. show a proper title and description. **Deliberately no preview image** — the cards are meant to be compact text (`twitter:card` is `summary`, not `summary_large_image`), the only available image was a generic league banner that would stand in for a specific game, and a thumbnail always dominates a WhatsApp message. `make_og.py` (Pillow, not stdlib, run by hand) and `og.png` are kept but currently unreferenced, so the banner can return by restoring two `og:image` / `twitter:image` lines. The *site-level* card is static — link-preview crawlers don't run JS and a `#hash` is never sent to the server — but every game, team and player also gets its own pastable link (next bullet).
- **Shareable per-game / per-team / per-player links**: because `#/games/20863` is invisible to a crawler (WhatsApp asking for it receives exactly the same bytes as the home page, hence the generic card), `server.py --export docs` additionally writes one tiny stub page per entity — `games/20863/`, `teams/1595/`, `players/15376/` — whose `<head>` carries that entity's own `og:`/`twitter:` tags: score, date+time, venue and season for a game; record, PF/PA and roster size for a team; GP and PPG/RPG/APG for a player. The page then forwards the visitor into the normal hash route (`location.replace`, JS-only so crawlers never follow it; a plain link covers JS-off) and is `noindex`. Every detail page has a **🔗 Copy link** button that copies the correct URL. Player links carry season and group (`#/players/15376?season=32&group=31`) because player ids repeat across seasons. There is also one stub per season+group (`groups/33/11/`) so a *standings* link previews the top of that table. Counts are reported by the export (`share pages: …`, currently 975 = 156 games + 61 teams + 738 players + 17 season/group pages + 3 seasons).
- **PostHog analytics** (cloud): route pageviews tracked on the public site (each `#/…` view is a separate page view); autocapture on. Only initialised on the real (non-localhost) site, so local development traffic isn't counted. The PostHog project API key + host live in `react-dashboard/index.html` (and the legacy `dashboard/index.html`); pageviews are fired on route change in `react-dashboard/src/analytics.js`.

```bash
python3 server.py            # default port 8000
# open http://127.0.0.1:8000
```

Optional: `python3 server.py --port 9000 --db path/to/hillen_league.db`

The frontend talks to a read-only JSON API:

| Endpoint | Returns |
|---|---|
| `/api/meta` | seasons, groups, row counts |
| `/api/season?season=` | one season's groups with teams, games, leader and top scorer |
| `/api/standings?season=&group=` | official group table |
| `/api/teams?season=&group=` | teams with season record |
| `/api/teams/<team_id>?season=` | profile, roster, results, leaders |
| `/api/players?season=&group=` | all players with season totals/averages |
| `/api/players/<player_id>?season=&group=` | totals + per-game log |
| `/api/games?season=&group=` | all games with scores |
| `/api/games/<event_id>` | quarters, team stats, full box scores |
| `/api/leaders?season=&group=` | league top-5 per category (MVP, pts, 3p, ast, stl, ft, reb, blk) |

## Publish to GitHub Pages (free, public URL)

The dashboard also runs as a **pure static site**: `server.py --export docs` runs
the React build (`vite build`) into `docs/` and writes the data the app boots
from. It works on any static host, and GitHub Pages is free and gives a
permanent URL.

`docs/` is **build output, not source**: it is gitignored and produced by
`python3 server.py --export docs` (which `./start.sh` runs for you). It contains
the built app (`index.html` + `assets/`), a searchable bootstrap payload
(`league-bootstrap-lite.js`, about 733 KB raw / 81 KB gzip on the expanded snapshot),
and `data/<season>-<group>.json` detail files loaded once on demand. Full player statistics are split into group list files; compact player identities keep global search available immediately. After paint, only the selected group is prepared in idle time, unless Save-Data is enabled. Detail responses include their needed player totals. The legacy full bootstrap remains available for cached clients. The full
`league-data.js` bundle remains available for cross-checking, but is not loaded
by the app. Each asset has its own content version, so data updates preserve
unchanged JS/CSS caches. It also includes one share/preview page per game, team,
player, group and season
(975 stubs), so it is published as a Pages **artifact** built inside the
workflow, never committed. Only the source files and `hillen_league.db` (the data
of record) live in git.

Building the export needs **Node.js 22+** (for Vite/React). Install the app's
dependencies once after cloning:

```bash
npm ci --prefix react-dashboard          # one-off (CI does this itself)
python3 server.py --export docs          # build the site into docs/
```

**Deploy only when asked**: normal work (edits, fixes, new features) is committed
locally with descriptive notes; the push to GitHub happens only when a deployment
is requested. Pushing is what publishes — `.github/workflows/deploy.yml` rebuilds
the site from the committed database and puts it live (~1-2 min), and the
scheduled `.github/workflows/refresh.yml` does the same for scraped data on its
own match-day schedule.

```bash
# ---- normal development: commit locally, do NOT push ----
git add -A
git commit -m "describe the change"

# ---- deploy (only when requested) ----
git push                            # deploy.yml rebuilds + publishes the site

# ---- optional: look at the built site locally ----
python3 server.py --export docs     # rebuild the static export into docs/
python3 -m http.server 8001 --directory docs   # open http://localhost:8001/

# (or develop the React dashboard with hot reload — it reads the same data)
npm ci --prefix react-dashboard
npm run data --prefix react-dashboard   # refresh public/league-data.js from hillen_league.db
npm run dev  --prefix react-dashboard   # http://localhost:5173/
npm run verify --prefix react-dashboard # fresh data + headless smoke test (101 checks)
```

Setup once:

1. Create a **public** repo at https://github.com/new named `hillen-league` (no files).
2. Push this project:
   ```bash
   git remote add origin https://github.com/<YOUR_USERNAME>/hillen-league.git
   git branch -M main
   git push -u origin main
   ```
3. GitHub → repo → **Settings → Pages** → *Source*: **GitHub Actions**
   (not "Deploy from a branch" — the site is built and published by the
   workflows, so `docs/` never has to be committed)
4. Actions tab → **Deploy site** → *Run workflow* (the first push does it too).
   Done — the dashboard is live at
   `https://<YOUR_USERNAME>.github.io/hillen-league/`

Alternative static hosts (same `docs/` folder, no code changes): drag `docs/` into
[Netlify Drop](https://app.netlify.com/drop) for an instant URL, or upload to
Cloudflare Pages / Vercel.

## Schema overview

Reference entities:

| Table | Key | Notes |
|---|---|---|
| `seasons` | `season_id` | e.g. 32 = 第三十二屆驍籃青少年籃球聯賽 |
| `groups` | `(season_id, group_id)` | **Season-scoped**: the site reuses group ids across seasons with different meanings (26 = YOUTH GIRLS U13 in s32, but YOUTH GIRL U11 GROUP A in s31; 11 = U11 GROUP A for boys in s32, but YOUTH GIRLS U11 GROUP A in s33). Always key on the pair — never assume a group id means the same thing in another season. |
| `teams` | `team_id` | Team (name = latest known; ids are stable across seasons) |
| `players` | `player_id` | Player (global id, name) |

Season-scoped data:

| Table | Key | Notes |
|---|---|---|
| `season_teams` | `(season_id, team_id)` | Group enrollment + manager, captain, home/away colours, season pts for/against |
| `rosters` | `(season_id, team_id, player_id)` | Jersey numbers |
| `standings` | `(season_id, group_id, team_id)` | Official 分組表: `rank` (the page's own row order), GP, W/L, forfeits, +/- , points. The dashboard orders rows by points and shows that position as `pos` |
| `games` | `event_id` | Date/time, venue, home/away teams, final score, status (`completed` / `forfeit` / `not_played` / `scheduled`) |
| `game_quarters` | `(event_id, team_id)` | Q1–Q4 + OT per team |
| `game_team_stats` | `(event_id, team_id)` | Team turnovers, rebounds, fast-break points, shirt colour |
| `player_game_stats` | `(event_id, player_id)` | Full per-player box score (see below) |
| `stat_leaderboards` | `(season_id, group_id, category, rank)` | Top-N per category from statistics.php: `mvp, pts, fg3, ast, stl, ft, reb, blk` |

`player_game_stats` columns (per game, per player): `minutes`, `fg2m/fg2a/fg2_pct`,
`fg3m/fg3a/fg3_pct`, `fgm/fga/fg_pct`, `ftm/fta/ft_pct`, `off_reb`, `def_reb`, `tot_reb`,
`ast`, `stl`, `blk`, `fb` (fast-break), `ba` (blocked-against), `tov`, `pf`, `eff`,
`plus_minus`, `pts`, `jersey_no`.

## Analysis views (already in the DB)

| View | Contents |
|---|---|
| `v_played_games` | Box-score rows with minutes > 0 (excludes DNP bench entries) |
| `v_player_season_totals` | Per-player season totals (GP, minutes, all box-score sums) — only games actually played |
| `v_player_season_averages` | Same + per-game averages (pts/g, ast/g, reb/g, stl/g, blk/g, eff/g) |
| `v_team_season_totals` | Per-team season record incl. forfeits + pts for/against (recomputes the official 分組表 from games) |

## Example queries

```sql
-- Season scoring leaders (Girl U13)
SELECT player_name, team_name, gp, pts, ROUND(pts*1.0/gp, 1) AS ppg
FROM v_player_season_totals WHERE season_id = 32
ORDER BY pts DESC;

-- Team standings recomputed from games (matches official table)
SELECT * FROM v_team_season_totals WHERE season_id = 32;

-- Every game with results
SELECT g.game_date, ht.name AS home, g.home_score, g.away_score, at.name AS away, g.venue
FROM games g
JOIN teams ht ON ht.team_id = g.home_team_id
JOIN teams at ON at.team_id = g.away_team_id
WHERE g.status = 'completed' ORDER BY g.game_date;

-- A player's game log
SELECT g.game_date, v.name AS opponent, pgs.pts, pgs.tot_reb, pgs.ast, pgs.stl, pgs.eff
FROM player_game_stats pgs
JOIN games g ON g.event_id = pgs.event_id
JOIN teams v  ON v.team_id = CASE WHEN g.home_team_id = pgs.team_id
                                  THEN g.away_team_id ELSE g.home_team_id END
WHERE pgs.player_id = 15379 ORDER BY g.game_date;
```

## Re-scraping / adding more data

```bash
# Re-run for the current group (uses cache; add --refresh to hit the site again)
python3 scraper.py

# Add another group in the same season, e.g. YOUTH GIRLS U15 (group 30)
python3 scraper.py --group 30

# Add another season (season id shown in team-page URLs, e.g. season_id=31)
python3 scraper.py --season 31 --group 26

# Add a live-season group the same way, e.g. YOUTH GIRLS U11 GROUP A in season 33
# (season 33's groups are already in start.sh, so a plain ./start.sh covers them)
python3 scraper.py --season 33 --group 11

# Verify the database is consistent (exit 0 = all good)
python3 validate.py
```

The pipeline: division page → teams & standings → statistics page → 8 leaderboards →
season schedule → per-team pages (profile, roster, schedule) → per-game `scores.php`
box scores. Refreshes run on a temporary database. Required pages must parse
completely. Withdrawn pending fixtures, roster entries, leaderboard ranks and game
children are reconciled against valid snapshots. Recorded results and voids are
preserved when a rolling source listing omits them. Validation must pass before the
new database replaces the original; failed refreshes leave it untouched.

`./start.sh` runs `scraper.py --active --incremental` in one process. Divisions
share parsed pages for season standings and schedules. Listings and leaderboards
are checked every run. Team profiles and rosters can be reused for up to 24 hours. New
registrations, changed fixtures, missing pending fixtures and changed
leaderboards force fresh checks. Normal fixtures come from the fresh season
listing. A fixture published only on a team page can wait until the cache
expires and another run starts. Unchanged completed, forfeited or void score
pages have a 15-minute cache limit for games in the last 14 days and seven days
for older results still in the active listings.
Changed scores, times, venues or leaderboard totals bypass those limits. Use
`python3 scraper.py --active --refresh` for an immediate full recheck. The cloud
workflow persists the HTML cache between runs.

A canonical digest covers all public records and view definitions, including
fixture times, venues, minutes and individual statistics. Refresh timestamps do
not count as data changes. An unchanged run preserves the database bytes and
skips building, committing and deployment. Teams with zero games played are
shown in a stable order, so changes to their source listing order alone do not
trigger publication. The footer displays **Data last changed**. The Actions
summary records the last successful source check for that run, including when
the source was unchanged.

**Measured scrape improvement (5 November 2026):** an unchanged scheduled check
with a two-hour-old cache needed 42 source requests, down from 102. The observed
live run fell from about 300 seconds to 57 seconds. Both policies produced the
same canonical database on identical captured responses. The optimized run kept
requests serial, retained the 0.4-second courtesy delay, reused one TLS connection
and downloaded 8.17 MB of HTML rather than the baseline's 16.94 MB response-body
workload. Gzip and conditional validators are supported when the source offers
them; neither contributed a measured saving in this test.

`--result-file FILE` writes timings, bytes, cache hits, retries, request counts
by page type and per-request observations. `scripts/benchmark_scraper.py` replays
two versions against a saved source snapshot and tests correction invalidation.
`scripts/compare_production.py --production-bundle FILE --source-cache CACHE
--report FILE` compares a downloaded production snapshot with the local database
and audits changed metadata against captured source pages. Keep comparisons
separate from scraping so validation does not re-download every source page.

Run `python3 -m unittest discover -s tests` for the isolated refresh/export
regressions. `bash scripts/verify_export.sh docs` checks the generated site before
a data commit or Pages upload. Tests never scrape or publish.

The scheduled workflow uses the shorter export smoke test for data changes.
It opens fixtures, standings and a box score in both Girls and Boys. The
code-change deployment runs the full Python and browser suites. A routine
refresh promotes the staged database after data validation and browser
verification both pass. An export-only run validates the database it was given.

## Scheduled refresh (GitHub Actions)

A **GitHub Actions workflow** (`.github/workflows/refresh.yml`) runs the same
`./start.sh` in GitHub's cloud on a schedule, so your Mac doesn't need to be on.
It refreshes a staged database and validates it. If public data changed, it
installs the dashboard dependencies, rebuilds `docs/`, and checks the export
in Chrome. It uploads the Pages artifact before pushing the verified database
to `main`, then deploys the artifact. A second workflow
(`.github/workflows/deploy.yml`) republishes whenever a site-shaping file lands
on `main`, so a local `./start.sh` push goes live the same way.

* Publishing requires **Settings → Pages → Source = "GitHub Actions"**. The
  built site is uploaded as an artifact, so the generated files (975 share
  stubs + the built app) never enter git — the repo is source + the database only.
* Default (Hong Kong time): **weekdays 08:05 plus a 10:35 catch-up; weekends
  09:05, 11:05, 13:05, 15:05, 18:05, 21:05 and 23:05**. These are requested
  slots. GitHub can delay scheduled events by hours. The workflow summary shows
  which slots had an automatic start within 30 minutes over the past seven days.
  A slot without a start in that window may have run later. Run
  `python3 scripts/check_refresh_schedule.py --audit` to check even if a run
  has not started. The workflow file stores the schedule in UTC on `main`.
* Runs in GitHub's cloud on **Hong Kong time** (the cron entries are converted
  from HK to UTC).
* For a time-sensitive update when the scheduled run is more than 30 minutes
  late, open **Actions → Scheduled data refresh → Run workflow** and select
  `main`. If the refresh pushed its database and Pages publication failed,
  run **Actions → Deploy site → Run workflow** on `main` to publish the
  committed database without scraping again.
* The commit is authored by "Hillen League Bot" (`actions@users.noreply.github.com`).
* If validation fails, the workflow aborts before committing — it will not push
  broken data.
* For an incomplete division detail page, the scraper refetches that page once.
  If the division still fails, it retains its last validated data and validates
  the combined database. A **Partial refresh** summary lists retained divisions.
  Errors in shared pages or failures without an identified division block
  publication. The summary includes request counts and disk cache hits by page
  type so changes to cache policy can be measured.
* Free-tier note: cloud runners use GitHub Actions minutes (public repos = free;
  private repos = a 2,000 min/month allowance). One run is a few minutes.

### Independent fallback for late or missed runs

The [fallback Worker](refresh-scheduler/worker.mjs) checks GitHub Actions 20 minutes
after each configured slot. It requests the same refresh on `main` if there is
no active or successful run created since that slot. GitHub labels the request
with the original UTC slot. GitHub still runs the scraper, checks the export,
and publishes to Pages. A complete GitHub Actions outage can delay both paths.

To activate the fallback, push the workflow changes to `main`, then deploy the
Worker with the [Cloudflare CLI](https://developers.cloudflare.com/cf/get-started/).
Give it a [fine-grained GitHub token](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event)
scoped to `hellovic/hillen-league` with **Actions: Read and write**. Put the token
in a private JSON file outside the repository under the key
`GITHUB_ACTIONS_TOKEN` and pass that file as a Worker secret.

```sh
cd refresh-scheduler
npm ci
npm run deploy -- --secrets-file /path/to/private/github-secrets.json
```

The first scheduled Worker invocation should log `skip` with the existing run
ID or `dispatch` with the fallback run ID. Keep the Worker cron times 20 minutes
after the corresponding GitHub slots when editing the schedule. Run
`node --test refresh-scheduler/worker.test.mjs` from the repository root to test
the fallback without dispatching a real workflow.

Prefer to keep it on your own machine instead? Run `./start.sh` via cron/launchd
(needs your Mac to be awake at the scheduled time).

## Data validation (`validate.py`)

Run after any scrape to verify the database:

| Check | What it verifies |
|---|---|
| Box-score sums | Per-team PTS totals equal official game scores (every completed game) |
| Quarter sums | Q1–OT totals equal final scores |
| Standings | Computed team records (`v_team_season_totals`) match the official 分組表 — a hard failure for the current season, a warning for earlier ones (the league stops maintaining a table once its season ends) |
| Forfeit games | All box rows are DNP (0:00); scores present |
| Scheduled / not-played games | NULL scores and no played statistics |
| DNP rule | Season stats count exactly the games with minutes > 0 |
| Scoring averages | `v_player_season_averages` per-game values equal totals / GP (guards against integer-division truncation) |
| Referential integrity | No orphan rows across games/players/teams/rosters |

Exits non-zero on any failure. Full recommended refresh flow:

```bash
python3 scraper.py --group 30      # scrape new data
python3 validate.py                # verify (must exit 0)
python3 server.py --export docs    # regenerate static site (runs the Vite build)
git add -- hillen_league.db CHANGELOG.md
git commit -m "update stats" && git push   # auto-deploys
```

## Cross-checking the deployed site against the source (`crosscheck.py`)

Verifies the **published dashboard** (https://hellovic.github.io/hillen-league/)
against the **source of truth** (https://www.hillen-sports.com/hillenyouth/).
For **every game, every player**, it randomly samples 10 per-player box-score
stats from the deployed `league-data.js` bundle and compares each value with the same stat parsed
live from the source `scores.php` page.

```bash
python3 crosscheck.py                   # deployed site vs LIVE source pages
python3 crosscheck.py --use-cache       # vs cached source snapshots (offline/fast)
python3 crosscheck.py --local-docs      # read the deployed bundle from ./docs instead
python3 crosscheck.py --sample 10 --seed 42   # tune sample size / RNG seed
python3 crosscheck.py --group 26        # restrict to one group
```

What it reports:

- Per group: player-rows compared, stats compared, stat + game mismatches
- Overall summary: games, rows, stats sampled, mismatches, presence issues
- A detail line for **every discrepancy**: event, group, player, field, and the
  deployed vs source values — including players missing on either side, final
  score differences, and source pages that failed to parse

Exit codes: `0` = all compared stats match, `1` = discrepancies found,
`2` = operational failure (network/parse) so the comparison is incomplete.
Sampling is seeded (default `42`) for reproducible runs; `--seed random` for a
fresh draw each run.

## Notes & caveats

- **Not-played games**: a game recorded with a 0-0 result (e.g. event 19126, GTG
  walkover; several s31 voids) is stored with `status = 'not_played'` and `NULL`
  scores — the site's standings don't count these at all, and they are excluded
  from all stats views. GTG therefore shows 0 GP.
- **Forfeit games**: a default-score result where nobody logged minutes (e.g.
  event 19954, Dreams Team 20-0 Blaze Phoenix) is stored with `status = 'forfeit'`.
  The official 分組表 counts it as a win for the higher-scoring team and 棄
  (forfeit) for the loser (Blaze: 0W 2L 1棄), and `v_team_season_totals` reproduces
  that: `GP = wins + losses + forfeits`.
- **Season-31 standings are frozen first-leg snapshots**: the site's s31 分組表
  pages were never updated after the first round of fixtures, even though most
  groups played second-leg (home/away) games afterwards. The `games` table
  contains the full schedule (e.g. s31 U9: 15 games), while `standings` records
  the official first-leg table (GP=4 per team) — so `v_team_season_totals`
  (recomputed from all games) will differ from the s31 `standings` for those
  groups. Cross-group U11 playoff games ("YOUTH GIRL U11 DIVISION 1/2") are
  recorded on the site but belong to no group; they are intentionally not scraped.
- **Did-not-play (DNP) rows**: box scores list bench players with `0:00` minutes.
  These rows are kept in `player_game_stats` (so game box scores stay complete,
  and are shown as "DNP" on the game page) but are **excluded from all player
  season stats and game logs** — a game counts toward a player's GP only if they
  actually played (minutes > 0). This matches the league's own statistics
  (e.g. 石文嫣's DNP game vs Pusion is not counted: GP 3 → 2).
- **SSL**: the site omits its intermediate certificate; the scraper downloads the
  GoDaddy G2 intermediate once into `cache/` to verify the chain (falls back to
  unverified for this read-only public data if that fails).
- **Leaderboards** (`stat_leaderboards`) are the site's own top-5 per category;
  full per-player season stats are derivable from `v_player_season_*`.
- Team `name` in `teams` is the latest scraped name; per-season naming differences
  (e.g. "YOUTH GIRL U13" vs "YOUTH GIRLS U13") are recorded via `groups` per scrape.

## Season 33 expansion and frontend performance (6 November 2026)

The expanded import uses exact division labels for standings and schedule validation, preserves source-named historical teams, and keys box rows by game/team/player so a source ID listed on both teams is retained. Such source ambiguities remain visible. The collapsed phone box score includes EFF and +/−.

Five-run controlled mobile medians (4× CPU, 1.6 Mbps, 150 ms latency): overview 1.77s → 1.45s, first-visit transfer 258.1 KB → 198.5 KB, search response 222ms → 157ms. These laboratory measurements exclude analytics and predate the final CSS column update; they are not production field measurements. Total export storage grows because compatibility files are retained.

Scraper memory retains at most 32 HTML pages, reusing evicted pages from disk without duplicate HTTP requests. Leaderboard rank-only changes are persisted without invalidating unchanged team metrics. Expanded two-hour refresh replay required 137 source requests; its approximately 178s network-time estimate is not a measured expanded GitHub run. Freshness limits and request cadence are unchanged.
