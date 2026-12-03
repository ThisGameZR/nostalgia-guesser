/**
 * Both players in a duel poll resolve_duel_timeouts, but neither is guaranteed to
 * still be on the page. This sweep is the backstop that closes rounds nobody is
 * watching and clears out queue entries whose player has walked away.
 */
create or replace function public.sweep_duels()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_duel record;
  v_swept int := 0;
begin
  for v_duel in
    select id from public.duels
    where status = 'active'
      and round_deadline is not null
      and now() > round_deadline + interval '2 seconds'
  loop
    perform public.resolve_duel_timeouts(v_duel.id);
    v_swept := v_swept + 1;
  end loop;

  update public.duels
  set status = 'abandoned'
  where status = 'waiting'
    and created_at < now() - interval '5 minutes';

  return v_swept;
end;
$$;

revoke execute on function public.sweep_duels() from anon, authenticated;
grant execute on function public.sweep_duels() to service_role;

-- pg_cron is not present in every environment, so scheduling is best effort. The
-- /api/cron/puzzles route covers hosts that drive schedules from outside the db.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron';
    execute $cron$
      select cron.schedule(
        'ensure-daily-puzzles',
        '5 0 * * *',
        'select public.ensure_daily_puzzles(7)'
      )
    $cron$;
    execute $cron$
      select cron.schedule('sweep-duels', '* * * * *', 'select public.sweep_duels()')
    $cron$;
  end if;
exception when others then
  raise notice 'Skipping pg_cron scheduling: %', sqlerrm;
end;
$$;
