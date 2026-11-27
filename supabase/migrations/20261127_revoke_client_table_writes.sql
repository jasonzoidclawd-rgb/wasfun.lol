-- Take table write privileges away from the public API roles.
--
-- Red-team check on production, 2026-11-27: Supabase's default privileges
-- gave anon and authenticated INSERT, UPDATE, DELETE and TRUNCATE on every
-- table in public (14 tables for anon, 15 for authenticated). Today RLS is
-- the only thing in the way: a zero-row PATCH on entitlements with the anon
-- key returned 204. One table that loses RLS, or one loose policy, and the
-- site's public key writes it. Nothing needs these grants: every app write
-- uses the service client (pinned by client-table-writes.test.ts), and the
-- RPCs that write (redeem_invite, finalize_trial_credit, handle_new_user,
-- refresh_member_stats) are SECURITY DEFINER, owned by postgres.
--
-- Kept: SELECT (RLS still limits reads to a caller's own rows) and UPDATE on
-- profiles for authenticated, which its "profiles are self-updatable" policy
-- uses. A future table that signed-in users must write needs its own grant.
-- Idempotent.

do $$
declare
  rel record;
begin
  for rel in
    select c.oid::regclass as name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
  loop
    execute format(
      'revoke insert, update, delete, truncate, references, trigger on %s from anon, authenticated',
      rel.name
    );
  end loop;

  if to_regclass('public.profiles') is not null then
    grant update on public.profiles to authenticated;
  end if;
end
$$;

-- New tables made by postgres (migrations, the SQL editor) start without these grants.
-- pg_default_acl on 2026-11-27 also has a supabase_admin entry for public with the same
-- grants; postgres cannot change another role's defaults, so a table supabase_admin creates
-- would still get them (the loop above clears it the next time this file runs).
alter default privileges for role postgres in schema public
  revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated;
