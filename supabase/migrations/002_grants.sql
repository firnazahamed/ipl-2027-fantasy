-- Summer is Coming: table privileges for Supabase's roles.
-- Newer Supabase projects do not grant these automatically to tables created in
-- the SQL Editor. Row-level security (001) still decides which ROWS each role
-- can touch; these grants decide which tables it may use at all.
-- Paste into SQL Editor > New query, then Run. Safe to run more than once.

grant usage on schema public to anon, authenticated, service_role;

-- Jobs and imports (secret key): everything. This key bypasses row-level security.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Public link and signed-in owners: read (RLS policies allow every row except ingest_runs).
grant select on all tables in schema public to anon, authenticated;

-- Signed-in owners: the writes the RLS policies allow (own lineup; commissioner corrections).
grant insert, update, delete on lineups, point_adjustments to authenticated;
grant usage on all sequences in schema public to authenticated;

grant execute on function current_owner(), is_commissioner() to anon, authenticated;

-- Tables added by later migrations get the same defaults.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant select on tables to anon, authenticated;
