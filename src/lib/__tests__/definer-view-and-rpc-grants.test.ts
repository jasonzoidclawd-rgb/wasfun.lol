import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// Red-team test 2026-11-27: with only the site's public anon key, a caller could
// UPDATE or DELETE the active model_releases row through the SECURITY DEFINER
// view model_release_versions (owner postgres bypasses RLS), and call
// finalize_trial_credit. Supabase grants anon and authenticated every table
// privilege and EXECUTE by default, so `revoke ... from public` alone never
// closed either; each role is named explicitly.
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").toLowerCase();
// statements only: the header comment names objects it leaves alone
const migration = read("supabase/migrations/20261127_lock_definer_view_and_rpcs.sql").replace(/--.*$/gm, "");

describe("definer view and RPC grants", () => {
  test("the release view is read-only for signed-in accounts and closed to anon", () => {
    expect(migration).toContain("revoke all on public.model_release_versions from anon");
    expect(migration).toMatch(
      /revoke insert, update, delete, truncate, references, trigger\s+on public\.model_release_versions from authenticated/,
    );
    expect(migration).not.toMatch(/revoke select[^;]*model_release_versions[^;]*authenticated/);
  });

  test("trial credit RPCs are service-role only", () => {
    expect(migration).toContain(
      "revoke execute on function public.finalize_trial_credit(text, integer) from public, anon, authenticated",
    );
    expect(migration).toContain(
      "revoke execute on function public.reserve_trial_credit(uuid, text) from public, anon, authenticated",
    );
  });

  test("redeem_invite keeps working for the signed-in client the app uses", () => {
    expect(read("src/lib/api/deps.ts")).toContain('client.rpc("redeem_invite"');
    expect(migration).toContain("revoke execute on function public.redeem_invite(text, uuid) from public, anon");
    expect(migration).toContain("grant execute on function public.redeem_invite(text, uuid) to authenticated");
  });

  test("the sign-up trigger function is not touched", () => {
    expect(migration).not.toMatch(/revoke[^;]*handle_new_user/);
  });

  test("every revoke is guarded, so the migration runs on a database that lacks an object", () => {
    const revokes = migration.match(/^\s*revoke /gm) ?? [];
    const guards = migration.match(/if to_reg(class|procedure)\(/g) ?? [];
    expect(revokes.length).toBeGreaterThan(0);
    expect(guards.length).toBe(4);
  });
});
