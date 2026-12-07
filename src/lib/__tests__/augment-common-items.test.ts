import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import snapshot from "@/content/augment-builds/snapshot.json";
import { commonItems, commonItemsAugmentSlugs } from "@/lib/augments/common-items";
import { resolveBuildItems } from "@/lib/champions/champion-builds";
import type { ItemsFile } from "@/lib/items/catalog";

const ROOT = process.cwd();
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
const items = JSON.parse(read("public/data/items.json")) as ItemsFile;
const LOCALES = (JSON.parse(read("src/i18n/locales.json")) as { locales: { code: string }[] }).locales.map((l) => l.code);

// Gemini and ChatGPT answer "what to build with <augment>" from the pages that say it (Dec 7 2026:
// no wasfun page in Google's top 8 for it). The augment page says it from our own matches.
describe("augment pages: what players build with the augment", () => {
  test("the snapshot is a plain copy of the query output", () => {
    expect(() => execFileSync("python3", ["scripts/augment_builds_snapshot.py", "--check", "--patch", snapshot.patch], { cwd: ROOT, stdio: "pipe" })).not.toThrow();
  });

  test("counts and shares only: no win rate anywhere in the published snapshot", () => {
    expect(JSON.stringify(snapshot)).not.toMatch(/win|wr"|winRate/i);
  });

  test("the pilot augments are in, with enough games, most-held item first", () => {
    expect(commonItemsAugmentSlugs().sort()).toEqual(["jeweled-gauntlet", "rise", "weapon-of-destiny"]);
    for (const slug of commonItemsAugmentSlugs()) {
      const c = commonItems(slug, snapshot.patch)!;
      expect(c.rows, slug).toBeGreaterThanOrEqual(snapshot.minEligibleRows);
      expect(c.items.length, slug).toBeGreaterThanOrEqual(3);
      expect(c.items.length, slug).toBeLessThanOrEqual(6);
      for (let i = 1; i < c.items.length; i++) expect(c.items[i - 1].share).toBeGreaterThanOrEqual(c.items[i].share);
      for (const it of c.items) {
        expect(it.share).toBeGreaterThanOrEqual(10);
        expect(it.share).toBeLessThanOrEqual(100);
      }
    }
  });

  test("shares are rows over the rows that ended with two or more finished items", () => {
    const raw = (snapshot.augments as Record<string, { eligibleRows: number; items: { id: string; rows: number }[] }>)["jeweled-gauntlet"];
    const c = commonItems("jeweled-gauntlet", snapshot.patch)!;
    expect(c.items[0].share).toBeCloseTo((100 * raw.items[0].rows) / raw.eligibleRows, 6);
  });

  test("an older patch's count is not shown as the current build", () => {
    expect(commonItems("jeweled-gauntlet", "26.22")).toBeNull();
    expect(commonItems("jeweled-gauntlet", null)).toBeNull();
    expect(commonItems("not-an-augment", snapshot.patch)).toBeNull();
  });

  test("every listed item has a name in every language", () => {
    for (const slug of commonItemsAugmentSlugs()) {
      const ids = commonItems(slug, snapshot.patch)!.items.map((it) => it.id);
      for (const locale of LOCALES) {
        const info = resolveBuildItems(ids, items, locale);
        for (const id of ids) expect(info[id]?.name, `${slug} ${id} ${locale}`).toBeTruthy();
      }
    }
  });

  test("the page says it under its own heading and in the FAQ, right after what the augment does, behind the stats kill switch", () => {
    const page = read("src/app/[locale]/augments/[slug]/page.tsx");
    expect(page).toMatch(/augmentStatsEnabled\(\) \? commonItems\(augment\.slug, clocks\.structuralPatch\) : null/);
    expect(page).toMatch(/faq\.splice\(effectAnswer \? 1 : 0, 0, \{ question: tq\("augmentItemsQ"/);
    expect(page).toContain("<AugmentCommonItems");
    // above the champion builds in the side column
    expect(page.indexOf("<AugmentCommonItems")).toBeLessThan(page.indexOf("<AugmentChampionBuilds"));
  });

  test("every language has the section's and the FAQ's words", () => {
    for (const locale of LOCALES) {
      const m = JSON.parse(read(`messages/${locale}.json`));
      for (const key of ["commonItemsTitle", "commonItemsNote", "commonItemsItem"]) expect(m.augments[key], `${locale} ${key}`).toBeTruthy();
      expect(m.faq.augmentItemsQ, locale).toContain("{name}");
      for (const arg of ["{rows}", "{patch}", "{name}", "{champions}", "{items}"]) expect(m.faq.augmentItemsA, `${locale} ${arg}`).toContain(arg);
    }
  });
});
