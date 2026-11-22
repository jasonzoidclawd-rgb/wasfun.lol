import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { routing } from "@/i18n/routing";

// Bing Webmaster Tools flagged /ko, /ko/champions, /ko/augments and /zh-CN as
// "meta descriptions too short" (2026-11-22, Bing asks for 150-160 Latin
// characters and publishes no threshold; /ko at 97 characters was flagged).
// The class is every hub page's description in every language, so each one
// is held to a floor: 100 characters, or 80 in Chinese and Japanese, where one
// character carries about two Latin ones. Bing's real threshold is unknown
// (gap); the floor is ours.
const HUB_DESCRIPTION_KEYS = [
  "metadata.description", // home (layout)
  "champion.metaDescription", // /champions, and its two pick-rate variants
  "champion.metaDescriptionNoPickRate",
  "champion.metaDescriptionPartialPickRate",
  "augments.metaDescription", // /augments
  "tiers.metaDescription", // /tier-list/<rarity>
  "headliners.metaDescription", // /headliners
  "guides.metaDescription", // /guides
] as const;

const IDEOGRAPHIC_LOCALES = new Set(["zh-TW", "zh-CN", "ja"]);

function message(locale: string, key: string): string {
  const data = JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${locale}.json`), "utf-8"));
  const value = key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], data);
  if (typeof value !== "string") throw new Error(`${locale}: ${key} missing`);
  return value;
}

describe("hub page meta descriptions are long enough to describe the page", () => {
  for (const locale of routing.locales) {
    test(locale, () => {
      const floor = IDEOGRAPHIC_LOCALES.has(locale) ? 80 : 100;
      const short = HUB_DESCRIPTION_KEYS.flatMap((key) => {
        // a placeholder is not text a searcher reads
        const length = [...message(locale, key).replace(/\{[a-z]+\}/g, "")].length;
        return length < floor ? [`${key} (${length} < ${floor})`] : [];
      });
      expect(short).toEqual([]);
    });
  }
});
