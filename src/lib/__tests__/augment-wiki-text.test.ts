import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import registry from "@/i18n/locales.json";
import { translatedWikiText } from "@/lib/augments/wiki-text";

/**
 * The curated translations live in data/augment-wiki-translations/<code>.json;
 * the export publishes an augment's translation only while it still matches
 * the current English wiki text (scripts/augment_wiki_translations.py). A wiki
 * edit therefore drops that augment back to Riot's card text until it is
 * re-translated. That is by design, so the test pins the curated files, which
 * a data refresh cannot change, and must never block a publish.
 */
function curated(code: string): Record<string, { text?: string }> {
  const file = readFileSync(path.join(process.cwd(), "data", "augment-wiki-translations", `${code}.json`), "utf-8");
  return (JSON.parse(file) as { augments?: Record<string, { text?: string }> }).augments ?? {};
}

function published(): Record<string, Record<string, string>> {
  const file = readFileSync(path.join(process.cwd(), "public", "data", "augment-wiki-text.json"), "utf-8");
  return (JSON.parse(file) as { augments?: Record<string, Record<string, string>> }).augments ?? {};
}

describe("translated wiki text", () => {
  test("every site language carries the wiki's numbers for Weapon of Destiny", () => {
    for (const { code, suffix } of registry.locales) {
      if (!suffix) continue;
      const text = curated(code).WeaponOfDestiny?.text ?? "";
      expect(text, code).not.toBe("");
      expect(text.replace(/,/g, "."), code).toContain("28.571428");
      expect(text, code).toContain("200");
    }
  });

  test("a page reads the published translation for its language", () => {
    const augments = published();
    const slugs = Object.keys(augments);
    expect(slugs.length).toBeGreaterThan(0);
    for (const slug of slugs.slice(0, 5)) {
      for (const { code, suffix } of registry.locales) {
        if (!suffix) continue;
        expect(translatedWikiText(slug, code), `${slug} ${code}`).toBe(augments[slug][suffix] ?? "");
      }
    }
  });

  test("English pages use the wiki text itself, and an unknown augment has none", () => {
    expect(translatedWikiText("weapon-of-destiny", "en")).toBe("");
    expect(translatedWikiText("no-such-augment", "zh-TW")).toBe("");
  });
});
