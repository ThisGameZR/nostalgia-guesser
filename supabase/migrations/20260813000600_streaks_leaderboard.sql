create table public.streaks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  current_streak int not null default 0,
  longest_streak int not null default 0,
  -- Held so a paid repair knows what to restore.
  previous_streak int not null default 0,
  last_played_date date,
  updated_at timestamptz not null default now()
);

create table public.daily_scores (
  puzzle_date date not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  score int not null,
  bullseyes int not null default 0,
  busts int not null default 0,
  completed_at timestamptz not null default now(),
  primary key (puzzle_date, user_id)
);

create index daily_scores_leaderboard_idx
  on public.daily_scores (puzzle_date, score desc, completed_at asc);

alter table public.streaks enable row level security;
alter table public.daily_scores enable row level security;

create policy "users read their own streak"
  on public.streaks for select
  using ((select auth.uid()) = user_id);

-- Scores are public so the leaderboard works for signed-out visitors too.
create policy "daily scores are readable by everyone"
  on public.daily_scores for select
  using (true);

revoke all on public.streaks, public.daily_scores from anon, authenticated;
grant select on public.streaks to authenticated;
grant select on public.daily_scores to anon, authenticated;

create view public.leaderboard_daily
with (security_invoker = false) as
  select
    ds.puzzle_date,
    ds.user_id,
    p.username,
    p.display_name,
    ds.score,
    ds.bullseyes,
    ds.busts,
    ds.completed_at,
    public.has_pro(ds.user_id) as is_pro,
    rank() over (
      partition by ds.puzzle_date
      order by ds.score desc, ds.completed_at asc
    ) as rank
  from public.daily_scores ds
  join public.profiles p on p.id = ds.user_id;

grant select on public.leaderboard_daily to anon, authenticated;

create or replace function public.record_daily_completion(
  p_uid uuid,
  p_date date,
  p_session_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_score int;
  v_bullseyes int;
  v_busts int;
  v_streak public.streaks;
begin
  select coalesce(sum(score), 0),
         count(*) filter (where bullseye),
         count(*) filter (where bust)
  into v_score, v_bullseyes, v_busts
  from public.round_guesses
  where session_id = p_session_id;

  insert into public.daily_scores (puzzle_date, user_id, score, bullseyes, busts)
  values (p_date, p_uid, v_score, v_bullseyes, v_busts)
  on conflict (puzzle_date, user_id) do update
    set score = excluded.score,
        bullseyes = excluded.bullseyes,
        busts = excluded.busts;

  insert into public.streaks (user_id) values (p_uid)
  on conflict (user_id) do nothing;

  select * into v_streak from public.streaks where user_id = p_uid for update;

  if v_streak.last_played_date = p_date then
    return;
  elsif v_streak.last_played_date = p_date - 1 then
    update public.streaks
    set current_streak = current_streak + 1,
        longest_streak = greatest(longest_streak, current_streak + 1),
        last_played_date = p_date,
        updated_at = now()
    where user_id = p_uid;
  else
    update public.streaks
    set previous_streak = case
          when v_streak.last_played_date is null then 0
          else v_streak.current_streak
        end,
        current_streak = 1,
        longest_streak = greatest(longest_streak, 1),
        last_played_date = p_date,
        updated_at = now()
    where user_id = p_uid;
  end if;
end;
$$;

/** Consumes one unspent streak_repair purchase to glue a broken streak back on. */
create or replace function public.repair_streak()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_streak public.streaks;
  v_purchase uuid;
  v_restored int;
begin
  if v_uid is null then
    raise exception 'You must be signed in' using errcode = '28000';
  end if;

  select * into v_streak from public.streaks where user_id = v_uid for update;

  if not found or v_streak.previous_streak = 0 then
    raise exception 'There is no broken streak to repair';
  end if;

  select id into v_purchase
  from public.purchases
  where user_id = v_uid and kind = 'streak_repair' and consumed_at is null
  order by created_at
  limit 1
  for update skip locked;

  if v_purchase is null then
    raise exception 'No streak repair credit available' using errcode = '42501';
  end if;

  update public.purchases set consumed_at = now() where id = v_purchase;

  v_restored := v_streak.previous_streak + v_streak.current_streak;

  update public.streaks
  set current_streak = v_restored,
      longest_streak = greatest(longest_streak, v_restored),
      previous_streak = 0,
      updated_at = now()
  where user_id = v_uid
  returning * into v_streak;

  return to_jsonb(v_streak);
end;
$$;

grant execute on function public.repair_streak() to authenticated;
revoke execute on function public.record_daily_completion(uuid, date, uuid) from anon, authenticated;

/** Lifetime aggregates for the stats page. */
create or replace function public.player_stats(p_uid uuid default auth.uid())
returns jsonb
language sql
stable
set search_path = public
as $$
  -- Security invoker on purpose: RLS already limits streaks, sessions and
  -- guesses to the caller, so passing someone else's id just returns zeroes.
  select jsonb_build_object(
    'games_played', (select count(*) from public.daily_scores where user_id = p_uid),
    'total_score', (select coalesce(sum(score), 0) from public.daily_scores where user_id = p_uid),
    'best_score', (select coalesce(max(score), 0) from public.daily_scores where user_id = p_uid),
    'average_score', (select coalesce(round(avg(score))::int, 0) from public.daily_scores where user_id = p_uid),
    'bullseyes', (select coalesce(sum(bullseyes), 0) from public.daily_scores where user_id = p_uid),
    'busts', (select coalesce(sum(busts), 0) from public.daily_scores where user_id = p_uid),
    'current_streak', (select current_streak from public.streaks where user_id = p_uid),
    'longest_streak', (select longest_streak from public.streaks where user_id = p_uid),
    'repairable_streak', (select previous_streak from public.streaks where user_id = p_uid),
    'repair_credits', (
      select count(*) from public.purchases
      where user_id = p_uid and kind = 'streak_repair' and consumed_at is null
    ),
    'accuracy_by_decade', (
      select coalesce(jsonb_object_agg(decade, stats), '{}'::jsonb)
      from (
        select
          (rg.target_year / 10 * 10)::text as decade,
          jsonb_build_object(
            'rounds', count(*),
            'hits', count(*) filter (where not rg.bust),
            'avg_score', coalesce(round(avg(rg.score))::int, 0)
          ) as stats
        from public.round_guesses rg
        join public.game_sessions gs on gs.id = rg.session_id
        where gs.user_id = p_uid
        group by 1
      ) d
    )
  );
$$;

grant execute on function public.player_stats(uuid) to authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
