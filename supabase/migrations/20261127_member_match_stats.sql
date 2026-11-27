-- Member stats pages (/member-stats, src/lib/member-stats/): aggregates over
-- the match store that only the overlay collects. Read by the server with the
-- service role and shown to active members only (requireActiveEntitlement).
--
-- Counts and percentiles only: no game, slot, device or player leaves these
-- views, and no win rate (Riot bans augment win rates; `won` is never read).
-- Each row carries the count it rests on; the page hides rows below its
-- thresholds (src/lib/member-stats/thresholds.ts) instead of showing them.
--
-- Shared filters:
--   * games shorter than 5 minutes are remakes and are left out;
--   * per-minute values divide by the game's own length;
--   * damage taken and self-mitigated damage are shown as p10 / p50 / p90
--     only: their top tail holds counter artifacts (a Zilean row with 3.35M
--     damage taken against an enemy team that dealt 166k), so neither a max
--     nor a p99 of them is published, and neither is ever a record;
--   * roster-317x slugs are not augments and are left out.
-- Views, no tables: nothing new is stored. Idempotent.

-- 1. A champion's per-minute numbers by patch, for "where does a game land".
create or replace view public.member_champion_bands
with (security_invoker = true) as
with rows as (
  select
    m.patch,
    p.champion_slug,
    p.damage_to_champions * 60.0 / m.duration_seconds as dpm,
    p.damage_taken * 60.0 / m.duration_seconds as taken_pm,
    p.gold_earned * 60.0 / m.duration_seconds as gold_pm
  from public.telemetry_participants p
  join public.telemetry_matches m using (game_hash)
  where m.duration_seconds >= 300
)
select
  patch,
  champion_slug,
  count(*)::integer as games,
  percentile_cont(array[0.1, 0.5, 0.9]) within group (order by dpm) as dpm,
  count(taken_pm)::integer as taken_games,
  percentile_cont(array[0.1, 0.5, 0.9]) within group (order by taken_pm) as taken_pm,
  count(gold_pm)::integer as gold_games,
  percentile_cont(array[0.1, 0.5, 0.9]) within group (order by gold_pm) as gold_pm
from rows
group by patch, champion_slug;

revoke all on public.member_champion_bands from anon, authenticated;

-- 2. Three-card picks: how often a card was taken when a player saw it. Every
-- card seen during a pick counts once, rerolled ones included
-- (telemetry_augment_offers); picks whose choice the overlay did not read, and
-- screens read with confidence under 0.9, are left out. Two kinds of row:
-- one per augment (round null) and one per pick round (augment_slug null),
-- because per augment and round the counts are too small to show.
-- `devices` is how many overlays the rows came from, so one heavy player
-- cannot pass for many.
create or replace view public.member_augment_offer_counts
with (security_invoker = true) as
select
  o.patch,
  o.augment_slug,
  o.round,
  count(*)::integer as seen,
  count(*) filter (where o.taken)::integer as taken,
  count(distinct b.device_id)::integer as devices
from public.telemetry_augment_offers o
join public.telemetry_matches m on m.game_hash = o.game_hash
join public.telemetry_batches b on b.id = m.batch_id
where o.taken is not null
  and o.ocr_confidence >= 0.9
  and o.augment_slug !~ '^roster-317'
group by grouping sets ((o.patch, o.augment_slug), (o.patch, o.round));

revoke all on public.member_augment_offer_counts from anon, authenticated;

-- 3. Damage from augments: Riot's end-of-game count of the damage a player's
-- augments dealt (augment_damage, read from saved replays) as a share of that
-- player's damage to champions. Riot counts all of a player's augments
-- together, so a row says "players who took this augment", never "this
-- augment alone". Empty until overlays send replay numbers.
create or replace view public.member_augment_damage_share
with (security_invoker = true) as
with rows as (
  select m.patch, a.slug as augment_slug,
    p.augment_damage::numeric / p.damage_to_champions as share
  from public.telemetry_participants p
  join public.telemetry_matches m using (game_hash)
  cross join lateral unnest(p.augment_slugs) as a(slug)
  where m.duration_seconds >= 300
    and p.augment_damage is not null
    and p.damage_to_champions > 0
    and a.slug !~ '^roster-317'
)
select
  patch,
  augment_slug,
  count(*)::integer as holders,
  percentile_cont(array[0.25, 0.5, 0.75]) within group (order by share) as share
from rows
group by patch, augment_slug;

revoke all on public.member_augment_damage_share from anon, authenticated;

-- 4. Records by patch: the five highest games for each measure, each shown as
-- its champion, its value and the game's length, nothing that names a game or
-- a player. Measures whose top end holds counter artifacts (damage taken,
-- self-mitigated) are not records.
create or replace view public.member_match_records
with (security_invoker = true) as
with player as (
  select m.patch, m.duration_seconds, p.champion_slug,
    p.damage_to_champions * 60.0 / m.duration_seconds as dpm,
    p.damage_to_champions::numeric as damage,
    p.kills::numeric as kills,
    p.gold_earned * 60.0 / m.duration_seconds as gold_pm
  from public.telemetry_participants p
  join public.telemetry_matches m using (game_hash)
  where m.duration_seconds >= 300
),
game as (
  select m.patch, m.duration_seconds, sum(p.kills)::numeric as total_kills
  from public.telemetry_matches m
  join public.telemetry_participants p using (game_hash)
  where m.duration_seconds >= 300
  group by m.game_hash, m.patch, m.duration_seconds
),
measures as (
  select patch, 'dpm' as measure, champion_slug, dpm as value, duration_seconds from player
  union all
  select patch, 'damage', champion_slug, damage, duration_seconds from player
  union all
  select patch, 'kills', champion_slug, kills, duration_seconds from player
  union all
  select patch, 'gold_pm', champion_slug, gold_pm, duration_seconds from player where gold_pm is not null
  union all
  select patch, 'game_kills', null, total_kills, duration_seconds from game
  union all
  select patch, 'game_length', null, duration_seconds::numeric, duration_seconds from game
),
ranked as (
  select *, row_number() over (partition by patch, measure order by value desc, duration_seconds) as place,
    count(*) over (partition by patch, measure) as out_of
  from measures
)
select patch, measure, place::integer, champion_slug, value, duration_seconds, out_of::integer
from ranked
where place <= 5;

revoke all on public.member_match_records from anon, authenticated;
