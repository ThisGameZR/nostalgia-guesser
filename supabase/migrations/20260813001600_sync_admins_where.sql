-- Hotfix for local stacks that already applied 015: unfiltered DELETE is
-- rejected by the PostgREST/service client even inside a security definer
-- function when called through the API in some setups; `where true` is explicit.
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
      from auth.users u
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
