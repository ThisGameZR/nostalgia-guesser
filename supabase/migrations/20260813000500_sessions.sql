create type public.game_mode as enum ('daily', 'arcade', 'survival', 'duel');

create table public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  mode public.game_mode not null,
  puzzle_date date,
  era_filter text,
  item_ids uuid[] not null,
  round_count int not null,
  current_round int not null default 0,
  total_score int not null default 0,
  max_width int,
  busted boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

-- This index is the free tier's "1 daily game" rule. It lives in the database
-- so no client path can bypass it.
create unique index game_sessions_one_daily_per_user
  on public.game_sessions (user_id, puzzle_date)
  where mode = 'daily';

create index game_sessions_user_idx on public.game_sessions (user_id, created_at desc);

create table public.round_guesses (
  session_id uuid not null references public.game_sessions (id) on delete cascade,
  round_index int not null,
  item_id uuid not null references public.items (id),
  start_year int not null,
  end_year int not null,
  target_year int not null,
  score int not null,
  bust boolean not null,
  bullseye boolean not null,
  answered_at timestamptz not null default now(),
  -- Append-only: the primary key makes a second write for the same round fail,
  -- so a bust can never be retried.
  primary key (session_id, round_index)
);

alter table public.game_sessions enable row level security;
alter table public.round_guesses enable row level security;

create policy "users read their own sessions"
  on public.game_sessions for select
  using ((select auth.uid()) = user_id);

create policy "users read their own guesses"
  on public.round_guesses for select
  using (
    exists (
      select 1 from public.game_sessions s
      where s.id = round_guesses.session_id and s.user_id = (select auth.uid())
    )
  );

-- No insert or update policies anywhere: start_session and submit_guess are the
-- only writers, and they run as security definer.
revoke all on public.game_sessions, public.round_guesses from anon, authenticated;
grant select on public.game_sessions, public.round_guesses to authenticated;

create or replace function public.score_range(
  p_start int,
  p_end int,
  p_target int,
  out score int,
  out bust boolean,
  out bullseye boolean
)
language sql
immutable
as $$
  select
    case
      when p_target between p_start and p_end
      then round(5000 * exp(-((p_end - p_start)::numeric) / 11.5))::int
      else 0
    end,
    (p_target < p_start or p_target > p_end),
    (p_target between p_start and p_end and p_start = p_end);
$$;

grant execute on function public.score_range(int, int, int) to anon, authenticated;

/**
 * Serialises a session for the client. Upcoming rounds expose the item image
 * and name but never target_year; answered rounds carry their full result
 * because the player has already committed a guess for them.
 */
create or replace function public.session_state(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.game_sessions;
  v_rounds jsonb;
  v_results jsonb;
  v_puzzle_number int;
begin
  select * into v_session from public.game_sessions where id = p_session_id;
  if not found then
    raise exception 'Session not found';
  end if;

  -- Only the current round and the one after it, so the client can preload the
  -- next image without receiving the whole set at once.
  select coalesce(jsonb_agg(r order by ord), '[]'::jsonb)
  into v_rounds
  from (
    select (idx - 1)::int as ord, jsonb_build_object(
      'round_index', idx - 1,
      'item_id', i.id,
      'name', i.name,
      'blurb', i.blurb,
      'image_path', i.image_path,
      'category', i.category,
      'attribution', i.attribution,
      'source_url', i.source_url
    ) as r
    from unnest(v_session.item_ids) with ordinality as u (item_id, idx)
    join public.items i on i.id = u.item_id
    where idx - 1 between v_session.current_round and v_session.current_round + 1
  ) rounds;

  select coalesce(jsonb_agg(g order by ord), '[]'::jsonb)
  into v_results
  from (
    select rg.round_index as ord, jsonb_build_object(
      'round_index', rg.round_index,
      'item_id', rg.item_id,
      'name', i.name,
      'image_path', i.image_path,
      'attribution', i.attribution,
      'source_url', i.source_url,
      'start_year', rg.start_year,
      'end_year', rg.end_year,
      'target_year', rg.target_year,
      'score', rg.score,
      'bust', rg.bust,
      'bullseye', rg.bullseye
    ) as g
    from public.round_guesses rg
    join public.items i on i.id = rg.item_id
    where rg.session_id = p_session_id
  ) guesses;

  select puzzle_number into v_puzzle_number
  from public.daily_puzzles where puzzle_date = v_session.puzzle_date;

  return jsonb_build_object(
    'session_id', v_session.id,
    'mode', v_session.mode,
    'puzzle_date', v_session.puzzle_date,
    'puzzle_number', v_puzzle_number,
    'era_filter', v_session.era_filter,
    'round_count', v_session.round_count,
    'current_round', v_session.current_round,
    'total_score', v_session.total_score,
    'max_width', v_session.max_width,
    'busted', v_session.busted,
    'completed', v_session.completed_at is not null,
    'rounds', v_rounds,
    'results', v_results
  );
end;
$$;

create or replace function public.start_session(
  p_mode public.game_mode,
  p_local_date date default null,
  p_era text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.game_sessions;
  v_puzzle public.daily_puzzles;
  v_date date;
  v_ids uuid[];
begin
  if v_uid is null then
    raise exception 'You must be signed in to play' using errcode = '28000';
  end if;

  if p_mode = 'daily' then
    v_date := coalesce(p_local_date, current_date);

    -- Timezones legitimately span UTC-12 to UTC+14, so a local date one day
    -- either side of UTC is fine. Anything wider is a clock-shifted client
    -- fishing for tomorrow's puzzle.
    if abs(v_date - current_date) > 1 then
      raise exception 'That puzzle is not available yet' using errcode = '22023';
    end if;

    select * into v_puzzle from public.daily_puzzles where puzzle_date = v_date;
    if not found then
      v_puzzle := public.generate_daily_puzzle(v_date);
    end if;

    select * into v_session
    from public.game_sessions
    where user_id = v_uid and mode = 'daily' and puzzle_date = v_date;

    if not found then
      insert into public.game_sessions (user_id, mode, puzzle_date, item_ids, round_count)
      values (v_uid, 'daily', v_date, v_puzzle.item_ids, 5)
      returning * into v_session;
    end if;

  elsif p_mode in ('arcade', 'survival') then
    if not public.has_pro(v_uid) then
      raise exception 'Pro subscription required for this mode' using errcode = '42501';
    end if;

    select array_agg(id) into v_ids
    from (
      select id from public.items
      where status = 'published'
        and (p_era is null or era = p_era)
      order by random()
      limit case when p_mode = 'survival' then 40 else 10 end
    ) t;

    if v_ids is null or array_length(v_ids, 1) < 1 then
      raise exception 'No items available for that era yet';
    end if;

    insert into public.game_sessions (user_id, mode, era_filter, item_ids, round_count, max_width)
    values (
      v_uid, p_mode, p_era, v_ids, array_length(v_ids, 1),
      case when p_mode = 'survival' then 20 else null end
    )
    returning * into v_session;

  else
    raise exception 'Unsupported mode %', p_mode;
  end if;

  return public.session_state(v_session.id);
end;
$$;

create or replace function public.submit_guess(
  p_session_id uuid,
  p_round_index int,
  p_start_year int,
  p_end_year int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.game_sessions;
  v_item public.items;
  v_score int;
  v_bust boolean;
  v_bullseye boolean;
  v_completed boolean;
begin
  if v_uid is null then
    raise exception 'You must be signed in to play' using errcode = '28000';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Session not found';
  end if;

  if v_session.completed_at is not null then
    raise exception 'This game is already finished';
  end if;

  -- Rounds must be answered in order, which blocks skipping ahead or replaying
  -- an earlier round with a better range.
  if p_round_index <> v_session.current_round then
    raise exception 'Expected round % but got %', v_session.current_round, p_round_index;
  end if;

  if p_start_year is null or p_end_year is null
     or p_start_year > p_end_year
     or p_start_year < 1970 or p_end_year > 2025 then
    raise exception 'Pick a range between 1970 and 2025' using errcode = '22023';
  end if;

  if v_session.max_width is not null
     and (p_end_year - p_start_year + 1) > v_session.max_width then
    raise exception 'Your range may be at most % years wide', v_session.max_width
      using errcode = '22023';
  end if;

  select * into v_item
  from public.items
  where id = v_session.item_ids[p_round_index + 1];

  if not found then
    raise exception 'Round item is missing';
  end if;

  select score, bust, bullseye into v_score, v_bust, v_bullseye
  from public.score_range(p_start_year, p_end_year, v_item.target_year);

  insert into public.round_guesses (
    session_id, round_index, item_id, start_year, end_year,
    target_year, score, bust, bullseye
  )
  values (
    p_session_id, p_round_index, v_item.id, p_start_year, p_end_year,
    v_item.target_year, v_score, v_bust, v_bullseye
  );

  v_completed := (p_round_index + 1 >= v_session.round_count)
                 or (v_session.mode = 'survival' and v_bust);

  update public.game_sessions
  set current_round = current_round + 1,
      total_score = total_score + v_score,
      busted = busted or (v_session.mode = 'survival' and v_bust),
      max_width = case
        when v_session.mode = 'survival' and not v_bust
        then greatest(coalesce(max_width, 20) - 2, 1)
        else max_width
      end,
      completed_at = case when v_completed then now() else null end
  where id = p_session_id
  returning * into v_session;

  if v_completed and v_session.mode = 'daily' then
    perform public.record_daily_completion(v_uid, v_session.puzzle_date, v_session.id);
  end if;

  return jsonb_build_object(
    'target_year', v_item.target_year,
    'score', v_score,
    'bust', v_bust,
    'bullseye', v_bullseye,
    'item', jsonb_build_object(
      'id', v_item.id,
      'name', v_item.name,
      'blurb', v_item.blurb,
      'image_path', v_item.image_path,
      'attribution', v_item.attribution,
      'source_url', v_item.source_url
    ),
    'session', public.session_state(p_session_id)
  );
exception
  when unique_violation then
    raise exception 'You already answered this round';
end;
$$;

revoke execute on function public.session_state(uuid) from anon, authenticated;
grant execute on function public.start_session(public.game_mode, date, text) to authenticated;
grant execute on function public.submit_guess(uuid, int, int, int) to authenticated;
