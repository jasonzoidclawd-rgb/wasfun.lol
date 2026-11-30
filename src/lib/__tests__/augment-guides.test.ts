import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { augmentGuide, guideEntries, sourceHash } from "@/lib/augments/augment-guides";
import { routing } from "@/i18n/routing";

const LOCALES = routing.locales;
const numbers = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", ".")).sort();

describe("augment key points", () => {
  const entries = Object.entries(guideEntries());

  test("every guide has three points in all 13 languages", () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const [slug, entry] of entries) {
      expect(Object.keys(entry.points).sort(), slug).toEqual([...LOCALES].sort());
      for (const locale of LOCALES) expect(entry.points[locale], `${slug} ${locale}`).toHaveLength(3);
    }
  });

  test("every language states the same numbers as the English point", () => {
    for (const [slug, entry] of entries) {
      for (const locale of LOCALES) {
        entry.points[locale].forEach((point, i) => {
          expect(numbers(point), `${slug} ${locale} point ${i + 1}`).toEqual(numbers(entry.points.en[i]));
        });
      }
    }
  });

  test("the augments that earn search impressions keep their key points", () => {
    // slugs only: a hash is never frozen here, so a wiki change hides the block (augmentGuide) without failing CI
    const slugs = [
      "weapon-of-destiny", "bees", "jeweled-bracelet", "jeweled-gauntlet", "stay-resolute",
      "crimson-cobalt", "enchanting-butterflies", "big-shot", "tank-it-or-leave-it",
      "upgrade-stormsurge", "mosh-monster", "spell-split",
      "marksmage", "zealot", "tickle-monster", "ultra-hydra", "lich-brain",
      "king-me", "pin-cushion", "quest-steel-your-heart", "heavy-hitter",
      "vulnerability", "escapade", "sonic-boom", "infinite-recursion", "flashy", "firebrand", "dive-bomber", "erosion",
      // searched in Korea (GSC 11/20-26), no key points until now
      "no-mana-no-problem", "one-hit-wonder", "double-time", "third-times-the-harm",
    ];
    for (const slug of slugs) {
      expect(guideEntries()[slug], slug).toBeDefined();
      expect(guideEntries()[slug].source, slug).toMatch(/^[0-9a-f]{16}$/);
    }
  });

  test("a point never carries an unfilled template token or a win-rate claim", () => {
    for (const [slug, entry] of entries) {
      for (const locale of LOCALES) {
        for (const point of entry.points[locale]) {
          expect(point, `${slug} ${locale}`).not.toMatch(/[{}@]|\bwin ?rate\b/i);
          expect(point.trim(), `${slug} ${locale}`).not.toBe("");
        }
      }
    }
  });

  test("a point never shows a two-decimal percentage (scripts/lint_rendered_html.py fails the build on one)", () => {
    for (const [slug, entry] of entries) {
      for (const locale of LOCALES) {
        for (const point of entry.points[locale]) {
          expect(point, `${slug} ${locale}`).not.toMatch(/(?<![\d.,])\d+[.,]\d{2}\s*%|%\s*\d+[.,]\d{2}(?!\d)/);
        }
      }
    }
  });

  test("every guide names an augment in the catalog", () => {
    const { augments } = JSON.parse(readFileSync(path.join(process.cwd(), "public/data/augments.json"), "utf-8")) as { augments: { slug: string }[] };
    const slugs = new Set(augments.map((a) => a.slug));
    for (const [slug] of entries) expect(slugs.has(slug), slug).toBe(true);
  });

  test("every guide records the hash of the wiki text it was written from; an augment without one shows nothing", () => {
    // every entry carries a per-point basis (next test), so the whole-text hash no
    // longer gates any guide; it stays as the record of the text each was written from
    const wiki = "Some wiki text.";
    expect(sourceHash(`  ${wiki}\n`)).toBe(sourceHash(wiki));
    expect(augmentGuide("no-such-augment", { wiki, riot: null }, "en")).toBeNull();
    for (const [, entry] of entries) expect(entry.source).toMatch(/^[0-9a-f]{16}$/);
  });

  test("every guide carries a per-point basis (CLAUDE.md: add a basis to new entries)", () => {
    for (const [slug, entry] of entries) expect(entry.basis, slug).toBeDefined();
  });

  test("a per-point basis is recorded for every point, never empty", () => {
    for (const [slug, entry] of entries) {
      if (!entry.basis) continue;
      expect(entry.basis, slug).toHaveLength(entry.points.en.length);
      entry.basis.forEach((b, i) => {
        const size = Object.keys(b.riot ?? {}).length + (b.tooltip?.length ?? 0) + (b.wiki?.length ?? 0);
        expect(size, `${slug} point ${i + 1}`).toBeGreaterThan(0);
      });
    }
  });

  // Wiki sentences Riot's own tooltip contradicts: a point follows Riot there.
  // Enchanting Butterflies: the wiki fires whatever is collected on the next hit;
  // Riot's tooltip fires only "After collecting @MaxButterfly@" (7). In game: untested.
  const CONTRADICTED_BY_RIOT: Record<string, string> = {
    "enchanting-butterflies": "your next instance of damage against an enemy champion fires all of your collected Butterflies",
  };
  test("no point rests on a wiki sentence Riot's tooltip contradicts", () => {
    for (const [slug, fragment] of Object.entries(CONTRADICTED_BY_RIOT)) {
      const wiki = (entries.find(([s]) => s === slug)?.[1].basis ?? []).flatMap((b) => b.wiki ?? []);
      expect(wiki.some((w) => w.includes(fragment)), slug).toBe(false);
    }
  });
});
