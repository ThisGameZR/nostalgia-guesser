create table public.duels (
  id uuid primary key default gen_random_uuid(),
  player_one uuid not null references auth.users (id) on delete cascade,
  player_two uuid references auth.users (id) on delete cascade,
  item_ids uuid[] not null,
  round_count int not null default 5,
  current_round int not null default 0,
  status text not null default 'waiting'
    check (status in ('waiting', 'active', 'complete', 'abandoned')),
  round_deadline timestamptz,
  score_one int not null default 0,
  score_two int not null default 0,
  winner uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index duels_open_idx on public.duels (created_at)
  where status = 'waiting' and player_two is null;

create index duels_participant_idx on public.duels (player_one, player_two, status);

create table public.duel_rounds (
  duel_id uuid not null references public.duels (id) on delete cascade,
  round_index int not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  start_year int,
  end_year int,
  target_year int not null,
  score int not null,
  bust boolean not null,
  bullseye boolean not null,
  timed_out boolean not null default false,
  answered_at timestamptz not null default now(),
  primary key (duel_id, round_index, user_id)
);

alter table public.duels enable row level security;
alter table public.duel_rounds enable row level security;

create policy "participants read their duels"
  on public.duels for select
  using (
    player_one = (select auth.uid()) or player_two = (select auth.uid())
  );

create policy "players read their own duel rounds"
  on public.duel_rounds for select
  using (user_id = (select auth.uid()));

-- An opponent's guess only becomes visible once the round has advanced past it,
-- so nobody can read the other player's range while it still matters.
create policy "players read opponent rounds once resolved"
  on public.duel_rounds for select
  using (
    exists (
      select 1 from public.duels d
      where d.id = duel_rounds.duel_id
        and (d.player_one = (select auth.uid()) or d.player_two = (select auth.uid()))
        and duel_rounds.round_index < d.current_round
    )
  );

revoke all on public.duels, public.duel_rounds from anon, authenticated;
grant select on public.duels, public.duel_rounds to authenticated;

create or replace function public.duel_state(p_duel_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_duel public.duels;
  v_round jsonb;
  v_rounds jsonb;
begin
  select * into v_duel from public.duels where id = p_duel_id;
  if not found then
    raise exception 'Duel not found';
  end if;

  if v_uid not in (v_duel.player_one, coalesce(v_duel.player_two, v_duel.player_one)) then
    raise exception 'You are not in this duel' using errcode = '42501';
  end if;

  if v_duel.status = 'active' and v_duel.current_round < v_duel.round_count then
    select jsonb_build_object(
      'round_index', v_duel.current_round,
      'item_id', i.id,
      'name', i.name,
      'blurb', i.blurb,
      'image_path', i.image_path,
      'attribution', i.attribution,
      'answered', exists (
        select 1 from public.duel_rounds r
        where r.duel_id = p_duel_id
          and r.round_index = v_duel.current_round
          and r.user_id = v_uid
      )
    )
    into v_round
    from public.items i
    where i.id = v_duel.item_ids[v_duel.current_round + 1];
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'round_index', r.round_index,
    'user_id', r.user_id,
    'start_year', r.start_year,
    'end_year', r.end_year,
    'target_year', r.target_year,
    'score', r.score,
    'bust', r.bust,
    'bullseye', r.bullseye,
    'timed_out', r.timed_out,
    'item_name', i.name
  ) order by r.round_index), '[]'::jsonb)
  into v_rounds
  from public.duel_rounds r
  join public.duels d on d.id = r.duel_id
  join public.items i on i.id = d.item_ids[r.round_index + 1]
  where r.duel_id = p_duel_id
    and (r.user_id = v_uid or r.round_index < v_duel.current_round);

  return jsonb_build_object(
    'duel_id', v_duel.id,
    'status', v_duel.status,
    'you', v_uid,
    'opponent', case when v_duel.player_one = v_uid then v_duel.player_two else v_duel.player_one end,
    'is_player_one', v_duel.player_one = v_uid,
    'round_count', v_duel.round_count,
    'current_round', v_duel.current_round,
    'round_deadline', v_duel.round_deadline,
    'your_score', case when v_duel.player_one = v_uid then v_duel.score_one else v_duel.score_two end,
    'opponent_score', case when v_duel.player_one = v_uid then v_duel.score_two else v_duel.score_one end,
    'winner', v_duel.winner,
    'round', v_round,
    'rounds', v_rounds
  );
end;
$$;

/**
 * Matchmaking. The `for update skip locked` claim on an open duel is what stops
 * two players from both believing they joined the same waiting opponent.
 */
create or replace function public.join_duel()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_duel public.duels;
  v_ids uuid[];
begin
  if v_uid is null then
    raise exception 'You must be signed in' using errcode = '28000';
  end if;

  if not public.has_pro(v_uid) then
    raise exception 'Pro subscription required for duels' using errcode = '42501';
  end if;

  select * into v_duel
  from public.duels
  where (player_one = v_uid or player_two = v_uid)
    and status in ('waiting', 'active')
  order by created_at desc
  limit 1;

  if found then
    return public.duel_state(v_duel.id);
  end if;

  with candidate as (
    select id from public.duels
    where status = 'waiting'
      and player_two is null
      and player_one <> v_uid
      and created_at > now() - interval '3 minutes'
    order by created_at
    limit 1
    for update skip locked
  )
  update public.duels d
  set player_two = v_uid,
      status = 'active',
      round_deadline = now() + interval '30 seconds'
  from candidate c
  where d.id = c.id
  returning d.* into v_duel;

  if v_duel.id is not null then
    return public.duel_state(v_duel.id);
  end if;

  select array_agg(id) into v_ids
  from (
    select id from public.items where status = 'published'
    order by random() limit 5
  ) t;

  if v_ids is null or array_length(v_ids, 1) < 5 then
    raise exception 'Not enough published items for a duel';
  end if;

  insert into public.duels (player_one, item_ids)
  values (v_uid, v_ids)
  returning * into v_duel;

  return public.duel_state(v_duel.id);
end;
$$;

create or replace function public.leave_duel(p_duel_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  update public.duels
  set status = 'abandoned'
  where id = p_duel_id
    and status = 'waiting'
    and player_one = v_uid;
end;
$$;

/** Advances the duel once both players have a row for the current round. */
create or replace function public.advance_duel(p_duel_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_duel public.duels;
  v_answers int;
begin
  select * into v_duel from public.duels where id = p_duel_id for update;

  if not found or v_duel.status <> 'active' then
    return;
  end if;

  select count(*) into v_answers
  from public.duel_rounds
  where duel_id = p_duel_id and round_index = v_duel.current_round;

  if v_answers < 2 then
    return;
  end if;

  update public.duels d
  set score_one = (
        select coalesce(sum(score), 0) from public.duel_rounds
        where duel_id = p_duel_id and user_id = d.player_one
      ),
      score_two = (
        select coalesce(sum(score), 0) from public.duel_rounds
        where duel_id = p_duel_id and user_id = d.player_two
      ),
      current_round = d.current_round + 1,
      round_deadline = case
        when d.current_round + 1 < d.round_count then now() + interval '30 seconds'
        else null
      end,
      status = case
        when d.current_round + 1 >= d.round_count then 'complete'
        else 'active'
      end
  where d.id = p_duel_id
  returning * into v_duel;

  if v_duel.status = 'complete' then
    update public.duels
    set winner = case
      when score_one > score_two then player_one
      when score_two > score_one then player_two
      else null
    end
    where id = p_duel_id;
  end if;
end;
$$;

/**
 * Scores a duel guess. The deadline check is server-side, so a player cannot
 * stall past the timer and then submit.
 */
create or replace function public.submit_duel_guess(
  p_duel_id uuid,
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
  v_duel public.duels;
  v_item public.items;
  v_score int;
  v_bust boolean;
  v_bullseye boolean;
begin
  select * into v_duel from public.duels where id = p_duel_id;

  if not found or v_uid not in (v_duel.player_one, coalesce(v_duel.player_two, v_duel.player_one)) then
    raise exception 'You are not in this duel' using errcode = '42501';
  end if;

  if v_duel.status <> 'active' then
    raise exception 'This duel is not active';
  end if;

  if p_round_index <> v_duel.current_round then
    raise exception 'That round has already closed';
  end if;

  -- One second of slack absorbs network latency without letting anyone stall.
  if v_duel.round_deadline is not null and now() > v_duel.round_deadline + interval '1 second' then
    perform public.resolve_duel_timeouts(p_duel_id);
    raise exception 'Time is up for this round';
  end if;

  if p_start_year is null or p_end_year is null
     or p_start_year > p_end_year
     or p_start_year < 1970 or p_end_year > 2025 then
    raise exception 'Pick a range between 1970 and 2025' using errcode = '22023';
  end if;

  select * into v_item from public.items where id = v_duel.item_ids[p_round_index + 1];

  select score, bust, bullseye into v_score, v_bust, v_bullseye
  from public.score_range(p_start_year, p_end_year, v_item.target_year);

  insert into public.duel_rounds (
    duel_id, round_index, user_id, start_year, end_year,
    target_year, score, bust, bullseye
  )
  values (
    p_duel_id, p_round_index, v_uid, p_start_year, p_end_year,
    v_item.target_year, v_score, v_bust, v_bullseye
  )
  on conflict (duel_id, round_index, user_id) do nothing;

  perform public.advance_duel(p_duel_id);

  return jsonb_build_object(
    'target_year', v_item.target_year,
    'score', v_score,
    'bust', v_bust,
    'bullseye', v_bullseye,
    'duel', public.duel_state(p_duel_id)
  );
end;
$$;

/** Awards zeroes to anyone who let the clock run out, then advances. */
create or replace function public.resolve_duel_timeouts(p_duel_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_duel public.duels;
  v_item public.items;
  v_player uuid;
begin
  select * into v_duel from public.duels where id = p_duel_id;

  if not found then
    raise exception 'Duel not found';
  end if;

  if v_duel.status = 'active'
     and v_duel.round_deadline is not null
     and now() > v_duel.round_deadline then

    select * into v_item from public.items where id = v_duel.item_ids[v_duel.current_round + 1];

    foreach v_player in array array[v_duel.player_one, v_duel.player_two] loop
      if v_player is not null then
        insert into public.duel_rounds (
          duel_id, round_index, user_id, start_year, end_year,
          target_year, score, bust, bullseye, timed_out
        )
        values (
          p_duel_id, v_duel.current_round, v_player, null, null,
          v_item.target_year, 0, true, false, true
        )
        on conflict (duel_id, round_index, user_id) do nothing;
      end if;
    end loop;

    perform public.advance_duel(p_duel_id);
  end if;

  return public.duel_state(p_duel_id);
end;
$$;

grant execute on function public.join_duel() to authenticated;
grant execute on function public.leave_duel(uuid) to authenticated;
grant execute on function public.duel_state(uuid) to authenticated;
grant execute on function public.submit_duel_guess(uuid, int, int, int) to authenticated;
grant execute on function public.resolve_duel_timeouts(uuid) to authenticated;
revoke execute on function public.advance_duel(uuid) from anon, authenticated;

-- Realtime authorization for the private `duel:<id>` broadcast channels. Without
-- these policies the channels reject subscribers.
create policy "duel participants receive broadcasts"
  on realtime.messages for select
  to authenticated
  using (
    realtime.topic() like 'duel:%'
    and exists (
      select 1 from public.duels d
      where d.id::text = split_part(realtime.topic(), ':', 2)
        and (d.player_one = (select auth.uid()) or d.player_two = (select auth.uid()))
    )
  );

create policy "duel participants send broadcasts"
  on realtime.messages for insert
  to authenticated
  with check (
    realtime.topic() like 'duel:%'
    and exists (
      select 1 from public.duels d
      where d.id::text = split_part(realtime.topic(), ':', 2)
        and (d.player_one = (select auth.uid()) or d.player_two = (select auth.uid()))
    )
  );
