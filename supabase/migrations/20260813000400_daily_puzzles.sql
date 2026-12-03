create table public.daily_puzzles (
  puzzle_date date primary key,
  puzzle_number int not null unique,
  item_ids uuid[] not null,
  created_at timestamptz not null default now(),
  constraint daily_puzzles_five_rounds check (array_length(item_ids, 1) = 5)
);

alter table public.daily_puzzles enable row level security;

-- The puzzle itself is public knowledge; only the answers are secret, and those
-- live in items.
create policy "daily puzzles are readable by everyone"
  on public.daily_puzzles for select
  using (true);

revoke all on public.daily_puzzles from anon, authenticated;
grant select on public.daily_puzzles to anon, authenticated;

/**
 * Picks five published items for a date. Ordering by a hash of item id plus the
 * date is deterministic, so regenerating a given day always yields the same
 * puzzle, which is what makes the worldwide-identical guarantee hold.
 */
create or replace function public.generate_daily_puzzle(p_date date)
returns public.daily_puzzles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.daily_puzzles;
  v_ids uuid[];
  v_recent uuid[];
begin
  select * into v_row from public.daily_puzzles where puzzle_date = p_date;
  if found then
    return v_row;
  end if;

  select coalesce(array_agg(recent_id), '{}'::uuid[])
  into v_recent
  from (
    select unnest(item_ids) as recent_id
    from public.daily_puzzles
    where puzzle_date > p_date - 60
  ) s;

  select array_agg(id) into v_ids
  from (
    select id from public.items
    where status = 'published' and not (id = any (v_recent))
    order by md5(id::text || p_date::text)
    limit 5
  ) t;

  -- While the library is small the 60-day cooldown can starve the pool.
  if v_ids is null or array_length(v_ids, 1) < 5 then
    select array_agg(id) into v_ids
    from (
      select id from public.items
      where status = 'published'
      order by md5(id::text || p_date::text)
      limit 5
    ) t;
  end if;

  if v_ids is null or array_length(v_ids, 1) < 5 then
    raise exception 'Need at least 5 published items to build the puzzle for %', p_date;
  end if;

  insert into public.daily_puzzles (puzzle_date, puzzle_number, item_ids)
  values (p_date, (p_date - date '2026-01-01') + 1, v_ids)
  on conflict (puzzle_date) do nothing;

  select * into v_row from public.daily_puzzles where puzzle_date = p_date;
  return v_row;
end;
$$;

/** Builds today plus the next p_days days so a cron hiccup never breaks play. */
create or replace function public.ensure_daily_puzzles(p_days int default 7)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date;
  v_count int := 0;
begin
  for v_date in
    select (current_date + offs)::date
    from generate_series(-1, greatest(p_days, 1)) as offs
  loop
    perform public.generate_daily_puzzle(v_date);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.generate_daily_puzzle(date) from anon, authenticated;
revoke execute on function public.ensure_daily_puzzles(int) from anon, authenticated;
