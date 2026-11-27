-- Close what an anonymous caller could still reach through Supabase's public
-- API on 2026-11-27 (red-team test, role anon, rolled-back transaction):
--
-- * public.model_release_versions is a SECURITY DEFINER view owned by
--   postgres (BYPASSRLS) and auto-updatable, and Supabase's default privileges
--   gave anon and authenticated every table privilege on it. Anyone holding
--   the site's public anon key could UPDATE or DELETE the active row of
--   model_releases through it, past that table's admin-only RLS. The
--   20260702 migration's `revoke all ... from public` never took the default
--   grants away, and 20261110 (anon only, never applied to production) left
--   authenticated writable.
-- * finalize_trial_credit and redeem_invite were executable by anon. The app
--   calls finalize with the service client and redeem with the signed-in
--   user's client. (handle_new_user is left alone: it is a trigger function,
--   so a direct RPC call fails, and sign-up must keep working.)
--
-- The view stays readable by signed-in accounts (version chip fields only).
-- Idempotent: safe to run twice, and skips an object that is not there.

do $$
begin
  if to_regclass('public.model_release_versions') is not null then
    revoke all on public.model_release_versions from anon;
    revoke insert, update, delete, truncate, references, trigger
      on public.model_release_versions from authenticated;
  end if;

  if to_regprocedure('public.finalize_trial_credit(text, integer)') is not null then
    revoke execute on function public.finalize_trial_credit(text, integer) from public, anon, authenticated;
  end if;

  if to_regprocedure('public.reserve_trial_credit(uuid, text)') is not null then
    revoke execute on function public.reserve_trial_credit(uuid, text) from public, anon, authenticated;
  end if;

  if to_regprocedure('public.redeem_invite(text, uuid)') is not null then
    revoke execute on function public.redeem_invite(text, uuid) from public, anon;
    grant execute on function public.redeem_invite(text, uuid) to authenticated;
  end if;
end
$$;
