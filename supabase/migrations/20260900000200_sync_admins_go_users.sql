-- sync_admin_emails joined against auth.users to resolve each profile's
-- email, back when Supabase Auth owned that table. Auth moved into Go
-- (see 20260900000100_go_auth_users.sql), which never writes to auth.users,
-- so that join would now silently match nobody. Repoint it at public.users.
create or replace function public.sync_admin_emails(p_emails text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_emails text[];
  v_count int;
begin
  v_emails := array(
    select distinct lower(trim(value))
    from unnest(string_to_array(coalesce(p_emails, ''), ',')) as value
    where trim(value) <> '' and position('@' in value) > 1
  );

  delete from public.admin_emails where true;

  insert into public.admin_emails (email)
  select unnest(v_emails)
  on conflict (email) do nothing;

  update public.profiles p
  set role = case
    when exists (
      select 1
      from public.users u
      join public.admin_emails a on a.email = lower(u.email)
      where u.id = p.id
        and coalesce(u.is_anonymous, false) = false
    ) then 'admin'::public.user_role
    else 'player'::public.user_role
  end
  where true;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
