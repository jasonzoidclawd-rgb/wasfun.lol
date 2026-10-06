import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

/**
 * A handoff or plan with no lifecycle silently becomes authority (a stale
 * "ON EVERY RUN: exit" prompt outlived its milestone). docs/README.md is the
 * index; every governed doc must be listed with one of the six statuses.
 */
const root = process.cwd();
const DIRS = ["handoffs", "plans", "design", "operations", "pipeline"];
const STATUSES = [
  "CURRENT STANDING CONTRACT",
  "CURRENT OPERATIONAL HANDOFF",
  "DRAFT / FUTURE PLAN",
  "RESEARCH / EVIDENCE ONLY",
  "HISTORICAL RECORD",
  "SUPERSEDED",
];

const walk = (dir: string): string[] =>
  readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith(".md") ? [`${dir}/${e.name}`] : [],
  );

const index = readFileSync(path.join(root, "docs/README.md"), "utf-8");
const rows = [...index.matchAll(/^\| `(docs\/[^`]+)` \| ([^|]+?) \|/gm)].map((m) => ({
  file: m[1],
  status: m[2].trim(),
}));

describe("docs lifecycle index", () => {
  test("every governed doc is indexed", () => {
    const indexed = new Set(rows.map((r) => r.file));
    const missing = DIRS.flatMap((d) => walk(`docs/${d}`)).filter((f) => !indexed.has(f));
    expect(missing, `Add to docs/README.md: ${missing.join(", ")}`).toEqual([]);
  });

  test("every indexed path exists", () => {
    const dead = rows.filter((r) => !existsSync(path.join(root, r.file))).map((r) => r.file);
    expect(dead).toEqual([]);
  });

  test("every row uses a lifecycle vocabulary status", () => {
    const bad = rows.filter((r) => !STATUSES.includes(r.status)).map((r) => `${r.file}: ${r.status}`);
    expect(rows.length).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });

  test("SUPERSEDED docs carry a Status banner near the top", () => {
    const bad = rows
      .filter((r) => r.status === "SUPERSEDED")
      .filter((r) => {
        const head = readFileSync(path.join(root, r.file), "utf-8").split("\n").slice(0, 15).join("\n");
        return !head.includes("**Status:** SUPERSEDED");
      })
      .map((r) => r.file);
    expect(bad).toEqual([]);
  });
});
