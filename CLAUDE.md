# Summer is Coming (SIC) 2027

Fantasy IPL league for 11 friends, rebuilt from the 2026 Streamlit app (`../../Summer-2026/ipl-2026-fantasy`).
League talk stays in WhatsApp; this is the site and the scoring behind it. The plan and decisions are in the
Claude Doc "Summer is Coming 2027: Audit & Rebuild Plan" (https://claude.ai/artifact/PW6KTdV5sqhWExznkk7zCj).
Owner: Firnaz ("Firi" in the league), who is also the admin.

## Where things stand (December 2026)

Done and committed: engine, Supabase schema + full history import (2018-2026), every page of the old app
(and more), Google sign-in, Submit Team, Submit Trade, the admin page, the 2027 scoring job, fixture and
draft loaders. Deployed in December 2026 (see Next steps).

**Checked for real (December 2026):** `npm run build` passes; Google sign-in works end to end (the Google
provider had to be switched on in Supabase); `scripts/load_fixtures.py` on IPL 2026 (`--dry-run`) finds all 74
matches and puts every one in the same week as the 2026 history; `jobs/ingest.py --dry-run` reports idle.

Supabase migrations: the user has run 001-012 (005, then 004 again, then 006; 007 `players.image`; 008 `player_match_points.unsplit`;
009 `propose_new_player` and `matches.result/venue/score1/score2`, filled for 2019-2026 by `scripts/backfill_match_info.py`;
only 2025 match 58, the abandoned game ESPN's fixtures page no longer lists, has no result line). The league uses a draft, not an
auction: `season_players.drafted`, squad value `'draft'`, `scripts/load_draft.py`. Say "draft", never "auction".

## Next steps, in order

1. Practice season: built (`scripts/practice_season.py`, season 2099, `--reset` / `--delete`). Week 1 replays
   2026 week 1 (bench subs and owner totals match 2026 exactly); weeks 2-3 open. The user is trying lineup,
   trade, approval and undo-sub on the real site. Delete it before loading the real 2027 season.
2. Deployed (December 2026). Site: https://summer-is-coming.vercel.app (no year: the same site every
   season, opening on the newest; Vercel project `summer-is-coming-2027`, root directory `web`). Every push to
   `main` that changes `web/` redeploys it; other pushes skip the build. summer-is-coming-2027.vercel.app and
   sic-2027.vercel.app redirect to it. Supabase Auth has the new address as its Site URL and redirect URL, and
   the job's `SITE_URL` points at it. Job: Cloud Run job `sic-ingest` + schedule `sic-ingest-schedule`
   (us-central1, project cricinfo-273202), schedule **paused** until the season. Run once by hand: worked,
   and the site refresh works. Google sign-in works on the live site.
3. UI polish pass: done (light theme, December 2026). The signed-in pages (lineup picker, trade form, admin)
   were styled but only checked in code, not on screen.
4. Around February 2027: load fixtures and the draft (`jobs/README.md`, "Before the season").

## Layout

- `sic_engine/`: pure Python 3.11+, no dependencies. Scoring (`scoring.py`), owner points (`standings.py`),
  bench subs (`subs.py`, ported from 2026), the job's pure steps (`ingest.py`), history and sheets import.
- `config/rules_2027.toml`: scoring and lineup rules (same as 2026).
- `supabase/migrations/`: run in order in the Supabase SQL Editor. All are safe to re-run.
- `scripts/`: Mac-side tools (exports, history import, fixture and draft loaders). They read `.env`.
- `jobs/`: the scoring job (`ingest.py`) and shared REST/ESPN helpers (`common.py`); `Dockerfile` at the root.
- `web/`: Next.js 16 App Router site. See `web/README.md` for pages and the sign-in setup.
- `data/`: exports, raw ESPN pages and import previews. Gitignored on purpose (league data); recreate with scripts.

## How it works (decisions already made with the user)

- **Database is the source of truth for rules.** Owners change things only through database functions
  (migration 004: `submit_lineup`, `propose_trade`, `approve_trade`, `undo_sub`, ...), which check who is
  calling. Direct lineup writes are revoked. Owner emails are hidden from public reads.
- **Website uses plain `fetch`, no Supabase SDK.** Public pages read with the publishable key and are cached
  (tag `sic`, 5 minutes). Sign-in is Supabase Auth's PKCE flow in `web/lib/auth.ts`, with tokens in httpOnly
  cookies; `web/proxy.ts` refreshes them on `/me`, `/admin` and `/api/me` only. Owner pages fetch fresh. Server actions
  call `updateTag("sic")`; the job calls `/api/revalidate`.
- **Weeks** run Saturday to Friday on Indian dates; the playoffs are their own week; a last league week of
  fewer than 5 matches joins the week before (2026's Sat-Mon stub went into week 8); each week locks at its
  first match. An owner who misses a lock keeps last week's lineup (traded-in players take traded-out slots).
- **Trades** need admin approval. An owner can type in a player the site doesn't list (`propose_new_player`,
  migration 009): a player known from another season keeps his ESPN id, anyone else gets an `x-` placeholder the
  job links by name; the admin page flags these so the spelling can be checked. From the unsold pool, the outgoing player returns to the pool; for an
  injury replacement he leaves the league.
- **Bench subs** are applied automatically by the job once all of a week's matches are in; the admin can undo
  one (`sub_overrides`) and the job tries the next valid bench player.
- **Scoring data** comes from ESPNcricinfo's page JSON (`__NEXT_DATA__`) through ScraperAPI. Player ids are
  ESPN `objectId`s. Players not yet on ESPN get placeholder ids (`x-<name>`); the job swaps in the real id
  the first time they play.
- **History** is stored as scored at the time (rules changed between seasons), never rescored. Full season pages:
  2019-2026 (`scripts/import_history.py` for 2023-2026 from the old apps; `scripts/import_old_seasons.py` for
  2019-2022 from the league's old Google Sheets, downloaded to `data/old_sheets/<year>.xlsx`). 2018 has only its
  final table and race (`past_standings`). 2022 has full scorecards (`~/Documents/CT/Scorecards`). 2019-2021 have
  points for owned players only, stored as `unsplit` totals (`seasons.rules.player_points = "owned"`): captain x2,
  subs/reserves half in those years. 2019: owner match points come from the sheet's by-match table and the
  per-owner breakdown (`lines`) is empty, because the sheet doesn't mark that week's four half-point reserves.
  2022 has the sheet's "Gamble" column as point adjustments. Every imported season reproduces its final table.
- **Draft prices** (Stats page): 2023-2026. 2023-2025 came from the old apps' buckets (`summer-is-coming-<year>`,
  saved to `data/sheets/<year>_price_list/`) and were loaded with `scripts/load_old_prices.py` (season_players only).
  Trades and Unsold pages exist for seasons with an unsold pool on record (2024 on); 2023 has prices only.
- **Owner pages** (`web/lib/career.ts`, `web/components/career.tsx`): trophy cabinet, career strip, finish-by-season
  chart, personal records (marked when a league record) and badges, over 2018 (final table and running totals)
  plus every season with match data. The practice season (`seasons.notes = 'practice'`) never counts.
- **Nav links keep the season** in the address (`/2024/...`); pages a season lacks fall back to the current one.
- **Player photos** are ESPN headshot paths in `players.image`, shown through ESPN's image server
  (`photoUrl` in `web/lib/format.ts`); initials when missing. `scripts/load_player_images.py <series URL>`
  fills a season from its squad pages (~11 ScraperAPI requests); the scoring job adds new players' photos.
- **Times** are shown in IST (`istTime` in `web/lib/format.ts`), e.g. lineup locks.
- **Match page** is one scorecard table like the 2026 app's (`web/components/Scorecard.tsx`): every player's batting,
  bowling and SIC points on one row in his owner's colour, owner chips to pick out one owner's players, prev/next
  and a jump list. The job stores ESPN's result line, venue and scores (`match_summary` in the ESPN adapter).
- **Signed-in owners on public pages** (`web/lib/viewer.ts`): pages stay cached and the same for everyone. Sign-in sets a
  readable cookie `sic_who` (handle, admin flag); a script in `<head>` turns it into CSS that picks out elements marked
  `data-owner` (home row with a "You" tag, race line, squad pinned first, points-table rows, scorecard chip). Cosmetic only.
  `/api/me` (never cached) gives the next lineup deadline, today's players and the admin's to-dos to the home "Your season"
  card (`YourSeason.tsx`) and the deadline banner on other pages (`Viewer.tsx`: owners from 72h before the lock, admin for
  waiting trades and, on the last day, missing lineups). The admin switches between their own view and the admin view
  (no highlights, admin card) with cookie `sic_view`; admin view is the default. The Points nav link opens on your own line.
  The card also shows personal-best alerts; beside the table (owner view) go a rival panel and "points that got away" (bench points and captain picks, also a league table on the Points page
  from 2022; multipliers read from each season's scores). Personal bests: best match, best week, longest run at the top,
  against the owner's earlier seasons. All worked out for every owner in `web/lib/yours.ts` on the server, so the page stays cached;
  the chosen rival and dismissed alerts are kept in the browser (localStorage `sic-rival-<year>`, `sic-pb-seen`).
- **Admin tools** (migration 010, admin page): add a player to the unsold pool (known player keeps his ESPN id, else an `x-`
  placeholder), take one out or put him back, edit team/role/overseas/price, add or remove points corrections.
- **Team logos** (migration 011), new in 2027: seasons before 2027 never show one (`FIRST_LOGO_SEASON`). `season_owners.logo`
  is a path in the public Storage bucket `team-logos`; a season without one shows the owner's latest earlier logo from 2027 on
  (`getTeamLogo` in `web/lib/data.ts`). League crests are SVGs drawn in code (`scripts/make_crests.py` -> `assets/crests/`,
  uploaded and assigned to each 2027+ season's team of that name by `scripts/load_crests.py`, run after each draft load;
  it never replaces an owner's upload). A new team name needs a new emblem in make_crests.py,
  or the owner uploads one. Owners upload on My team (`LogoForm.tsx`: squared to 256px in the browser; the server action
  uploads with the owner's token into `uploads/<season>/<handle>/`, which storage policies restrict to their own folder).
- **Retentions page** (`/retentions`, `web/lib/retentions.ts`): next season's retention options from the latest real season with
  draft rounds (`season_players.draft_owner` / `draft_round`, migration 012, loaded from the draft-day workbook's "Team wise" sheet by
  `scripts/load_draft_order.py`, which also marks that draft's retentions and RTMs). Only the end-of-season squad: per owner and round,
  whoever held that slot after trades (followed through `trades` in order), plus any player who went out injured unless he ended
  in another squad, so no player is an option for two owners. Price = base price (retained: listed price - 3; RTM: list price;
  late signing: price of the player he replaced) + 3. Retained in both of the last two drafts = "RTM only". 2026 draft order: `../../Summer-2026/Summer is coming - IPL 2026 - Draft day.xlsx`.
- **"Now" for squads and owners** is the week of the latest finished match (`settledWeek` in `web/lib/views.ts`),
  never the latest week with any lineup: an open week's early lineups would hide everyone else's players.

## Running tests

```bash
python3 -m pytest          # 79 pass; the 2026 replay tests use ../../Summer-2026, data/sheets and data/raw
```

19 more in `tests/test_db_actions.py` need a local Postgres with `tests/db_stub.sql`, migrations 001-005
and the history import loaded, and `SIC_TEST_PSQL` set to a psql command for it (see that file's docstring).

Known differences the tests expect (don't "fix" them):
- Raghu Sharma, match 1529290: the 2026 app missed a 10-point caught-and-bowled ("RS Sharma"); ESPN gets it right.
- Mabbu, 2026 week 2: the 2026 admin made a different bench sub than the rule gives.
- 3 of 140 trades name a player who isn't in that week's squad: typos in the old sheets.
- The 2026 `settings.py` retention lists carry a stale "TODO: 2025 values" comment; they are the real 2026 picks.

## Conventions

- Never print, log or paste the contents of `.env`, `web/.env.local`, or the service-account key in
  `../../Summer-2026/ipl-2026-fantasy/credentials/`. Scripts read keys themselves.
- Commit only when the user asks. Keep `data/` and secrets out of git.
- Owner colours (`web/lib/format.ts`) always appear next to the owner's name; colour alone never carries
  identity. Look (December 2026 polish): "day game at the ground", light only. Tokens at the top of
  `web/app/globals.css`: outfield green (`--field`) for actions and the current page, trophy gold only for
  winning (leader's row, Champion badge, week wins, trophies on honours and owner pages): `--sun` fills,
  `--sun-deep` lines and icons, `--sun-ink` text. Never gold buttons, tabs, links or headers; narrowed Archivo for headlines and numbers, Instrument Sans for text.
  The home hero's mowing stripes are the one bold element. Motion: one entrance moment per page (home table,
  race lines drawing in, owner chart and badges, honours counts and medals), "since your last visit" on the home
  table (localStorage `sic-seen-<year>`), match pages slide in by direction, lineup-picker feedback. Short (0.2-0.6s),
  never leaves content hidden if it fails (`Reveal`, `CountUp` fall back after 4s), all off with reduced motion. Keep text contrast at 4.5:1 or better.
- Write for the user: plain, concrete, short. He reads results, not process.
