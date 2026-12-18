-- Riot's replay stat 2026_S2A2_Kiwi_AugmentDamage exists in 16.23 and 16.24
-- replays but is 0 for every player. Replay uploads stored those zeros as
-- augment_damage, which reads as "no augment dealt damage" instead of "unknown".
-- A game whose ten players all have 0 has no data: set them to null (a gap).
-- Idempotent. Measured 2026-12-18: 66 games, 660 rows, every value 0 (max 0).
with all_zero as (
  select game_hash
  from public.telemetry_participants
  where augment_damage is not null
  group by game_hash
  having count(*) = 10 and max(augment_damage) = 0
)
update public.telemetry_participants p
set augment_damage = null
from all_zero z
where p.game_hash = z.game_hash
  and p.augment_damage = 0;
