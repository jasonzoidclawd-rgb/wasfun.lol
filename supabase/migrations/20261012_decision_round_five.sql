-- 26.21 K/DA Headliner: collecting four Photocards grants an extra augment, so
-- a member decision can be for a fifth pick. Widen the round check from 1-4.
alter table public.decision_sessions
  drop constraint if exists decision_sessions_round_check;
alter table public.decision_sessions
  add constraint decision_sessions_round_check check (round between 1 and 5);
