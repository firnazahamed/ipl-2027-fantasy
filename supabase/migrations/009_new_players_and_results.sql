-- Summer is Coming: sign a player who isn't on the site yet, and keep each match's result. Paste into
-- SQL Editor > New query and Run. Safe to run more than once.
--   * propose_new_player: like propose_trade, but the incoming player is typed in by name (a new injury
--     replacement, or anyone the draft list missed). A player the site knows from another season keeps his
--     ESPN id; anyone else gets a placeholder id "x-<name>", and the scoring job swaps in his real ESPN id
--     the first time he plays (it matches on the name). The admin still approves.
--     If the trade is declined or cancelled, an unused placeholder is removed again.
--   * matches.result / venue / score1 / score2: the result line and scores, for the scorecard page.

alter table matches add column if not exists result text;
alter table matches add column if not exists venue  text;
alter table matches add column if not exists score1 text;   -- side batting first, e.g. "220/4"
alter table matches add column if not exists score2 text;   -- e.g. "224/4 (19.1 ov)"

create or replace function propose_new_player(p_season int, p_week int, p_out text, p_name text,
                                              p_team text, p_role text, p_overseas boolean,
                                              p_kind text default 'injury', p_note text default null)
  returns bigint
  language plpgsql security definer set search_path = public
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_id   text;
  v_same text;
  v_real text;
begin
  if current_owner() is null then
    raise exception 'Only league owners can propose a trade.';
  end if;
  if length(v_name) < 3 or length(v_name) > 60 or v_name !~ '^[[:alpha:]][[:alpha:] .''-]*$' then
    raise exception 'Type the player''s full name, letters only (as ESPNcricinfo spells it).';
  end if;
  if p_role not in ('BAT', 'BOWL', 'AR', 'WK') then
    raise exception 'Pick his role: batter, bowler, all-rounder or wicket-keeper.';
  end if;
  if p_overseas is null then
    raise exception 'Say whether he is an overseas player.';
  end if;
  -- Already on the site from another season? Use his real id. Already in this season's list? Pick him there.
  select p.id, p.name into v_real, v_same from players p
   where lower(regexp_replace(p.name, '[\s-]+', ' ', 'g')) = lower(replace(v_name, '-', ' '))
     and not p.id like 'x-%'
   order by exists (select 1 from season_players sp where sp.season = p_season and sp.player_id = p.id) desc
   limit 1;
  if v_real is not null and exists (select 1 from season_players sp where sp.season = p_season and sp.player_id = v_real) then
    raise exception '% is already on the site: search for him in the list instead.', v_same;
  end if;
  if v_real is not null then
    v_id := v_real;
  else
    v_id := 'x-' || btrim(regexp_replace(lower(v_name), '[^a-z]+', '-', 'g'), '-');
    insert into players (id, name) values (v_id, v_name) on conflict (id) do nothing;
  end if;
  insert into season_players (season, player_id, ipl_team, role, overseas, in_unsold_pool)
  values (p_season, v_id, nullif(upper(btrim(coalesce(p_team, ''))), ''), p_role, p_overseas, p_kind = 'unsold')
  on conflict (season, player_id) do update
    set ipl_team = coalesce(excluded.ipl_team, season_players.ipl_team), role = excluded.role,
        overseas = excluded.overseas,
        in_unsold_pool = season_players.in_unsold_pool or excluded.in_unsold_pool;

  -- Every other check (open week, his squad, the pool, pending trades) is propose_trade's.
  return propose_trade(p_season, p_week, p_out, v_id, p_kind, p_note);
end $$;

-- Once its trade is declined or cancelled, a typed-in placeholder nobody else uses leaves the season's
-- player list (so nobody can pick him). The trade itself, and his name on it, stay on record.
create or replace function drop_unused_placeholders() returns trigger
  language plpgsql security definer set search_path = public
as $$
begin
  if new.status in ('declined', 'cancelled') and old.status = 'proposed' then
    delete from season_players sp
     using trade_items i
     where i.trade_id = new.id and sp.player_id = i.player_id and sp.season = new.season
       and sp.player_id like 'x-%'
       and not exists (select 1 from squad_players q where q.player_id = sp.player_id)
       and not exists (select 1 from trade_items o join trades t on t.id = o.trade_id
                        where o.player_id = sp.player_id and t.id <> new.id and t.status in ('proposed', 'completed'));
  end if;
  return new;
end $$;

drop trigger if exists trades_drop_placeholders on trades;
create trigger trades_drop_placeholders after update of status on trades
  for each row execute function drop_unused_placeholders();

revoke execute on function propose_new_player(int, int, text, text, text, text, boolean, text, text) from public, anon;
grant execute on function propose_new_player(int, int, text, text, text, text, boolean, text, text) to authenticated;
