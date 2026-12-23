-- Summer is Coming: who picked each player, and in which round of the draft. Paste into SQL Editor > New query
-- and Run. Safe to run more than once.
--   * season_players.draft_owner / draft_round: the owner who drafted (or retained, or RTMed) the player and the
--     round that pick used (1-15). A retained player takes the round of the slot he was retained into.
--     Filled by scripts/load_draft_order.py from the draft-day sheet; the Retentions page reads it.
-- Both columns are public, like the rest of season_players.

alter table season_players add column if not exists draft_owner text references owners (handle) on update cascade;
alter table season_players add column if not exists draft_round smallint check (draft_round between 1 and 30);
create index if not exists season_players_draft on season_players (season, draft_owner);
