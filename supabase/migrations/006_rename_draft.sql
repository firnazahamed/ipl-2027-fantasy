-- Summer is Coming: "auction" is now "draft". For a database that already ran 001-005.
-- Paste into SQL Editor > New query and Run. Safe to run more than once.
--   * season_players.sold_at_auction -> season_players.drafted
--   * squad_players.how: 'auction' -> 'draft'

do $$ begin
  if exists (select 1 from information_schema.columns
             where table_name = 'season_players' and column_name = 'sold_at_auction') then
    if exists (select 1 from information_schema.columns
               where table_name = 'season_players' and column_name = 'drafted') then
      -- An edited 003 was re-run first and added an empty "drafted": fill it, drop the old one.
      update season_players set drafted = coalesce(drafted, sold_at_auction);
      alter table season_players drop column sold_at_auction;
    else
      alter table season_players rename column sold_at_auction to drafted;   -- keeps its grants
    end if;
  end if;
end $$;

alter table squad_players drop constraint if exists squad_players_how_check;
update squad_players set how = 'draft' where how = 'auction';
alter table squad_players alter column how set default 'draft';
alter table squad_players add constraint squad_players_how_check
  check (how in ('draft', 'retained', 'rtm', 'unsold', 'injury', 'swap', 'admin'));
