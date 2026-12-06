-- Summer is Coming: player points known only as a total. Paste into SQL Editor > New query and Run.
-- Safe to run more than once.
--   * player_match_points.unsplit: points with no batting/bowling/fielding split. The 2019-2021 sheets
--     kept each owned player's points per match, not the split, so those rows put it all here.
--   * total now adds it in (nothing else reads total's definition; the standings view uses owner points).
alter table player_match_points add column if not exists unsplit integer not null default 0;

do $$ begin
  if not exists (select 1 from information_schema.columns
                 where table_name = 'player_match_points' and column_name = 'total'
                   and generation_expression like '%unsplit%') then
    alter table player_match_points drop column total;
    alter table player_match_points
      add column total integer generated always as (batting + bowling + fielding + bonus + unsplit) stored;
  end if;
end $$;
