import { describe, expect, test } from "vitest";
import { PRERENDERED_LOCALES } from "@/i18n/locales";
import { titleWithPatch } from "@/lib/seo/patch-title";

describe("titleWithPatch", () => {
  const label = (patch: string) => `Patch ${patch}`;

  test("appends the localized patch label", () => {
    expect(titleWithPatch("ARAM Mayhem augment tier lists", "26.21", label)).toBe("ARAM Mayhem augment tier lists · Patch 26.21");
  });

  test("leaves the title alone when no patch is known", () => {
    expect(titleWithPatch("ARAM Mayhem augment tier lists", null, label)).toBe("ARAM Mayhem augment tier lists");
  });
});

describe("prerendered languages", () => {
  // Five fit Vercel's build limit (all 13 did not). German replaced Simplified
  // Chinese on 2026-10-20: it is the second ad market, while Google ads earn
  // nothing in mainland China.
  test("stay at five, with English, German and the Asian ad markets", () => {
    expect(PRERENDERED_LOCALES).toEqual(["en", "zh-TW", "ja", "ko", "de"]);
  });
});
