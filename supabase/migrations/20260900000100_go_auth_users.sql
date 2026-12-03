-- Go now owns authentication end-to-end (magic-link email + anonymous guest
-- sessions), replacing Supabase Auth. This migration introduces public.users
-- as the identity table every other table anchors to, backfills it from the
-- existing auth.users rows so current dev data (admins, submissions, items)
-- survives, then repoints every foreign key that used to reference
-- auth.users(id) onto public.users(id). auth.users itself is left untouched
-- (Supabase manages that schema) -- it is simply no longer written to or
-- read from by the app after this point.

create table public.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  is_anonymous boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.users (id, email, is_anonymous, created_at)
select u.id, u.email, coalesce(u.is_anonymous, false), u.created_at
from auth.users u
on conflict (id) do nothing;

-- Refresh-token sessions, one row per active session. Rotated on every
-- /auth/refresh call; the hash (not the raw token) is what's stored.
create table public.auth_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  refresh_token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  rotated_at timestamptz
);

create index auth_sessions_user_id_idx on public.auth_sessions (user_id);
create index auth_sessions_expires_at_idx on public.auth_sessions (expires_at);

-- One-time magic-link tokens. user_id is null until the link is for a brand
-- new signup; email is always set so we know where to send it.
create table public.magic_link_tokens (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  user_id uuid references public.users (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create index magic_link_tokens_email_idx on public.magic_link_tokens (email);

-- Repoint every FK that pointed at auth.users(id) onto public.users(id).
-- Values are unchanged (public.users was backfilled with the same ids), so
-- this is a pure constraint swap with no data rewrite.
do $$
declare
  target record;
  fkey_name text;
begin
  -- on_delete mirrors exactly what each column had when it pointed at
  -- auth.users(id) -- nullable "who approved/reviewed this" columns must
  -- stay "set null", everything else stays "cascade".
  for target in
    select * from (values
      ('profiles', 'id', 'cascade'),
      ('game_sessions', 'user_id', 'cascade'),
      ('items', 'submitted_by', 'set null'),
      ('items', 'approved_by', 'set null'),
      ('duels', 'player_one', 'cascade'),
      ('duels', 'player_two', 'cascade'),
      ('duels', 'winner', 'set null'),
      ('duel_rounds', 'user_id', 'cascade'),
      ('submissions', 'submitted_by', 'cascade'),
      ('submissions', 'reviewed_by', 'set null'),
      ('streaks', 'user_id', 'cascade'),
      ('daily_scores', 'user_id', 'cascade'),
      ('customers', 'user_id', 'cascade'),
      ('subscriptions', 'user_id', 'cascade'),
      ('purchases', 'user_id', 'cascade')
    ) as t(table_name, column_name, on_delete)
  loop
    select con.conname into fkey_name
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    join pg_attribute att on att.attrelid = con.conrelid and att.attnum = con.conkey[1]
    where nsp.nspname = 'public'
      and rel.relname = target.table_name
      and att.attname = target.column_name
      and con.contype = 'f'
      and con.confrelid = 'auth.users'::regclass;

    if fkey_name is not null then
      execute format('alter table public.%I drop constraint %I', target.table_name, fkey_name);
      execute format(
        'alter table public.%I add constraint %I foreign key (%I) references public.users (id) on delete %s',
        target.table_name,
        target.table_name || '_' || target.column_name || '_go_users_fkey',
        target.column_name,
        target.on_delete
      );
    end if;
  end loop;
end;
$$;
