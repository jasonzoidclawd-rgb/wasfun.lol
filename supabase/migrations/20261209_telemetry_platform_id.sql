-- The server each uploaded game was played on (TW2, NA1, KR...), as the League
-- client names it, so collected games can be split by server (owner decision
-- 2026-12-09). Overlay sanitize.rs and scripts/lcu_crawler.py send it as
-- platformId; src/lib/telemetry/validate.ts keeps only a 2-6 character
-- upper-case code. Null for every game uploaded before this change.
--
-- Apply BEFORE re-enabling the telemetry drain or releasing an overlay that
-- sends the field: a batch naming a missing column stalls the drain
-- (incident 2026-12-01).

alter table public.telemetry_matches
  add column if not exists platform_id text
  check (platform_id is null or platform_id ~ '^[A-Z0-9]{2,6}$');

create index if not exists telemetry_matches_platform_id_idx
  on public.telemetry_matches (platform_id)
  where platform_id is not null;
