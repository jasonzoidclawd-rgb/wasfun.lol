-- Stat panel readings (owner request 2026-12-19, "reverse engineer the
-- engine"): the game's damage and stacking rules run on Riot's servers and are
-- not in the game files, but the game reports the stat panel it computed for
-- the local player on its public Live Client Data endpoint
-- (activeplayer.championStats). The overlay keeps that reading, with the items
-- and runes held then, at each augment screen and at the end of the game, so
-- questions such as "does crit chance read past 100%" or "what is the base crit
-- multiplier" are answered by the engine's own numbers.
--
-- 1. telemetry_round_choices.live_stats: the reading when the screen was
--    first seen.
-- 2. telemetry_participants.live_stats: the uploader's last reading of the
--    game, on their own row only (the other nine rows stay null).
--
-- Shape: {"champLevel":16,"gameSeconds":912,"itemIds":[3031],"runeIds":[8008],
--         "stats":{"critChance":1,"critDamage":230,...}}; numbers only, no
-- player name or id (src/lib/telemetry/validate.ts parseStatSample).
--
-- Nullable: older uploads never sent them, and a missing reading is unknown.
-- src/lib/telemetry/store-rows.ts names the columns only when an upload sent a
-- reading, but scripts/bigquery_mirror.py reads them on every run.
--
-- Apply BEFORE merging the change that reads them: the hourly BigQuery copy
-- runs from main and fails on a missing column.

alter table public.telemetry_round_choices
  add column if not exists live_stats jsonb;

alter table public.telemetry_participants
  add column if not exists live_stats jsonb;
