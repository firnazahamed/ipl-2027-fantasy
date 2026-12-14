-- Summer is Coming: team logos, from the 2027 season on. Paste into SQL Editor > New query and Run. Safe to run more than once.
--   * season_owners.logo: a path in the public "team-logos" storage bucket. Each season's team has its own;
--     the site falls back to the owner's latest earlier logo, so a new season starts with last season's.
--   * Bucket "team-logos": anyone can view. A signed-in owner can upload or delete only inside
--     uploads/<season>/<their handle>/, PNG, JPEG or WebP, up to 1 MB. The league crests (crests/*.svg) are
--     uploaded with the secret key by scripts/load_crests.py.
--   * set_team_logo: points an owner's team at a logo. Owners can set their own; the admin can set anyone's.

alter table season_owners add column if not exists logo text;

create or replace function my_handle() returns text
  language sql stable security definer set search_path = public
as $$ select handle from owners where auth_user_id = auth.uid() $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-logos', 'team-logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "team logos: owners upload their own" on storage.objects;
create policy "team logos: owners upload their own" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'team-logos'
    and (storage.foldername(name))[1] = 'uploads'
    and (storage.foldername(name))[3] = public.my_handle()
    and lower(storage.extension(name)) in ('png', 'jpg', 'jpeg', 'webp')
  );

drop policy if exists "team logos: owners delete their own" on storage.objects;
create policy "team logos: owners delete their own" on storage.objects for delete to authenticated
  using (
    bucket_id = 'team-logos'
    and (storage.foldername(name))[1] = 'uploads'
    and (storage.foldername(name))[3] = public.my_handle()
  );

create or replace function set_team_logo(p_season int, p_path text, p_owner text default null) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  v_me    text := my_handle();
  v_owner text := coalesce(p_owner, v_me);
begin
  if v_me is null then
    raise exception 'Sign in first.';
  end if;
  if p_season < 2027 then
    raise exception 'Team logos start with the 2027 season.';
  end if;
  if v_owner <> v_me and not is_admin() then
    raise exception 'You can only change your own team''s logo.';
  end if;
  if p_path is not null and p_path !~ '^crests/[a-z0-9-]+\.svg$'
     and p_path not like format('uploads/%s/%s/%%', p_season, v_owner) then
    raise exception 'That isn''t one of your uploaded logos.';
  end if;
  update season_owners set logo = p_path where season = p_season and owner = v_owner;
  if not found then
    raise exception '% has no team in %.', v_owner, p_season;
  end if;
end $$;

revoke execute on function set_team_logo(int, text, text) from public, anon;
grant execute on function set_team_logo(int, text, text) to authenticated;
grant execute on function my_handle() to authenticated;
