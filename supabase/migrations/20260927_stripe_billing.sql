-- Stripe billing (Broadcast phase 3).
-- Invariants (pinned by src/lib/__tests__/billing.test.ts):
--   * RLS on every table; users read their own rows only; users never write.
--   * Only the service role (the signed Stripe webhook and the checkout route)
--     writes here and grants the linked entitlement.
--   * A subscription maps to at most one entitlement row (unique
--     entitlements.billing_subscription_id, below): a trial, a paid invoice
--     or a paid checkout extends it to the paid-through date plus a short
--     grace; other active/past_due events hold it;
--     canceled/unpaid/incomplete_expired/paused revoke it.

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

-- ── Entitlement ↔ subscription link (race- and order-safe) ──────────────────
-- One subscription owns at most one entitlement row: concurrent webhooks for
-- the same subscription converge on it (unique), and each update applies only
-- when its Stripe event is newer than the one the row last saw
-- (billing_event_at), in one statement. `revoked_by` records who revoked a
-- row; billing never re-activates a row an admin revoked.
alter table public.entitlements
  add column billing_subscription_id text unique,
  add column billing_event_at timestamptz,
  add column revoked_by text check (revoked_by in ('admin', 'billing'));
