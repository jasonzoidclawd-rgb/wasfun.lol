import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const ROOT = process.cwd();
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

describe("champion overview prototype convergence", () => {
  const hub = read("src/components/pick/ChampionHub.tsx");
  const payload = read("src/lib/score/pick-payload.ts");
  const page = read("src/app/[locale]/champions/[slug]/page.tsx");

  test("uses Broadcast surfaces and routes related augments directly", () => {
    expect(hub).toContain('className="bc-card');
    expect(hub).toContain("<AugmentIcon");
    expect(hub).toContain('href={`/augments/${c.slug}`}');
    expect(hub).toContain('href={`/champions/${payload.champion.slug}/plan`}');
    expect(hub).not.toContain('className="glass-card');
    expect(hub).not.toContain("rounded-xl");
  });

  test("the public pick payload carries the canonical augment route slug", () => {
    expect(payload).toContain("slug: string;");
    expect(payload).toContain("slug: cat.slug,");
  });

  test("the overview is not clamped to the legacy narrow v3 column", () => {
    expect(page).toContain('<div className="py-7">');
    expect(page).not.toContain('<div className="max-w-4xl py-6">');
    expect(page).toContain('className="bc-card max-w-3xl p-5');
  });
});
