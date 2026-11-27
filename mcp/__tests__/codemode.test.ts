import { describe, expect, it } from "vitest";
import { Vault } from "../runtime/pii.ts";
import { isReadOnlySql, refusal } from "../runtime/policy.ts";
import { oneLine, tsType } from "../runtime/generate.ts";
import { searchTools, type ToolEntry } from "../search_tools.ts";
import { sinceDate } from "../skills/gmail-action-items/daily.ts";

describe("PII placeholders", () => {
  it("replaces emails, phones and header names, and maps them back only on detokenize", () => {
    const v = new Vault();
    const out = v.tokenize({
      from: "Jane Doe <jane.doe@example.com>",
      snippet: "call +886 912-345-678 or 0912345678, mail jane.doe@example.com",
      id: "18c2f0a9b1d3e4f5", date: "2026-11-26", ts: "1795669727461",
    });
    expect(out.from).toBe("[NAME_1] <[EMAIL_1]>");
    expect(out.snippet).toBe("call [PHONE_1] or [PHONE_2], mail [EMAIL_1]");
    expect(out.id).toBe("18c2f0a9b1d3e4f5");
    expect(out.date).toBe("2026-11-26");
    expect(out.ts).toBe("1795669727461");
    expect(v.detokenize({ q: "from:[EMAIL_1]" })).toEqual({ q: "from:jane.doe@example.com" });
  });

  it("tokenizes inside JSON carried as text and names next to an email field", () => {
    const v = new Vault();
    const out = v.tokenize(JSON.stringify({ name: "Jane Doe", email: "jane@example.com", table: { name: "telemetry_matches" } }));
    expect(JSON.parse(out)).toEqual({ name: "[NAME_1]", email: "[EMAIL_1]", table: { name: "telemetry_matches" } });
  });

  it("refuses unknown placeholders instead of passing them on", () => {
    expect(() => new Vault().detokenize({ to: "[EMAIL_9]" })).toThrow(/unknown placeholder/);
  });
});

describe("bridge policy", () => {
  const e = (policy: string, write: boolean, tool = "x") => ({ server: "S", tool, policy, write });
  it("follows connector settings and blocks writes unless allowed", () => {
    expect(refusal(e("default", false), "S.x", {}, new Set(), new Set())).toBeUndefined();
    expect(refusal(e("always_ask", false), "S.x", {}, new Set(), new Set())).toMatch(/approval/);
    expect(refusal(e("always_ask", false), "S.x", {}, new Set(["S.x"]), new Set())).toBeUndefined();
    expect(refusal(e("default", true), "S.x", {}, new Set(), new Set())).toMatch(/--allow-write/);
    expect(refusal(e("default", true), "S.x", {}, new Set(), new Set(["S.x"]))).toBeUndefined();
    expect(refusal(e("default", true, "execute_sql"), "S.execute_sql", { query: "select 1" }, new Set(), new Set())).toBeUndefined();
  });
  it("treats only single read statements as read-only SQL", () => {
    expect(isReadOnlySql("SELECT count(*) FROM telemetry_matches")).toBe(true);
    expect(isReadOnlySql("with a as (select 1) select * from a;")).toBe(true);
    expect(isReadOnlySql("select 1; drop table x")).toBe(false);
    expect(isReadOnlySql("delete from x")).toBe(false);
    expect(isReadOnlySql("with d as (delete from x returning *) select * from d")).toBe(false);
  });
});

describe("wrapper generator", () => {
  it("types schemas and keeps one-line descriptions", () => {
    expect(tsType({ type: "object", properties: { q: { type: "string" }, n: { type: "integer" } }, required: ["q"] }))
      .toBe("{\n  q: string;\n  n?: number;\n}");
    expect(tsType({ anyOf: [{ type: "string" }, { type: "null" }] })).toBe("string | null");
    expect(tsType({ type: "object", properties: {} })).toBe("Record<string, unknown>");
    expect(oneLine("Searches threads. Returns ids.\nMore.")).toBe("Searches threads.");
  });
});

describe("search_tools", () => {
  const cat: ToolEntry[] = [
    { server: "Gmail", tool: "search_threads", file: "", fn: "", description: "Search Gmail threads.", policy: "default", write: false, params: [], required: [] },
    { server: "Supabase", tool: "list_tables", file: "", fn: "", description: "Lists tables.", policy: "always_ask", write: false, params: [], required: [] },
  ];
  it("needs every word and ranks name hits first", () => {
    expect(searchTools("gmail search", { catalog: cat }).map((t) => t.tool)).toEqual(["search_threads"]);
    expect(searchTools("tables", { catalog: cat }).map((t) => t.tool)).toEqual(["list_tables"]);
    expect(searchTools("nothing here", { catalog: cat })).toEqual([]);
  });
});

describe("gmail-action-items daily", () => {
  it("asks Gmail for mail after yesterday's UTC date", () => {
    expect(sinceDate(new Date("2026-11-27T01:23:00Z"))).toBe("2026/11/26");
    expect(sinceDate(new Date("2026-03-01T00:10:00Z"))).toBe("2026/02/28");
  });
});
