-- Summer is Coming: player headshots. Paste into SQL Editor > New query and Run. Safe to run more than once.
--   * players.image: the ESPNcricinfo image path ('/lsci/db/PICTURES/CMS/...png'), shown on player pages
--     through ESPN's image server. Filled by scripts/load_player_images.py and by the scoring job.
alter table players add column if not exists image text;
