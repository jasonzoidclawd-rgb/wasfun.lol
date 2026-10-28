import { describe, expect, test } from "vitest";
import registry from "@/i18n/locales.json";
import { translatedWikiText } from "@/lib/augments/wiki-text";

describe("translated wiki text", () => {
  test("every site language carries the wiki's numbers for Weapon of Destiny", () => {
    for (const { code, suffix } of registry.locales) {
      if (!suffix) continue;
      const text = translatedWikiText("weapon-of-destiny", code);
      expect(text, code).not.toBe("");
      expect(text.replace(/,/g, "."), code).toContain("28.571428");
      expect(text, code).toContain("200");
    }
  });

  test("English pages use the wiki text itself, and an unknown augment has none", () => {
    expect(translatedWikiText("weapon-of-destiny", "en")).toBe("");
    expect(translatedWikiText("no-such-augment", "zh-TW")).toBe("");
  });
});
