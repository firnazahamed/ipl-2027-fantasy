# Summer is Coming 2027

The rebuild of the SIC fantasy cricket app. Plan: "Summer is Coming 2027: Audit & Rebuild Plan" doc.

This repo holds the **scoring and standings engine** (pure Python, no dependencies), the **Supabase schema and history import**, the **website** (`web/`, Next.js; see `web/README.md`) and the **2027 scoring job** (`jobs/`, Cloud Run; see `jobs/README.md`).

```
config/            scoring + lineup rules as TOML (rules_2027 = rules_2026, unchanged)
sic_engine/
  models.py        source-independent match, lineup and points shapes
  scoring.py       fantasy points per player per match (ported from get_scorecard.py)
  standings.py     owner points: captain 1.5x, VC 1.2x (rounded up), subs 0.5x
  history.py       builds database rows for 2023-2026 from the old season folders
  sheets.py        trades, unsold pools, prices, retentions/RTM, 2019-2025 player history, 2018-2022 tables
  ingest.py        the scoring job's pure steps: scorecard rows, weeks from fixtures, owner points
  subs.py          bench substitutions (ported from the 2026 app)
  adapters/
    legacy_2026.py reads the 2026 app's CSVs: regression test
    espn_json.py   reads ESPNcricinfo's structured scorecard data (live source)
supabase/migrations/
  001_schema.sql   tables, standings view, row-level security
  002_grants.sql   table access for Supabase's API roles
  003_sheets.sql   what the old apps kept in Google Sheets
  004_owner_actions.sql  sign-in link, squads by week, submit lineup, trades with approval, sub undo
  005_rename_admin.sql   renames "commissioner" to "admin" in a database that already ran 001-004
scripts/
  rescore_2026.py      rescore 2026 and compare with the old app (no deps)
  fetch_espn_sample.py save ESPN scorecard data for 2026 matches (adapter check)
  export_sheets.py     export the league's Google Sheets to data/sheets/ (read-only)
  export_past_seasons.py  download 2018-2025 final tables to data/past_seasons/
  import_history.py    load everything into Supabase and verify the final tables
  probe_cricketdata.py check what CricketData.org's free plan returns (optional)
  load_fixtures.py     a season's matches and weeks from ESPNcricinfo (lock = first match of the week)
  load_auction.py      squads, prices, retentions/RTM, unsold pool and owner emails from CSVs
jobs/
  ingest.py        the 2027 scoring job (Cloud Run), common.py shared REST + ESPN helpers
tests/             unit tests per rule + the 2026 regression gate
web/               the website (Next.js on Vercel): public pages, Google sign-in, lineups, trades, admin
Dockerfile         the scoring job's image (copies sic_engine, config, jobs only)
data/              local exports and import previews (gitignored; recreate with the scripts)
```

## Run

Needs Python 3.11 or newer (for `tomllib`); the Cloud Run image will use 3.12.

```bash
python3 scripts/rescore_2026.py            # expects ../../Summer-2026/ipl-2026-fantasy
pip install pytest && python3 -m pytest    # 71 tests; 19 more need a local Postgres (tests/test_db_actions.py)
```

## Phase 0 status

| Item | Status |
| --- | --- |
| Scoring engine extracted, rules in config | Done |
| Regression gate: all 74 matches and 1,767 player scores rescored, matching 2026 exactly; final table reproduced (Srini 11,643) | Passing |
| Captain/VC multiplier applies to the owner's own captain only (2026 matched any owner's captain) | Fixed; no 2026 points changed |
| New repo with no secrets in code; `.gitignore` blocks keys | Done; run the git commands below |
| **Rotate the ScraperAPI key** (old one is in the 2026 git history) | **You**: ScraperAPI dashboard, then delete the old secret version in Secret Manager |
| Delete the old `ipl-daily-update` Cloud Scheduler job (keeps us within 3 free jobs) | **You**, or ask Claude once gcloud access is set up |
| CricketData.org free plan returns full scorecards? | **You**: sign up, then `scripts/probe_cricketdata.py` |

### Known 2026 data quirk

Match 1529290: a caught-and-bowled credited to "RS Sharma" could not be matched (Rohit vs Raghu Sharma), so Raghu Sharma missed 10 fielding points in 2026. He was in no owner's lineup that week, so no owner's points changed. From 2027, structured API data gives fielder IDs, and any unmatched fielder is flagged for the admin.

## Phase 1: database

1. Supabase > SQL Editor > New query: paste each of `supabase/migrations/001_schema.sql`, `002_grants.sql`,
   `003_sheets.sql`, `004_owner_actions.sql` and `005_rename_admin.sql` in turn, and Run. All are safe to run again.
2. `python3 scripts/export_sheets.py` and `python3 scripts/export_past_seasons.py` (need `pip install gspread`
   and the 2026 app's service-account key in place).
3. `python3 scripts/import_history.py --dry-run`, then `python3 scripts/import_history.py`.

The import brings in 2023-2026 as scored at the time (rules changed between seasons):
296 matches, 7,043 player scores, 5,820 lineup rows, 7 penalties and the 2018-2026 honour board.
From the sheets: 138 trades (2024-2026), unsold pools and prices, 2026 retentions and RTM, and points and owners
per season back to 2019. From the old honour board's storage: 2018-2022 final tables and running totals.
It reproduces every final table, and checks the live database's standings view against them.
