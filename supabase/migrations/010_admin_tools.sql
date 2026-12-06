-- Summer is Coming: more for the admin page. Paste into SQL Editor > New query and Run. Safe to run more than once.
--   * admin_add_player: put a player in a season's unsold pool (a late signing, or anyone the draft list
--     missed). A player the site knows from another season keeps his ESPN id; anyone else gets a placeholder
--     "x-<name>" that the scoring job swaps for his ESPN id the first time he plays (it matches on the name).
--   * admin_set_pool: take a player out of the pool, or put one back.
--   * admin_update_player: fix a player's IPL team, role, overseas flag or price for a season.
--   * admin_adjust / admin_remove_adjustment: add or remove a points correction or penalty for an owner.
-- Each checks is_admin() first.

create or replace function admin_add_player(p_season int, p_name text, p_team text, p_role text,
                                            p_overseas boolean, p_price numeric default null)
  returns text
  language plpgsql security definer set search_path = public
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_id   text;
  v_owner text;
begin
  if not is_admin() then
    raise exception 'Only the admin can add players.';
  end if;
  if not exists (select 1 from seasons where year = p_season) then
    raise exception 'There is no % season.', p_season;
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

  -- Known from any season (real id first), else a placeholder.
  select p.id into v_id from players p
   where lower(regexp_replace(p.name, '[\s-]+', ' ', 'g')) = lower(replace(v_name, '-', ' '))
   order by p.id like 'x-%', exists (select 1 from season_players sp where sp.season = p_season and sp.player_id = p.id) desc
   limit 1;
  if v_id is null then
    v_id := 'x-' || btrim(regexp_replace(lower(v_name), '[^a-z]+', '-', 'g'), '-');
    insert into players (id, name) values (v_id, v_name) on conflict (id) do nothing;
  end if;

  select owner into v_owner from squad_players
   where season = p_season and player_id = v_id and to_week is null limit 1;
  if v_owner is not null then
    raise exception '% is in %''s squad already.', v_name, v_owner;
  end if;

  insert into season_players (season, player_id, ipl_team, role, overseas, price, in_unsold_pool)
  values (p_season, v_id, nullif(upper(btrim(coalesce(p_team, ''))), ''), p_role, p_overseas, p_price, true)
  on conflict (season, player_id) do update
    set ipl_team = coalesce(excluded.ipl_team, season_players.ipl_team), role = excluded.role,
        overseas = excluded.overseas, price = coalesce(excluded.price, season_players.price), in_unsold_pool = true;
  return v_id;
end $$;

create or replace function admin_set_pool(p_season int, p_player text, p_in boolean) returns void
  language plpgsql security definer set search_path = public
as $$
declare v_owner text;
begin
  if not is_admin() then
    raise exception 'Only the admin can change the unsold pool.';
  end if;
  if p_in then
    select owner into v_owner from squad_players
     where season = p_season and player_id = p_player and to_week is null limit 1;
    if v_owner is not null then
      raise exception 'He is in %''s squad.', v_owner;
    end if;
  elsif exists (select 1 from trade_items i join trades t on t.id = i.trade_id
                 where t.season = p_season and t.status = 'proposed' and i.player_id = p_player) then
    raise exception 'A trade waiting for you brings him in. Decide that first.';
  end if;
  update season_players set in_unsold_pool = p_in where season = p_season and player_id = p_player;
  if not found then
    raise exception 'He isn''t on the % player list.', p_season;
  end if;
end $$;

create or replace function admin_update_player(p_season int, p_player text, p_team text, p_role text,
                                               p_overseas boolean, p_price numeric default null)
  returns void
  language plpgsql security definer set search_path = public
as $$
begin
  if not is_admin() then
    raise exception 'Only the admin can edit players.';
  end if;
  if p_role not in ('BAT', 'BOWL', 'AR', 'WK') then
    raise exception 'Pick a role: batter, bowler, all-rounder or wicket-keeper.';
  end if;
  update season_players
     set ipl_team = nullif(upper(btrim(coalesce(p_team, ''))), ''), role = p_role,
         overseas = coalesce(p_overseas, overseas), price = p_price
   where season = p_season and player_id = p_player;
  if not found then
    raise exception 'He isn''t on the % player list.', p_season;
  end if;
end $$;

create or replace function admin_adjust(p_season int, p_owner text, p_delta int, p_reason text) returns bigint
  language plpgsql security definer set search_path = public
as $$
declare v_id bigint;
begin
  if not is_admin() then
    raise exception 'Only the admin can adjust points.';
  end if;
  if coalesce(p_delta, 0) = 0 then
    raise exception 'Give the points to add (or a minus number to take off).';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Say why: everyone sees the reason next to the table.';
  end if;
  if not exists (select 1 from season_owners where season = p_season and owner = p_owner) then
    raise exception '% isn''t in the % season.', p_owner, p_season;
  end if;
  insert into point_adjustments (season, owner, delta, reason, created_by)
  values (p_season, p_owner, p_delta, btrim(p_reason), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create or replace function admin_remove_adjustment(p_id bigint) returns void
  language plpgsql security definer set search_path = public
as $$
begin
  if not is_admin() then
    raise exception 'Only the admin can adjust points.';
  end if;
  delete from point_adjustments where id = p_id;
end $$;

revoke execute on function admin_add_player(int, text, text, text, boolean, numeric) from public, anon;
revoke execute on function admin_set_pool(int, text, boolean) from public, anon;
revoke execute on function admin_update_player(int, text, text, text, boolean, numeric) from public, anon;
revoke execute on function admin_adjust(int, text, int, text) from public, anon;
revoke execute on function admin_remove_adjustment(bigint) from public, anon;
grant execute on function admin_add_player(int, text, text, text, boolean, numeric) to authenticated;
grant execute on function admin_set_pool(int, text, boolean) to authenticated;
grant execute on function admin_update_player(int, text, text, text, boolean, numeric) to authenticated;
grant execute on function admin_adjust(int, text, int, text) to authenticated;
grant execute on function admin_remove_adjustment(bigint) to authenticated;
