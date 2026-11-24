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

  test("every guide names an augment in the catalog", () => {
    const { augments } = JSON.parse(readFileSync(path.join(process.cwd(), "public/data/augments.json"), "utf-8")) as { augments: { slug: string }[] };
    const slugs = new Set(augments.map((a) => a.slug));
    for (const [slug] of entries) expect(slugs.has(slug), slug).toBe(true);
  });

  test("a guide without a per-point basis shows only while the whole wiki text it was written from is current", () => {
    const legacy = entries.find(([, e]) => !e.basis);
    const wiki = "Some wiki text.";
    expect(sourceHash(`  ${wiki}\n`)).toBe(sourceHash(wiki));
    expect(augmentGuide("no-such-augment", { wiki, riot: null }, "en")).toBeNull();
    for (const [, entry] of entries) expect(entry.source).toMatch(/^[0-9a-f]{16}$/);
    if (!legacy) return;
    const [slug] = legacy;
    // bound to another text: hidden
    expect(augmentGuide(slug, { wiki, riot: null }, "en")).toBeNull();
    expect(augmentGuide(slug, { wiki: null, riot: null }, "en")).toBeNull();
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
});
