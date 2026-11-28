-- The client's game page carries one crit number per player: the biggest
-- single critical strike (`largestCriticalStrike`). The overlay read it but
-- never kept it, so the match store had no crit data at all (owner question
-- 2026-11-28). Nullable: older uploads never sent it, and a missing number is
-- unknown, never zero. Games stored before this column stay null; only their
-- match history or a saved replay still has the number.

alter table public.telemetry_participants
  add column if not exists largest_critical_strike integer;
