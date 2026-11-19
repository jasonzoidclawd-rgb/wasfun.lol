-- Decision history is written by the server only, and each row is bounded.
--
-- 20260613_membership_platform.sql let any signed-in account insert its own
-- decision_sessions and decision_feedback rows straight through the public
-- API (RLS checked only user_id = auth.uid()), with unbounded jsonb. An
-- account that never had a membership could fill the database. The app writes
-- sessions from /api/decision/evaluate with the service client after the
-- entitlement check (src/lib/api/deps.ts), and nothing writes feedback yet, so
-- neither insert policy is needed. Reads stay self-only.
--
-- Checked on production 2026-11-18: both insert policies present, both tables
-- empty, so the constraints validate. Idempotent.

drop policy if exists "decision sessions are self-insertable" on public.decision_sessions;
drop policy if exists "feedback is self-insertable" on public.decision_feedback;

alter table public.decision_sessions
  drop constraint if exists decision_sessions_context_size,
  drop constraint if exists decision_sessions_result_size,
  drop constraint if exists decision_sessions_text_size;
alter table public.decision_sessions
  add constraint decision_sessions_context_size check (pg_column_size(context) <= 32768),
  add constraint decision_sessions_result_size check (pg_column_size(result_summary) <= 32768),
  add constraint decision_sessions_text_size
    check (length(model_version) <= 64 and length(champion_slug) <= 64);

alter table public.decision_feedback
  drop constraint if exists decision_feedback_reason_size;
alter table public.decision_feedback
  add constraint decision_feedback_reason_size check (reason is null or length(reason) <= 2000);
