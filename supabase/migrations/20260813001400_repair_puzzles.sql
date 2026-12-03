/**
 * Puzzles are built ahead of time, so unpublishing an item leaves it sitting in
 * dates that were already generated. This rebuilds any future puzzle that points
 * at something no longer publishable.
 *
 * Dates that already have sessions are left alone: changing a puzzle underneath
 * players who have started it would invalidate their scores. Those have to be
 * handled by republishing the item or letting the day pass.
 */
create or replace function public.repair_daily_puzzles()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date;
  v_fixed int := 0;
begin
  for v_date in
    select p.puzzle_date
    from public.daily_puzzles p
    where p.puzzle_date >= current_date
      and exists (
        select 1
        from unnest(p.item_ids) as t(item_id)
        join public.items i on i.id = t.item_id
        where i.status <> 'published'
      )
      and not exists (
        select 1 from public.game_sessions s where s.puzzle_date = p.puzzle_date
      )
    order by p.puzzle_date
  loop
    delete from public.daily_puzzles where puzzle_date = v_date;
    perform public.generate_daily_puzzle(v_date);
    v_fixed := v_fixed + 1;
  end loop;

  return v_fixed;
end;
$$;

revoke execute on function public.repair_daily_puzzles() from anon, authenticated;
grant execute on function public.repair_daily_puzzles() to service_role;
