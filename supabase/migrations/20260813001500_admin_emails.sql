/**
 * Persistent admin allow-list. Postgres GUCs do not survive across Supabase
 * connections, so signup promotion has to read from a real table.
 */
create table if not exists public.admin_emails (
  email text primary key,
  created_at timestamptz not null default now()
);

alter table public.admin_emails enable row level security;

-- No client policies: only the service role (and security definer functions) touch this.
revoke all on public.admin_emails from anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(coalesce(new.email, ''));
  v_role public.user_role := 'player';
begin
  if v_email <> '' and exists (
    select 1 from public.admin_emails where email = v_email
  ) then
    v_role := 'admin';
  end if;

  insert into public.profiles (id, username, display_name, role)
  values (
    new.id,
    'player_' || substr(replace(new.id::text, '-', ''), 1, 10),
    coalesce(new.raw_user_meta_data ->> 'display_name', 'Player'),
    v_role
  )
  on conflict (id) do nothing;

  insert into public.streaks (user_id) values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

/**
 * Replaces the allow-list and re-applies roles to existing signed-up accounts.
 * Anonymous users are never admins.
 */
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

revoke execute on function public.sync_admin_emails(text) from anon, authenticated;
grant execute on function public.sync_admin_emails(text) to service_role;
