import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// Any signed-in account (no membership needed) could insert decision rows
// straight through Supabase's public API, with unbounded jsonb: the insert
// policies only checked user_id = auth.uid(). Writes are server-only now.
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const migration = read("supabase/migrations/20261119_decision_writes_server_only.sql");

describe("decision history writes", () => {
  test("drops both client insert policies the membership migration created", () => {
    const original = read("supabase/migrations/20260613_membership_platform.sql");
    for (const policy of ["decision sessions are self-insertable", "feedback is self-insertable"]) {
      expect(original).toContain(`create policy "${policy}"`);
      expect(migration).toContain(`drop policy if exists "${policy}"`);
    }
  });

  test("bounds every client-supplied column", () => {
    for (const bound of [
      "pg_column_size(context) <= 32768",
      "pg_column_size(result_summary) <= 32768",
      "length(champion_slug) <= 64",
      "length(reason) <= 2000",
    ]) expect(migration).toContain(bound);
  });

  test("the app records sessions with the service client, after the entitlement gate", () => {
    const deps = read("src/lib/api/deps.ts");
    const recorder = deps.slice(deps.indexOf("recordSession:"), deps.indexOf('from("decision_sessions")'));
    expect(recorder).toContain("createServiceClient()");
    expect(recorder).not.toContain("await createClient()");
  });
});
