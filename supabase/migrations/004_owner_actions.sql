-- Summer is Coming: what signed-in owners and the admin can do (Phase 2).
-- Paste into SQL Editor > New query, then Run. Safe to run more than once.
--
--   * owners.email: the Google account each owner signs in with. On first sign-in the
--     site calls claim_owner(), which links that account to the owner with that email.
--   * squad_players: who owns whom, week by week. The auction fills week 1; approved
--     trades close one row and open another. A week's lineup must come from that week's squad.
--   * submit_lineup(): an owner's XI, captain and vice-captain for a week, checked against
--     the season's lineup rules, before the week locks (first match of the week).
--   * Trades: an owner proposes, the admin approves or declines. Approval moves the
--     players, updates the unsold pool, and fixes any lineup already sent for that week.
--   * Bench subs: the scoring job applies them; the admin can undo or restore one.
--
-- Every change goes through these functions, which check who is calling. Direct writes
-- to lineups by owners are switched off.

-- ── Seasons: where the scoring job finds the matches ─────────────────────────

alter table seasons add column if not exists espn_series_id text;   -- e.g. '1510719' for IPL 2026

-- ── Owners and sign-in ───────────────────────────────────────────────────────

alter table owners add column if not exists email text;
create unique index if not exists owners_email_key on owners (lower(email));

-- Emails and account links stay private: the public link can read the other columns only.
revoke select on owners from anon, authenticated;
grant select (handle, full_name, is_admin, created_at) on owners to anon, authenticated;

-- The admin's view of who has signed in.
create or replace function owner_accounts()
  returns table (handle text, email text, signed_in boolean)
  language plpgsql stable security definer set search_path = public
as $$
begin
  if not is_admin() then
    raise exception 'Only the admin can see owner accounts.';
  end if;
  return query select o.handle, o.email, o.auth_user_id is not null from owners o order by o.handle;
end $$;

create or replace function claim_owner() returns text
  language plpgsql security definer set search_path = public
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_handle text;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  select handle into v_handle from owners where auth_user_id = auth.uid();
  if v_handle is not null then
    return v_handle;
  end if;
  update owners set auth_user_id = auth.uid()
   where lower(email) = v_email and v_email <> '' and auth_user_id is null
  returning handle into v_handle;
  return v_handle;   -- null: this Google account isn't one of the league's
end $$;

-- ── Squads by week ───────────────────────────────────────────────────────────

create table if not exists squad_players (
  season      smallint not null references seasons (year) on delete cascade,
  owner       text not null references owners (handle) on update cascade,
  player_id   text not null references players (id),
  from_week   smallint not null default 1,
  to_week     smallint,                       -- null: still in the squad
  how         text not null default 'auction'
              check (how in ('auction', 'retained', 'rtm', 'unsold', 'injury', 'swap', 'admin')),
  trade_id    bigint references trades (id),
  primary key (season, player_id, from_week),
  check (to_week is null or to_week >= from_week)
);
create index if not exists squad_players_owner on squad_players (season, owner);

create or replace function squad(p_season int, p_owner text, p_week int) returns table (player_id text)
  language sql stable security definer set search_path = public
as $$
  select sp.player_id from squad_players sp
   where sp.season = p_season and sp.owner = p_owner
     and sp.from_week <= p_week and (sp.to_week is null or sp.to_week >= p_week)
$$;

create or replace function owner_of(p_season int, p_player text, p_week int) returns text
  language sql stable security definer set search_path = public
as $$
  select owner from squad_players
   where season = p_season and player_id = p_player
     and from_week <= p_week and (to_week is null or to_week >= p_week)
   limit 1
$$;

-- ── Week state ───────────────────────────────────────────────────────────────

create or replace function week_open(p_season int, p_week int) returns boolean
  language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from weeks w join seasons s on s.year = w.season
     where w.season = p_season and w.week_no = p_week and s.status <> 'complete'
       and (w.lock_at is null or w.lock_at > now()))
$$;

-- The rule value for this season, falling back to the 2026/2027 defaults.
create or replace function lineup_rule(p_season int, p_key text, p_default int) returns int
  language sql stable security definer set search_path = public
as $$
  select coalesce((select (rules -> 'lineup' ->> p_key)::int from seasons where year = p_season), p_default)
$$;

-- ── Submit a lineup ──────────────────────────────────────────────────────────

-- p_xi: the 11 player ids, captain first and vice-captain second. Everyone else in the
-- week's squad goes on the bench. The admin may pass p_owner to submit for someone.
create or replace function submit_lineup(p_season int, p_week int, p_xi text[], p_owner text default null)
  returns jsonb
  language plpgsql security definer set search_path = public
as $$
declare
  v_owner text := coalesce(p_owner, current_owner());
  v_squad text[];
  v_bench text[];
  v_bad text[];
  v_bat int; v_bowl int; v_wk int; v_os int;
  v_xi_size int := lineup_rule(p_season, 'xi_size', 11);
  i int;
begin
  if v_owner is null then
    raise exception 'Only league owners can submit a lineup.';
  end if;
  if v_owner <> coalesce(current_owner(), '') and not is_admin() then
    raise exception 'You can only submit your own lineup.';
  end if;
  if not week_open(p_season, p_week) and not is_admin() then
    raise exception 'Week % is locked.', p_week;
  end if;
  if coalesce(array_length(p_xi, 1), 0) <> v_xi_size then
    raise exception 'Pick exactly % players (you picked %).', v_xi_size, coalesce(array_length(p_xi, 1), 0);
  end if;
  if (select count(distinct x) from unnest(p_xi) x) <> v_xi_size then
    raise exception 'A player is picked twice.';
  end if;

  select array_agg(q.player_id) into v_squad from squad(p_season, v_owner, p_week) q;
  select array_agg(x) into v_bad from unnest(p_xi) x where not x = any (coalesce(v_squad, '{}'));
  if v_bad is not null then
    raise exception 'Not in your week % squad: %', p_week,
      (select string_agg(coalesce(p.name, b), ', ') from unnest(v_bad) b left join players p on p.id = b);
  end if;

  select count(*) filter (where sp.role in ('BAT', 'WK', 'AR')),
         count(*) filter (where sp.role in ('BOWL', 'AR')),
         count(*) filter (where sp.role = 'WK'),
         count(*) filter (where sp.overseas)
    into v_bat, v_bowl, v_wk, v_os
    from unnest(p_xi) x left join season_players sp on sp.season = p_season and sp.player_id = x;
  if v_bat < lineup_rule(p_season, 'min_batters', 6) then
    raise exception 'Need at least % who can bat (you have %).', lineup_rule(p_season, 'min_batters', 6), v_bat;
  end if;
  if v_bowl < lineup_rule(p_season, 'min_bowlers', 5) then
    raise exception 'Need at least % who can bowl (you have %).', lineup_rule(p_season, 'min_bowlers', 5), v_bowl;
  end if;
  if v_wk < lineup_rule(p_season, 'min_wicketkeepers', 1) then
    raise exception 'Need a wicketkeeper in the XI.';
  end if;
  if v_os > lineup_rule(p_season, 'max_overseas', 4) then
    raise exception 'At most % overseas players (you have %).', lineup_rule(p_season, 'max_overseas', 4), v_os;
  end if;

  select array_agg(s order by s) into v_bench from unnest(v_squad) s where not s = any (p_xi);

  delete from lineups where season = p_season and week_no = p_week and owner = v_owner;
  for i in 1 .. v_xi_size loop
    insert into lineups (season, week_no, owner, player_id, slot, position)
    values (p_season, p_week, v_owner, p_xi[i], case i when 1 then 'C' when 2 then 'VC' else 'XI' end, i - 1);
  end loop;
  for i in 1 .. coalesce(array_length(v_bench, 1), 0) loop
    insert into lineups (season, week_no, owner, player_id, slot, position)
    values (p_season, p_week, v_owner, v_bench[i], 'BENCH', 14 + i);
  end loop;

  return jsonb_build_object('owner', v_owner, 'week', p_week, 'captain', p_xi[1], 'vice_captain', p_xi[2],
                            'bench', to_jsonb(coalesce(v_bench, '{}')),
                            'checks', jsonb_build_object('bat', v_bat, 'bowl', v_bowl, 'wk', v_wk, 'overseas', v_os));
end $$;

-- ── Trades ───────────────────────────────────────────────────────────────────

alter table trades add column if not exists decided_by text references owners (handle) on update cascade;
alter table trades add column if not exists decision_note text;

create or replace function propose_trade(p_season int, p_week int, p_out text, p_in text,
                                         p_kind text default 'unsold', p_note text default null)
  returns bigint
  language plpgsql security definer set search_path = public
as $$
declare
  v_owner text := current_owner();
  v_id bigint;
begin
  if v_owner is null then
    raise exception 'Only league owners can propose a trade.';
  end if;
  if p_kind not in ('unsold', 'injury') then
    raise exception 'Trade type must be unsold or injury.';
  end if;
  if not week_open(p_season, p_week) then
    raise exception 'Week % is locked; pick a later week.', p_week;
  end if;
  if not p_out = any (array(select q.player_id from squad(p_season, v_owner, p_week) q)) then
    raise exception 'That player is not in your week % squad.', p_week;
  end if;
  if owner_of(p_season, p_in, p_week) is not null then
    raise exception 'That player is in %''s squad.', owner_of(p_season, p_in, p_week);
  end if;
  if p_kind = 'unsold' and not exists (select 1 from season_players
       where season = p_season and player_id = p_in and in_unsold_pool) then
    raise exception 'That player is not in the unsold pool. Use an injury replacement, or ask the admin.';
  end if;
  if not exists (select 1 from players where id = p_in) then
    raise exception 'Unknown player.';
  end if;
  if exists (select 1 from trades t join trade_items i on i.trade_id = t.id
              where t.season = p_season and t.status = 'proposed' and i.player_id in (p_in, p_out)) then
    raise exception 'One of these players is already in a trade waiting for approval.';
  end if;

  insert into trades (season, week_no, proposer, status, kind, note)
  values (p_season, p_week, v_owner, 'proposed', p_kind, p_note) returning id into v_id;
  insert into trade_items (trade_id, player_id, from_owner, to_owner) values
    (v_id, p_in, null, v_owner), (v_id, p_out, v_owner, null);
  return v_id;
end $$;

create or replace function cancel_trade(p_trade bigint) returns void
  language plpgsql security definer set search_path = public
as $$
begin
  update trades set status = 'cancelled', decided_at = now(), decided_by = current_owner()
   where id = p_trade and status = 'proposed' and (proposer = current_owner() or is_admin());
  if not found then
    raise exception 'Only a pending trade of yours can be cancelled.';
  end if;
end $$;

create or replace function decline_trade(p_trade bigint, p_note text default null) returns void
  language plpgsql security definer set search_path = public
as $$
begin
  if not is_admin() then
    raise exception 'Only the admin decides trades.';
  end if;
  update trades set status = 'declined', decided_at = now(), decided_by = current_owner(), decision_note = p_note
   where id = p_trade and status = 'proposed';
  if not found then
    raise exception 'That trade is not waiting for a decision.';
  end if;
end $$;

-- p_week: move the trade to a later week (needed if its week locked while it waited).
create or replace function approve_trade(p_trade bigint, p_note text default null, p_week int default null) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  t trades%rowtype;
  v_in text; v_out text;
begin
  if not is_admin() then
    raise exception 'Only the admin decides trades.';
  end if;
  select * into t from trades where id = p_trade for update;
  if t.id is null or t.status <> 'proposed' then
    raise exception 'That trade is not waiting for a decision.';
  end if;
  if p_week is not null then
    update trades set week_no = p_week where id = t.id;
    t.week_no := p_week;
  end if;
  if not week_open(t.season, t.week_no) then
    raise exception 'Week % has locked. Approve it for a later week instead.', t.week_no;
  end if;
  select player_id into v_in from trade_items where trade_id = t.id and to_owner = t.proposer;
  select player_id into v_out from trade_items where trade_id = t.id and from_owner = t.proposer;

  -- Still valid? Things may have moved since it was proposed.
  if not v_out = any (array(select q.player_id from squad(t.season, t.proposer, t.week_no) q)) then
    raise exception 'The outgoing player is no longer in % squad.', t.proposer;
  end if;
  if owner_of(t.season, v_in, t.week_no) is not null then
    raise exception 'The incoming player now belongs to %.', owner_of(t.season, v_in, t.week_no);
  end if;

  -- Move the players from the effective week on.
  delete from squad_players
   where season = t.season and player_id = v_out and owner = t.proposer and from_week >= t.week_no;
  update squad_players set to_week = t.week_no - 1
   where season = t.season and player_id = v_out and owner = t.proposer
     and from_week < t.week_no and (to_week is null or to_week >= t.week_no);
  insert into squad_players (season, owner, player_id, from_week, how, trade_id)
  values (t.season, t.proposer, v_in, t.week_no, t.kind, t.id)
  on conflict (season, player_id, from_week) do update set owner = excluded.owner, to_week = null,
    how = excluded.how, trade_id = excluded.trade_id;

  -- The pool: the new player leaves it; the old one joins it unless he was injured.
  insert into season_players (season, player_id, in_unsold_pool) values (t.season, v_in, false)
  on conflict (season, player_id) do update set in_unsold_pool = false;
  insert into season_players (season, player_id, in_unsold_pool) values (t.season, v_out, t.kind = 'unsold')
  on conflict (season, player_id) do update set in_unsold_pool = (t.kind = 'unsold');

  -- A lineup already sent for an open week keeps its shape: the new player takes the old one's slot.
  update lineups set player_id = v_in, updated_at = now()
   where season = t.season and owner = t.proposer and player_id = v_out and week_no >= t.week_no
     and week_open(season, week_no);

  update trades set status = 'completed', decided_at = now(), decided_by = current_owner(), decision_note = p_note
   where id = t.id;
end $$;

-- ── Bench subs: the admin can undo one the scoring job made ──────────

create table if not exists sub_overrides (
  season      smallint not null,
  week_no     smallint not null,
  owner       text not null references owners (handle) on update cascade,
  player_id   text not null references players (id),   -- the bench player who was subbed in
  created_by  text references owners (handle) on update cascade,
  created_at  timestamptz not null default now(),
  primary key (season, week_no, owner, player_id),
  foreign key (season, week_no) references weeks (season, week_no)
);

create or replace function undo_sub(p_season int, p_week int, p_owner text, p_player text) returns void
  language plpgsql security definer set search_path = public
as $$
begin
  if not is_admin() then
    raise exception 'Only the admin can undo a substitution.';
  end if;
  update lineups set slot = 'BENCH', updated_at = now()
   where season = p_season and week_no = p_week and owner = p_owner and player_id = p_player and slot = 'SUB';
  if not found then
    raise exception 'No substitution to undo.';
  end if;
  insert into sub_overrides (season, week_no, owner, player_id, created_by)
  values (p_season, p_week, p_owner, p_player, current_owner()) on conflict do nothing;
  -- The scoring job recomputes the week's points on its next run.
end $$;

create or replace function restore_sub(p_season int, p_week int, p_owner text, p_player text) returns void
  language plpgsql security definer set search_path = public
as $$
begin
  if not is_admin() then
    raise exception 'Only the admin can restore a substitution.';
  end if;
  delete from sub_overrides where season = p_season and week_no = p_week and owner = p_owner and player_id = p_player;
  -- The scoring job decides the week's subs again on its next run.
end $$;

-- ── Access ───────────────────────────────────────────────────────────────────

alter table squad_players enable row level security;
alter table sub_overrides enable row level security;
drop policy if exists "public read" on squad_players;
drop policy if exists "public read" on sub_overrides;
create policy "public read" on squad_players for select to anon, authenticated using (true);
create policy "public read" on sub_overrides for select to anon, authenticated using (true);
grant select on squad_players, sub_overrides to anon, authenticated;
grant all on squad_players, sub_overrides to service_role;

-- Owners change things only through the functions above.
revoke insert, update, delete on lineups from authenticated;

revoke execute on function owner_accounts() from public, anon;
grant execute on function owner_accounts() to authenticated;
revoke execute on function claim_owner(), submit_lineup(int, int, text[], text), propose_trade(int, int, text, text, text, text),
  cancel_trade(bigint), decline_trade(bigint, text), approve_trade(bigint, text, int),
  undo_sub(int, int, text, text), restore_sub(int, int, text, text) from public, anon;
grant execute on function claim_owner(), submit_lineup(int, int, text[], text), propose_trade(int, int, text, text, text, text),
  cancel_trade(bigint), decline_trade(bigint, text), approve_trade(bigint, text, int),
  undo_sub(int, int, text, text), restore_sub(int, int, text, text) to authenticated;
grant execute on function squad(int, text, int), owner_of(int, text, int), week_open(int, int),
  lineup_rule(int, text, int) to anon, authenticated;
