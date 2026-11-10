-- Supabase's default privileges grant EXECUTE and table access to anon and
-- authenticated directly, so the earlier `revoke ... from public` did not take
-- it from them. The trial-credit functions are service-role only (the app
-- calls them with the service client), and the model release view is for
-- signed-in members, not anonymous callers.
--
-- Idempotent: safe to run twice, and skips an object that is not there.

do $$
begin
  if to_regprocedure('public.reserve_trial_credit(uuid, text)') is not null then
    revoke execute on function public.reserve_trial_credit(uuid, text) from anon, authenticated;
  end if;

  if to_regprocedure('public.finalize_trial_credit(text, integer)') is not null then
    revoke execute on function public.finalize_trial_credit(text, integer) from anon, authenticated;
  end if;

  if to_regclass('public.model_release_versions') is not null then
    revoke all on public.model_release_versions from anon;
  end if;
end
$$;
