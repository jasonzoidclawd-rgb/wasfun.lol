import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { aramMayhemOverlayAppsCompared } from "@/content/guides/aram-mayhem-overlay-apps-compared";
import { routing } from "@/i18n/routing";

// People find an ARAM Mayhem overlay by typing "aram mayhem overlay", "aram
// mayhem augment overlay" (Google queries, 2026-11-15..21) and, in zh-TW,
// 海克斯大亂鬥輔助程式. The /overlay page and the comparison guide are the two
// pages that should answer those searches, so their title, description and H1
// carry each language's words for it. The mode's name is pinned per language by
// riot-mode-terms.test.ts; this file pins the "overlay" word beside it.

type Messages = { overlay: { metaTitle: string; metaDescription: string; title: string } };
const overlay = (locale: string) => (JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${locale}.json`), "utf8")) as Messages).overlay;

// the common word for the helper app in each language
const OVERLAY_WORD: Record<string, RegExp> = {
  en: /overlay/i,
  "zh-TW": /輔助程式/,
  "zh-CN": /助手/,
  ja: /オーバーレイ/,
  ko: /오버레이/,
  es: /overlay/i,
  "pt-BR": /overlay/i,
  de: /overlay/i,
  fr: /overlay/i,
  ru: /оверле/i,
  vi: /overlay/i,
  tr: /overlay/i,
  pl: /overlay/i,
};

describe("the overlay entry pages carry the words people search", () => {
  test("every locale is covered", () => {
    expect(Object.keys(OVERLAY_WORD).sort()).toEqual([...routing.locales].sort());
  });

  for (const locale of routing.locales) {
    test(`${locale}: /overlay title, description and H1 say overlay in this language`, () => {
      const o = overlay(locale);
      for (const [name, text] of Object.entries(o)) {
        if (["metaTitle", "metaDescription", "title"].includes(name)) expect(text, `${locale} ${name}`).toMatch(OVERLAY_WORD[locale]);
      }
      // a description long enough to read as one (80 CJK / 100 Latin, as hub-meta-description-length)
      expect([...o.metaDescription].length, locale).toBeGreaterThanOrEqual(["zh-TW", "zh-CN", "ja"].includes(locale) ? 80 : 100);
    });

    test(`${locale}: the comparison guide's title and description say overlay in this language`, () => {
      const g = aramMayhemOverlayAppsCompared.translations[locale];
      expect(g!.title, locale).toMatch(OVERLAY_WORD[locale]);
      expect(g!.description, locale).toMatch(OVERLAY_WORD[locale]);
    });
  }

  test("English: the exact searched phrases", () => {
    const o = overlay("en");
    expect(o.metaTitle).toContain("ARAM Mayhem Overlay");
    expect(o.metaDescription).toContain("ARAM Mayhem augment overlay");
    expect(o.title).toContain("ARAM Mayhem overlay");
    const g = aramMayhemOverlayAppsCompared.translations.en!;
    expect(g.title).toContain("ARAM Mayhem Augment Overlay");
    expect(g.description).toContain("ARAM Mayhem augment overlays");
  });

  test("zh-TW: 輔助程式 beside the mode's name and its search aliases, in title, description and H1", () => {
    const o = overlay("zh-TW");
    for (const text of [o.metaTitle, o.metaDescription, o.title, aramMayhemOverlayAppsCompared.translations["zh-TW"]!.title]) {
      expect(text).toContain("大混戰（海克斯大亂鬥、海鬥）輔助程式");
    }
  });

  test("the guide says its text changed after publishing", () => {
    expect(aramMayhemOverlayAppsCompared.updated! > aramMayhemOverlayAppsCompared.published).toBe(true);
  });
});
