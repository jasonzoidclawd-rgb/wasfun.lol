-- Match store, second step: what only our overlay can see and ARAMKit cannot
-- (docs: /mnt/project-files/data-gaps-2026-11-14/aramkit-gaps.zh-TW.md).
--
-- 1. Play-style numbers per player from the client's game page: damage taken
--    and mitigated, healing and shielding on teammates, crowd control, gold,
--    level. ARAMKit only has them as champion averages, never per augment.
-- 2. The grade the overlay showed on each card of a pick screen, and which
--    grade table it came from, so the site can check its own grades against
--    how games went.
-- 3. A view of every augment a player saw during a pick, rerolled-away cards
--    included and each card counted once, so "how often was it offered /
--    taken" counts what players really saw.
--
-- Every column is nullable: overlays older than 0.3.8 send none of it, and a
-- missing number is unknown, never zero. Internal rung of the disclosure
-- ladder as before: service-role only, no account, device or player named.

alter table public.telemetry_participants
  add column if not exists damage_taken integer,
  add column if not exists damage_self_mitigated integer,
  add column if not exists heals_on_teammates integer,
  add column if not exists damage_shielded_on_teammates integer,
  add column if not exists time_ccing_others integer,
  add column if not exists gold_earned integer,
  add column if not exists champ_level smallint;

alter table public.telemetry_round_choices
  -- Lined up with offered_augment_slugs; '' where the card showed no grade.
  add column if not exists shown_tiers text[],
  -- e.g. 'aramkit:26.22:2026-11-14' (the site's tiers) or 'bundled:<data version>'.
  add column if not exists tier_version text;

-- One row per augment a player saw during one pick, however many screens it
-- was on. A per-card reroll keeps the other two cards, so counting screens
-- would count those again; this counts each card once per pick.
-- `on_final_screen` false = it was rerolled away. `taken` is null when the
-- pick is not known. `shown_tier` is the grade it showed on the final screen.
-- `contributor_won` is the result of the player who saw it.
create or replace view public.telemetry_augment_offers
with (security_invoker = true) as
with cards as (
  select r.game_hash, r.round, card.slug, true as final_screen, card.pos::integer as position
  from public.telemetry_round_choices r
  cross join lateral unnest(r.offered_augment_slugs) with ordinality as card(slug, pos)
  where card.slug <> ''
  union all
  select r.game_hash, r.round, card.slug, false as final_screen, null::integer as position
  from public.telemetry_round_choices r
  cross join lateral jsonb_array_elements(r.rerolled_from) as screen(cards)
  cross join lateral jsonb_array_elements_text(screen.cards) as card(slug)
  where card.slug is not null and card.slug <> ''
),
seen as (
  select game_hash, round, slug, bool_or(final_screen) as on_final_screen, max(position) as position
  from cards
  group by game_hash, round, slug
)
select
  s.game_hash,
  m.patch,
  s.round,
  s.slug as augment_slug,
  s.on_final_screen,
  case
    when r.selected_augment_slug is null then null
    else r.selected_augment_slug = s.slug
  end as taken,
  case when s.position is null then null else nullif(r.shown_tiers[s.position], '') end as shown_tier,
  r.tier_version,
  r.ocr_confidence,
  p.won as contributor_won
from seen s
join public.telemetry_round_choices r on r.game_hash = s.game_hash and r.round = s.round
join public.telemetry_matches m on m.game_hash = s.game_hash
left join public.telemetry_participants p
  on p.game_hash = s.game_hash and p.slot = m.contributor_slot;

revoke all on public.telemetry_augment_offers from anon, authenticated;
