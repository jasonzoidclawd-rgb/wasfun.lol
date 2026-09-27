-- Stripe billing (Broadcast phase 3).
-- Invariants (pinned by src/lib/__tests__/billing.test.ts):
--   * RLS on every table; users read their own rows only; users never write.
--   * Only the service role (the signed Stripe webhook and the checkout route)
--     writes here and grants the linked entitlement.
--   * A subscription maps to exactly one entitlement row, which it moves:
--     trialing/active/past_due keep it active until the paid-through date
--     (plus a short grace); canceled/unpaid/incomplete_expired revoke it.

create table public.billing_customers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now()
);

alter table public.billing_customers enable row level security;

create policy "billing customers are self-readable"
  on public.billing_customers for select
  using (user_id = auth.uid());

create table public.billing_subscriptions (
  stripe_subscription_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  stripe_customer_id text not null,
  status text not null,
  price_id text,
  billing_interval text check (billing_interval in ('month', 'year')),
  trial_end timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  entitlement_id uuid references public.entitlements(id) on delete set null,
  -- Stripe event time of the last applied update: older events are ignored.
  last_event_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index billing_subscriptions_user_idx on public.billing_subscriptions (user_id);

alter table public.billing_subscriptions enable row level security;

create policy "billing subscriptions are self-readable"
  on public.billing_subscriptions for select
  using (user_id = auth.uid());
