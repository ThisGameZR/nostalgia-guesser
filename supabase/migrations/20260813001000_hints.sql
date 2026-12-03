-- Rewarded-ad hints. The hint narrows the answer to a decade, so it carries a
-- scoring penalty to keep hinted rounds off equal footing on the leaderboard.
create table public.round_hints (
  session_id uuid not null references public.game_sessions (id) on delete cascade,
  round_index int not null,
  created_at timestamptz not null default now(),
  primary key (session_id, round_index)
);

alter table public.round_hints enable row level security;

create policy "users read their own hints"
  on public.round_hints for select
  using (
    exists (
      select 1 from public.game_sessions s
      where s.id = round_hints.session_id and s.user_id = (select auth.uid())
    )
  );

revoke all on public.round_hints from anon, authenticated;
grant select on public.round_hints to authenticated;

alter table public.round_guesses add column hinted boolean not null default false;

create or replace function public.request_hint(p_session_id uuid, p_round_index int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.game_sessions;
  v_target int;
  v_decade int;
begin
  select * into v_session
  from public.game_sessions
  where id = p_session_id and user_id = v_uid;

  if not found then
    raise exception 'Session not found';
  end if;

  if v_session.completed_at is not null or p_round_index <> v_session.current_round then
    raise exception 'No hint is available for that round';
  end if;

  select target_year into v_target
  from public.items
  where id = v_session.item_ids[p_round_index + 1];

  insert into public.round_hints (session_id, round_index)
  values (p_session_id, p_round_index)
  on conflict do nothing;

  v_decade := (v_target / 10) * 10;

  return jsonb_build_object('from', greatest(v_decade, 1970), 'to', least(v_decade + 9, 2025));
end;
$$;

grant execute on function public.request_hint(uuid, int) to authenticated;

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
  v_hinted boolean;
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

  select exists (
    select 1 from public.round_hints
    where session_id = p_session_id and round_index = p_round_index
  ) into v_hinted;

  if v_hinted then
    v_score := floor(v_score * 0.75)::int;
  end if;

  insert into public.round_guesses (
    session_id, round_index, item_id, start_year, end_year,
    target_year, score, bust, bullseye, hinted
  )
  values (
    p_session_id, p_round_index, v_item.id, p_start_year, p_end_year,
    v_item.target_year, v_score, v_bust, v_bullseye, v_hinted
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
    'hinted', v_hinted,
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

grant execute on function public.submit_guess(uuid, int, int, int) to authenticated;
