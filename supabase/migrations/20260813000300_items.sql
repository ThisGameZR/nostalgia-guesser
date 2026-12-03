create type public.item_status as enum ('draft', 'published', 'archived');

create table public.items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  blurb text,
  target_year int not null check (target_year between 1970 and 2025),
  image_path text not null,
  category text not null default 'misc',
  era text generated always as (
    case
      when target_year < 1980 then '70s'
      when target_year < 1990 then '80s'
      when target_year < 2000 then '90s'
      when target_year < 2010 then '2000s'
      when target_year < 2020 then '2010s'
      else '2020s'
    end
  ) stored,
  source_url text,
  license text,
  attribution text,
  status public.item_status not null default 'draft',
  submitted_by uuid references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index items_published_idx on public.items (status) where status = 'published';
create index items_era_idx on public.items (era) where status = 'published';

alter table public.items enable row level security;

-- Only admins may read the base table, because it holds target_year. Everyone
-- else goes through items_public or the game RPCs.
create policy "admins read items"
  on public.items for select
  using (public.is_admin());

create policy "admins write items"
  on public.items for all
  using (public.is_admin())
  with check (public.is_admin());

-- Deliberately omits target_year and era: both would hand the answer to anyone
-- who opened the network tab.
create view public.items_public
with (security_invoker = false) as
  select id, name, blurb, image_path, category, source_url, license, attribution
  from public.items
  where status = 'published';

revoke all on public.items from anon, authenticated;
grant select on public.items to authenticated;
grant select on public.items_public to anon, authenticated;

insert into storage.buckets (id, name, public)
values ('items', 'items', true)
on conflict (id) do nothing;

create policy "item images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'items');

create policy "admins manage item images"
  on storage.objects for all
  using (bucket_id = 'items' and public.is_admin())
  with check (bucket_id = 'items' and public.is_admin());
