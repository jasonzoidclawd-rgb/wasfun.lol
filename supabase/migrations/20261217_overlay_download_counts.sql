-- Overlay downloads per day, country and platform (owner request 2026-12-17:
-- "as long as chinese players get to download and we can see the data").
--
-- The website now serves the installer and the update manifest from its own
-- domain (src/lib/api/overlay-files.ts) as well as GitHub. Each request the
-- site answers adds one to a counter here: the day (UTC), the two-letter
-- country Cloudflare reports for the connection ('XX' when it does not know),
-- the platform, and what was fetched:
--   installer = a download from the website's button,
--   update    = an update archive fetched by an installed overlay,
--   manifest  = an installed overlay checking for updates (latest.json).
-- Aggregate counts only: no address, device, visitor or user agent is stored.
-- Downloads GitHub serves directly are not counted here.
--
-- Written only by the site server with the service role, through
-- count_overlay_download(); RLS on with no policies, no grants to anon or
-- authenticated. Idempotent.

create table if not exists public.overlay_download_counts (
  day date not null,
  country text not null check (country ~ '^[A-Z]{2}$'),
  platform text not null check (platform in ('windows', 'mac')),
  kind text not null check (kind in ('installer', 'update', 'manifest')),
  n integer not null default 0 check (n >= 0),
  primary key (day, country, platform, kind)
);

alter table public.overlay_download_counts enable row level security;
revoke all on public.overlay_download_counts from anon, authenticated;

create or replace function public.count_overlay_download(p_country text, p_platform text, p_kind text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.overlay_download_counts (day, country, platform, kind, n)
  values ((now() at time zone 'utc')::date, coalesce(p_country, 'XX'), p_platform, p_kind, 1)
  on conflict (day, country, platform, kind)
  do update set n = public.overlay_download_counts.n + 1;
$$;

revoke all on function public.count_overlay_download(text, text, text) from public, anon, authenticated;
grant execute on function public.count_overlay_download(text, text, text) to service_role;
