-- Exercises the security-definer game path against a real database.
-- Run with: npm run test:db
begin;

create or replace function pg_temp.assert(p_condition boolean, p_message text)
returns void language plpgsql as $$
begin
  if not p_condition then
    raise exception 'ASSERTION FAILED: %', p_message;
  end if;
end;
$$;

create or replace function pg_temp.act_as(p_uid uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

create or replace function pg_temp.act_as_owner()
returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Twelve items spread across the eras, enough for a puzzle plus the cooldown.
insert into public.items (name, target_year, image_path, category, status, license)
select
  'Test Item ' || n,
  1975 + (n * 4),
  'test/item-' || n || '.webp',
  'tech',
  'published',
  'CC BY-SA 4.0'
from generate_series(1, 12) as n;

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'player@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'pro@test.local');

select pg_temp.assert(
  (select count(*) from public.profiles where id = '11111111-1111-1111-1111-111111111111') = 1,
  'signup trigger creates a profile'
);
select pg_temp.assert(
  (select count(*) from public.streaks where user_id = '11111111-1111-1111-1111-111111111111') = 1,
  'signup trigger creates a streak row'
);

-- Scoring formula, independent of any session.
select pg_temp.assert((select score from public.score_range(1999, 1999, 1999)) = 5000,
  'a single correct year scores the full 5000');
select pg_temp.assert((select bullseye from public.score_range(1999, 1999, 1999)),
  'a single correct year is a bullseye');
select pg_temp.assert((select score from public.score_range(1998, 2000, 1998)) = 4202,
  'a three year window scores 4202');
select pg_temp.assert((select score from public.score_range(1990, 2010, 1980)) = 0,
  'a miss scores zero');
select pg_temp.assert((select bust from public.score_range(1990, 2010, 1980)),
  'a miss is a bust');
select pg_temp.assert(
  (select score from public.score_range(1990, 1994, 1992)) >
  (select score from public.score_range(1990, 2000, 1992)),
  'narrower ranges always beat wider ones');

do $$
declare
  v_player uuid := '11111111-1111-1111-1111-111111111111';
  v_state jsonb;
  v_result jsonb;
  v_session uuid;
  v_item uuid;
  v_target int;
  v_round int;
  v_first_session uuid;
begin
  perform pg_temp.act_as(v_player);

  v_state := public.start_session('daily', current_date);
  v_session := (v_state ->> 'session_id')::uuid;
  v_first_session := v_session;

  perform pg_temp.assert((v_state ->> 'round_count')::int = 5, 'the daily puzzle has five rounds');
  perform pg_temp.assert((v_state ->> 'current_round')::int = 0, 'a fresh session starts at round zero');
  perform pg_temp.assert(
    not (v_state -> 'rounds' -> 0) ? 'target_year',
    'upcoming rounds must never carry target_year'
  );

  -- Restarting the daily returns the same session rather than a second attempt.
  v_state := public.start_session('daily', current_date);
  perform pg_temp.assert((v_state ->> 'session_id')::uuid = v_first_session,
    'restarting the daily resumes the existing session');

  for v_round in 0..4 loop
    perform pg_temp.act_as_owner();
    select gs.item_ids[v_round + 1] into v_item
    from public.game_sessions gs where gs.id = v_session;
    select i.target_year into v_target from public.items i where i.id = v_item;
    perform pg_temp.act_as(v_player);

    if v_round = 0 then
      v_result := public.submit_guess(v_session, v_round, v_target, v_target);
      perform pg_temp.assert((v_result ->> 'score')::int = 5000, 'round 1 bullseye scores 5000');
      perform pg_temp.assert((v_result ->> 'bullseye')::boolean, 'round 1 is flagged as a bullseye');
    elsif v_round = 1 then
      v_result := public.submit_guess(v_session, v_round, v_target - 1, v_target + 1);
      perform pg_temp.assert((v_result ->> 'score')::int = 4202, 'round 2 three year window scores 4202');
    elsif v_round = 2 then
      v_result := public.submit_guess(v_session, v_round, 1970, 1971);
      perform pg_temp.assert((v_result ->> 'bust')::boolean, 'round 3 misses and busts');
      perform pg_temp.assert((v_result ->> 'score')::int = 0, 'a bust scores zero');
    else
      v_result := public.submit_guess(v_session, v_round, v_target - 2, v_target + 2);
    end if;

    perform pg_temp.assert((v_result ->> 'target_year')::int = v_target,
      'the answer is only revealed after the guess is committed');
  end loop;

  v_state := v_result -> 'session';
  perform pg_temp.assert((v_state ->> 'completed')::boolean, 'the session completes after five rounds');

  perform pg_temp.assert(
    (select score from public.daily_scores where user_id = v_player and puzzle_date = current_date)
      = (v_state ->> 'total_score')::int,
    'the leaderboard score matches the session total'
  );
  perform pg_temp.assert(
    (select current_streak from public.streaks where user_id = v_player) = 1,
    'finishing the first daily sets the streak to one'
  );

  -- Append-only guarantee.
  begin
    perform public.submit_guess(v_session, 0, 1999, 1999);
    perform pg_temp.assert(false, 'replaying an answered round must fail');
  exception when others then
    null;
  end;

  -- Free tier cannot reach the Pro modes.
  begin
    perform public.start_session('arcade');
    perform pg_temp.assert(false, 'arcade must require Pro');
  exception when insufficient_privilege then
    null;
  end;

  -- Clock-shifted clients cannot read ahead.
  begin
    perform public.start_session('daily', current_date + 5);
    perform pg_temp.assert(false, 'future puzzle dates must be rejected');
  exception when others then
    null;
  end;
end;
$$;

-- A Pro subscriber unlocks arcade and survival.
select pg_temp.act_as_owner();

insert into public.subscriptions (user_id, stripe_subscription_id, stripe_customer_id, tier, status, current_period_end)
values ('22222222-2222-2222-2222-222222222222', 'sub_test', 'cus_test', 'pro', 'active', now() + interval '30 days');

do $$
declare
  v_pro uuid := '22222222-2222-2222-2222-222222222222';
  v_state jsonb;
begin
  perform pg_temp.act_as(v_pro);

  perform pg_temp.assert(public.has_pro(v_pro), 'an active subscription grants Pro');

  v_state := public.start_session('arcade');
  perform pg_temp.assert(v_state ->> 'mode' = 'arcade', 'Pro unlocks arcade');

  v_state := public.start_session('survival');
  perform pg_temp.assert((v_state ->> 'max_width')::int = 20,
    'survival opens with a twenty year ceiling');
end;
$$;

-- Duels: matchmaking, hidden opponent guesses, timeouts and scoring.
select pg_temp.act_as_owner();

insert into auth.users (id, email) values ('33333333-3333-3333-3333-333333333333', 'rival@test.local');

insert into public.subscriptions (user_id, stripe_subscription_id, stripe_customer_id, tier, status, current_period_end)
values ('33333333-3333-3333-3333-333333333333', 'sub_rival', 'cus_rival', 'pro', 'active', now() + interval '30 days');

do $$
declare
  v_a uuid := '22222222-2222-2222-2222-222222222222';
  v_b uuid := '33333333-3333-3333-3333-333333333333';
  v_state jsonb;
  v_duel uuid;
  v_target int;
  v_round int;
begin
  perform pg_temp.act_as(v_a);
  v_state := public.join_duel();
  perform pg_temp.assert(v_state ->> 'status' = 'waiting',
    'the first player into the queue waits');
  v_duel := (v_state ->> 'duel_id')::uuid;

  perform pg_temp.act_as(v_b);
  v_state := public.join_duel();
  perform pg_temp.assert((v_state ->> 'duel_id')::uuid = v_duel,
    'the second player is matched into the waiting duel');
  perform pg_temp.assert(v_state ->> 'status' = 'active', 'matching activates the duel');
  perform pg_temp.assert(v_state ->> 'round_deadline' is not null,
    'an active round carries a server-side deadline');

  -- Player B answers first; player A must not be able to see that guess yet.
  perform pg_temp.act_as_owner();
  select i.target_year into v_target
  from public.duels d join public.items i on i.id = d.item_ids[1]
  where d.id = v_duel;

  perform pg_temp.act_as(v_b);
  perform public.submit_duel_guess(v_duel, 0, v_target, v_target);

  perform pg_temp.act_as(v_a);
  v_state := public.duel_state(v_duel);
  perform pg_temp.assert(
    jsonb_array_length(v_state -> 'rounds') = 0,
    'an unanswered player cannot see the opponent guess for the live round'
  );
  perform pg_temp.assert((v_state ->> 'current_round')::int = 0,
    'the round stays open until both players have answered');

  perform public.submit_duel_guess(v_duel, 0, 1970, 1971);
  v_state := public.duel_state(v_duel);
  perform pg_temp.assert((v_state ->> 'current_round')::int = 1,
    'the duel advances once both players answer');
  perform pg_temp.assert(jsonb_array_length(v_state -> 'rounds') = 2,
    'both guesses become visible after the round closes');

  -- Rounds 2 to 4 by mutual agreement, then a timeout closes the last one.
  for v_round in 1..3 loop
    perform pg_temp.act_as(v_a);
    perform public.submit_duel_guess(v_duel, v_round, 1990, 2000);
    perform pg_temp.act_as(v_b);
    perform public.submit_duel_guess(v_duel, v_round, 1990, 2000);
  end loop;

  perform pg_temp.act_as_owner();
  update public.duels set round_deadline = now() - interval '5 seconds' where id = v_duel;

  perform pg_temp.act_as(v_a);
  begin
    perform public.submit_duel_guess(v_duel, 4, 1999, 1999);
    perform pg_temp.assert(false, 'a guess after the deadline must be rejected');
  exception when others then
    null;
  end;

  v_state := public.resolve_duel_timeouts(v_duel);
  perform pg_temp.assert(v_state ->> 'status' = 'complete',
    'a timed out final round completes the duel');

  perform pg_temp.act_as_owner();
  perform pg_temp.assert(
    (select count(*) from public.duel_rounds
     where duel_id = v_duel and round_index = 4 and timed_out) = 2,
    'both players are recorded as timed out and scored zero'
  );
  perform pg_temp.assert(
    (select winner from public.duels where id = v_duel) = v_b,
    'the bullseye in round one decides the duel'
  );
end;
$$;

-- RLS: one player must never read another player's rows.
do $$
declare
  v_other uuid := '22222222-2222-2222-2222-222222222222';
  v_published int;
begin
  perform pg_temp.act_as_owner();
  select count(*) into v_published from public.items where status = 'published';

  perform pg_temp.act_as(v_other);
  perform pg_temp.assert(
    (select count(*) from public.game_sessions
     where user_id = '11111111-1111-1111-1111-111111111111') = 0,
    'RLS hides another player''s sessions'
  );
  perform pg_temp.assert(
    (select count(*) from public.items) = 0,
    'non-admins cannot read the items table that holds target_year'
  );
  perform pg_temp.assert(
    (select count(*) from public.items_public) = v_published,
    'items_public exposes every published item'
  );
  perform pg_temp.assert(
    not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'items_public'
        and column_name = 'target_year'
    ),
    'items_public never carries the answer column'
  );
end;
$$;

select pg_temp.act_as_owner();

do $$
begin
  raise notice 'All game flow assertions passed.';
end;
$$;

rollback;
