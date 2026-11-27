import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// 20261127_revoke_client_table_writes.sql takes INSERT/UPDATE/DELETE away
// from anon and authenticated. That is safe only while no app code writes a
// table through the visitor's own Supabase client.
const root = process.cwd();
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(root, dir)).flatMap((name) => {
    const rel = path.join(dir, name);
    if (statSync(path.join(root, rel)).isDirectory()) return name === "__tests__" ? [] : sourceFiles(rel);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [rel] : [];
  });
}

const WRITE = /\.(insert|update|upsert)\(|\.delete\(\)/;
const USER_CLIENT = /await createClient\(\)|createBrowserClient|@\/lib\/supabase\/client/;

describe("client table writes", () => {
  test("the migration revokes writes from both public roles and keeps only the profiles policy's grant", () => {
    const sql = read("supabase/migrations/20261127_revoke_client_table_writes.sql");
    expect(sql).toContain("revoke insert, update, delete, truncate, references, trigger on %s from anon, authenticated");
    expect(sql).toContain("revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated");
    expect(sql.match(/^\s*grant /gm)).toEqual(["    grant "]);
    expect(sql).toContain("grant update on public.profiles to authenticated");
  });

  test("every table write in the app goes through the service client", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles("src")) {
      const text = read(file);
      // A statement chain from a .from("table") call to its write method.
      for (const m of text.matchAll(/(\w+)\s*\.from\("[a-z_]+"\)[^;]*?(\.(insert|update|upsert)\(|\.delete\(\))/g)) {
        const name = m[1];
        const decl = new RegExp(`(?:const|let)\\s+${name}\\s*=\\s*([^;\\n]+)`).exec(text.slice(0, m.index));
        const param = new RegExp(`\\(\\s*${name}\\s*:\\s*Service\\b`).test(text) && /type Service = ReturnType<typeof createServiceClient>/.test(text);
        const init = decl?.[1] ?? "";
        if (USER_CLIENT.test(init) || (!init.includes("createServiceClient") && !param)) offenders.push(`${file}: ${name}`);
      }
      if (USER_CLIENT.test(text) && WRITE.test(text) && !text.includes("createServiceClient")) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });
});
