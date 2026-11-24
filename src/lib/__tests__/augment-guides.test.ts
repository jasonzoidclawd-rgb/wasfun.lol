import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { augmentGuide, guideEntries, sourceHash } from "@/lib/augments/augment-guides";

const LOCALES = ["en", "zh-TW", "zh-CN", "ja", "ko", "de", "es", "fr", "pl", "pt-BR", "ru", "tr", "vi"];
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

  test("a guide shows only while the wiki text it was written from is current", () => {
    const [slug, entry] = entries[0];
    const wiki = "Some wiki text.";
    expect(sourceHash(`  ${wiki}\n`)).toBe(sourceHash(wiki));
    // bound to another text: hidden
    expect(augmentGuide(slug, wiki, "en")).toBeNull();
    expect(augmentGuide(slug, null, "en")).toBeNull();
    expect(augmentGuide("no-such-augment", wiki, "en")).toBeNull();
    expect(entry.source).toMatch(/^[0-9a-f]{16}$/);
  });
});
