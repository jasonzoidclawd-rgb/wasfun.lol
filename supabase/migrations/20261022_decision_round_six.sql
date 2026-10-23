-- 26.21 K/DA Headliner: each photocard reward grants an extra augment screen,
-- and a player has seen six in one game, so a member decision can be for a
-- sixth pick. Widen the round check from 1-5.
alter table public.decision_sessions
  drop constraint if exists decision_sessions_round_check;
alter table public.decision_sessions
  add constraint decision_sessions_round_check check (round between 1 and 6);
