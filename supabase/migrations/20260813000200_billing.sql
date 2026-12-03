create type public.plan_tier as enum ('free', 'pro');

create type public.subscription_status as enum (
  'trialing', 'active', 'past_due', 'canceled',
  'incomplete', 'incomplete_expired', 'unpaid', 'paused'
);

create type public.purchase_kind as enum ('streak_repair', 'theme_pack');

create table public.customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  stripe_subscription_id text not null unique,
  stripe_customer_id text not null,
  price_id text,
  tier public.plan_tier not null default 'free',
  status public.subscription_status not null,
  cancel_at_period_end boolean not null default false,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

create index subscriptions_user_id_idx on public.subscriptions (user_id);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.purchase_kind not null,
  stripe_payment_intent_id text unique,
  sku text,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index purchases_user_unconsumed_idx
  on public.purchases (user_id, kind)
  where consumed_at is null;

-- Stripe delivers at least once and can reorder. Every handled event lands here
-- first so replays become no-ops.
create table public.stripe_events (
  id text primary key,
  type text not null,
  processed_at timestamptz not null default now()
);

alter table public.customers enable row level security;
alter table public.subscriptions enable row level security;
alter table public.purchases enable row level security;
alter table public.stripe_events enable row level security;

-- Clients read their own billing state and never write it. The Stripe webhook,
-- running with the service role, is the only writer.
create policy "users read their own subscriptions"
  on public.subscriptions for select
  using ((select auth.uid()) = user_id);

create policy "users read their own purchases"
  on public.purchases for select
  using ((select auth.uid()) = user_id);

create policy "users read their own customer row"
  on public.customers for select
  using ((select auth.uid()) = user_id);

revoke all on public.subscriptions, public.purchases, public.customers, public.stripe_events
  from anon, authenticated;
grant select on public.subscriptions, public.purchases, public.customers to authenticated;

create or replace function public.has_pro(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.subscriptions s
    where s.user_id = uid
      and s.tier = 'pro'
      and s.status in ('active', 'trialing')
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

grant execute on function public.has_pro(uuid) to anon, authenticated;
grant execute on function public.is_admin(uuid) to anon, authenticated;
