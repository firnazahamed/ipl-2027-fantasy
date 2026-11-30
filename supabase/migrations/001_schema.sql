-- Summer is Coming: database schema, v1 (Phase 1).
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run once on
-- an empty project. Later changes go in 002_..., 003_... files.
--
-- Access model
--   * Everyone (anon, the public link) can READ every league table.
--   * Owners sign in; an owner can only change their own lineup, and only
--     before that week's lock. (Trades and lineup validation arrive in Phase 2.)
--   * The scoring job and the history import use the secret key, which
--     bypasses row-level security.

-- ── People and seasons ───────────────────────────────────────────────────────

create table owners (
  handle            text primary key,             -- 'Srini', 'Firi', ... as used since 2018
  full_name         text,
  auth_user_id      uuid unique references auth.users (id) on delete set null,
  is_commissioner   boolean not null default false,
  created_at        timestamptz not null default now()
);

create table seasons (
  year              smallint primary key,
  competition       text not null default 'IPL',
  status            text not null default 'setup' check (status in ('setup', 'live', 'complete')),
  rules             jsonb not null default '{}',  -- scoring + lineup rules in force that season
  notes             text
);

create table season_owners (
  season            smallint references seasons (year) on delete cascade,
  owner             text references owners (handle) on update cascade,
  team_name         text not null,
  primary key (season, owner)
);

-- ── Players ──────────────────────────────────────────────────────────────────

create table players (
  id                text primary key,             -- ESPNcricinfo objectId (same as 2026 Player_id)
  name              text not null,
  updated_at        timestamptz not null default now()
);

create table season_players (
  season            smallint references seasons (year) on delete cascade,
  player_id         text references players (id),
  ipl_team          text,
  role              text check (role in ('BAT', 'BOWL', 'AR', 'WK')),
  overseas          boolean,
  price             numeric,
  primary key (season, player_id)
);

-- ── Fixtures ─────────────────────────────────────────────────────────────────

create table weeks (
  season            smallint references seasons (year) on delete cascade,
  week_no           smallint,
  label             text,
  lock_at           timestamptz,                  -- first ball of the week's first match
  primary key (season, week_no)
);

create table matches (
  id                text primary key,             -- ESPNcricinfo match objectId
  season            smallint not null,
  match_no          smallint,
  week_no           smallint,
  starts_at         timestamptz,
  team1             text,                         -- side batting first once known
  team2             text,
  venue             text,
  status            text not null default 'scheduled'
                    check (status in ('scheduled', 'live', 'complete', 'abandoned')),
  winner_team_no    smallint check (winner_team_no in (1, 2)),
  player_of_match   text references players (id),
  scored_at         timestamptz,
  foreign key (season, week_no) references weeks (season, week_no)
);
create index on matches (season, week_no);

-- ── Points ───────────────────────────────────────────────────────────────────

create table player_match_points (
  match_id          text references matches (id) on delete cascade,
  player_id         text references players (id),
  team_no           smallint,
  batting           integer not null default 0,
  bowling           integer not null default 0,
  fielding          integer not null default 0,
  bonus             integer not null default 0,
  total             integer generated always as (batting + bowling + fielding + bonus) stored,
  breakdown         jsonb,
  primary key (match_id, player_id)
);
create index on player_match_points (player_id);

create table lineups (
  season            smallint,
  week_no           smallint,
  owner             text references owners (handle) on update cascade,
  player_id         text references players (id),
  slot              text not null check (slot in ('C', 'VC', 'XI', 'SUB', 'BENCH')),
  position          smallint not null,            -- order within the sheet column, 0-based
  updated_at        timestamptz not null default now(),
  primary key (season, week_no, owner, player_id),
  foreign key (season, week_no) references weeks (season, week_no)
);

-- Owner points per match: written by the scoring job (2027) or imported (history).
create table owner_match_points (
  match_id          text references matches (id) on delete cascade,
  owner             text references owners (handle) on update cascade,
  points            integer not null,
  lines             jsonb,                        -- per-player detail when available
  primary key (match_id, owner)
);

create table point_adjustments (
  id                bigint generated always as identity primary key,
  season            smallint not null references seasons (year),
  owner             text not null references owners (handle) on update cascade,
  match_id          text references matches (id),
  delta             integer not null,
  reason            text not null,
  created_by        uuid references auth.users (id),
  created_at        timestamptz not null default now()
);

-- ── Trades (structure now; owner actions arrive in Phase 2) ──────────────────

create table trades (
  id                bigint generated always as identity primary key,
  season            smallint not null references seasons (year),
  week_no           smallint,
  proposer          text not null references owners (handle) on update cascade,
  counterparty      text references owners (handle) on update cascade,  -- null = unsold pickup
  status            text not null default 'proposed'
                    check (status in ('proposed', 'accepted', 'declined', 'vetoed', 'completed', 'cancelled')),
  note              text,
  created_at        timestamptz not null default now(),
  decided_at        timestamptz
);

create table trade_items (
  trade_id          bigint references trades (id) on delete cascade,
  player_id         text references players (id),
  from_owner        text references owners (handle) on update cascade,  -- null = from unsold pool
  to_owner          text references owners (handle) on update cascade,
  primary key (trade_id, player_id)
);

-- ── History and operations ───────────────────────────────────────────────────

create table honours (
  season            smallint,
  competition       text,                         -- 'IPL' or 'WC'
  place             smallint check (place between 1 and 3),
  owner             text references owners (handle) on update cascade,
  primary key (season, competition, place)
);

create table ingest_runs (
  id                bigint generated always as identity primary key,
  started_at        timestamptz not null default now(),
  finished_at       timestamptz,
  status            text,
  matches_scored    integer,
  detail            jsonb
);

-- ── Views ────────────────────────────────────────────────────────────────────

create view standings with (security_invoker = true) as
with pts as (
  select m.season, omp.owner, sum(omp.points) as points
  from owner_match_points omp join matches m on m.id = omp.match_id
  group by 1, 2
), adj as (
  select season, owner, sum(delta) as points from point_adjustments group by 1, 2
)
select so.season, so.owner, so.team_name,
       coalesce(p.points, 0) + coalesce(a.points, 0) as points,
       rank() over (partition by so.season
                    order by coalesce(p.points, 0) + coalesce(a.points, 0) desc) as rank
from season_owners so
left join pts p on p.season = so.season and p.owner = so.owner
left join adj a on a.season = so.season and a.owner = so.owner;

-- ── Row-level security ───────────────────────────────────────────────────────

create function current_owner() returns text
  language sql stable security definer set search_path = public
  as $$ select handle from owners where auth_user_id = auth.uid() $$;

create function is_commissioner() returns boolean
  language sql stable security definer set search_path = public
  as $$ select coalesce((select is_commissioner from owners where auth_user_id = auth.uid()), false) $$;

do $$
declare t text;
begin
  foreach t in array array['owners', 'seasons', 'season_owners', 'players', 'season_players', 'weeks',
                           'matches', 'player_match_points', 'lineups', 'owner_match_points',
                           'point_adjustments', 'trades', 'trade_items', 'honours'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "public read" on %I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

alter table ingest_runs enable row level security;   -- no policies: job only

-- Owners edit their own lineup until the week locks; the commissioner can always.
create policy "own lineup before lock" on lineups for all to authenticated
  using (
    is_commissioner()
    or (owner = current_owner()
        and exists (select 1 from weeks w join seasons s on s.year = w.season
                    where w.season = lineups.season and w.week_no = lineups.week_no
                      and s.status <> 'complete'
                      and (w.lock_at is null or w.lock_at > now())))
  )
  with check (
    is_commissioner()
    or (owner = current_owner()
        and exists (select 1 from weeks w join seasons s on s.year = w.season
                    where w.season = lineups.season and w.week_no = lineups.week_no
                      and s.status <> 'complete'
                      and (w.lock_at is null or w.lock_at > now())))
  );

-- The commissioner manages corrections.
create policy "commissioner adjusts" on point_adjustments for all to authenticated
  using (is_commissioner()) with check (is_commissioner());
