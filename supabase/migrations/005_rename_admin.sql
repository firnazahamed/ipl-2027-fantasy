-- Summer is Coming: "commissioner" is now "admin". For a database that already ran 001-004.
-- Paste into SQL Editor > New query and Run, then run 004_owner_actions.sql again so its
-- functions use the new names. Safe to run more than once.

do $$ begin
  if exists (select 1 from information_schema.columns where table_name = 'owners' and column_name = 'is_commissioner') then
    alter table owners rename column is_commissioner to is_admin;     -- keeps its public read grant
  end if;
  if exists (select 1 from pg_proc where proname = 'is_commissioner') then
    alter function is_commissioner() rename to is_admin;            -- row-level security policies follow it
  end if;
end $$;

-- The function reads the renamed column.
create or replace function is_admin() returns boolean
  language sql stable security definer set search_path = public
as $$ select coalesce((select is_admin from owners where auth_user_id = auth.uid()), false) $$;
