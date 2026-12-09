-- Two fields the augment offer-odds model needs (owner decision 2026-12-09,
-- 「兩件一起做」):
--
-- 1. telemetry_participants.summoner_spell_ids: each player's two summoner
--    spells as the client numbers them (4 = Flash), from the game page's
--    participant spell1Id / spell2Id. Flash 2 and Flashbang need Flash, so
--    without the spells their offer odds cannot be measured.
-- 2. telemetry_round_choices.champ_level: the contributor's level when the
--    overlay first saw the screen (Live Client Data). A late-started overlay
--    otherwise reports a round-2 screen as round 1.
--
-- Nullable: older uploads never sent them, and a missing value is unknown.
-- src/lib/telemetry/store-rows.ts names these columns only when an upload
-- sent the field.
--
-- Apply BEFORE merging the change that sends them (the crawler on the Mini
-- runs from main) and before re-enabling the telemetry drain: a batch naming a
-- missing column stalls the drain (incident 2026-12-01).

alter table public.telemetry_participants
  add column if not exists summoner_spell_ids integer[]
  check (summoner_spell_ids is null or cardinality(summoner_spell_ids) = 2);

alter table public.telemetry_round_choices
  add column if not exists champ_level integer
  check (champ_level is null or champ_level between 1 and 30);
