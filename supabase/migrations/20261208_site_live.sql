-- How many people are on the website right now, for the owner's install globe
-- (owner request 2026-12-08: the globe shows overlay installs that are online
-- and must show the website's online visitors too).
--
-- One row, rewritten about once a minute by the site server
-- (src/lib/vitals/site-live.ts, started from src/instrumentation.ts) from the
-- Google Analytics 4 Realtime report the owner page /admin/vitals already
-- reads: active users in the last 30 minutes, in the last 5 minutes, and the
-- 30-minute count per country. Aggregate counts only: no visitor, session,
-- address or page is stored. A null column means Analytics did not answer
-- that part; updated_at says how old the numbers are, and the server writes
-- nothing when Analytics fails, so a stale row is visible as stale.
--
-- No account can read or write it through the public API: RLS is on with no
-- policies and anon/authenticated hold no grants. Idempotent.

create table if not exists public.site_live (
  id smallint primary key default 1 check (id = 1),
  updated_at timestamptz not null default now(),
  active_30m integer not null check (active_30m >= 0),
  active_5m integer check (active_5m is null or active_5m >= 0),
  -- [["TW", 12], ["US", 3]]: ISO 3166-1 alpha-2 and active users, 30 minutes.
  countries jsonb check (countries is null or jsonb_typeof(countries) = 'array'),
  -- Active users Analytics could not place in a country.
  unlocated integer check (unlocated is null or unlocated >= 0)
);

alter table public.site_live enable row level security;
revoke all on public.site_live from anon, authenticated;
