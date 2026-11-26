-- Match store, replay numbers: what neither the client's game page nor
-- ARAMKit has, read by the overlay from a replay file the player saved of
-- their own game (src/lib/telemetry/replay-stats.ts).
--
-- heals_on_teammates and damage_shielded_on_teammates already exist but were
-- always null: the client's match history has no such fields (read on the Mac
-- mini 2026-11-26: its only healing fields are totalHeal and totalUnitsHealed).
-- The replay's end-of-game stats have both, and Riot's own count of the damage
-- each player's augments dealt, stored here as augment_damage.
--
-- Nullable: most games have no saved replay, and a missing number is unknown,
-- never zero. Internal rung of the disclosure ladder as before: service-role
-- only, no account, device or player named.

alter table public.telemetry_participants
  add column if not exists augment_damage integer
    check (augment_damage is null or augment_damage >= 0);
