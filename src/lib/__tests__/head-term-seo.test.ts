import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { languageAlternates, localizedUrl } from "@/lib/site";

// Bing Webmaster, 14 days to 2026-11-21: head searches landed on the language
// home pages with impressions and no clicks (海克斯大乱斗符文 64/0, 大乱斗海克斯
// 16/0, 海斗榜 31/1, 칼바람 아수라장 25/0, 칼바람 증강 9/0). The home page, the
// augment list and the tier list therefore carry the searched words. Why the
// clicks were missing is unverified; this pins the hypothesis' wording only.
// Bing query list in vitals labelled 2026-11-28 (its window is unverified: the
// rows add up to more than one day), after that wording shipped (2026-11-24): 海斗榜
// 213/6 and 海克斯大乱斗符文 312/3, while the data searches still drew nothing
// (海斗数据 255/0, 海克斯大乱斗数据网站 72/0). The tier list, which shows each
// augment's win and pick rate, now carries those words too; also unverified.
function message(locale: string, key: string): string {
  const data = JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${locale}.json`), "utf-8"));
  const value = key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], data);
  if (typeof value !== "string") throw new Error(`${locale}: ${key} missing`);
  return value;
}

const TERMS: Record<string, Record<string, RegExp[]>> = {
  "zh-CN": {
    "metadata.title": [/海克斯大乱斗/, /符文/, /海斗榜/, /数据网站/],
    "metadata.description": [/海克斯大乱斗符文/, /海斗榜/, /海斗数据/],
    "home.title": [/海克斯大乱斗符文/, /海斗榜/],
    "home.linkAugments": [/海克斯大乱斗符文/],
    "home.linkTierList": [/海斗榜/, /海斗数据/],
    "augments.metaTitle": [/海克斯大乱斗/, /符文/],
    "augments.metaDescription": [/海克斯大乱斗符文/],
    "tiers.metaIndexTitle": [/海斗榜/, /海斗数据/, /海克斯大乱斗/, /胜率/],
    "tiers.indexTitle": [/海斗榜/],
    "tiers.indexLead": [/海斗数据/, /胜率/, /选取率/],
  },
  ko: {
    "metadata.title": [/칼바람 아수라장 증강/, /티어/],
    "metadata.description": [/칼바람 아수라장 증강/, /티어/],
    "home.title": [/칼바람 아수라장 증강/, /티어/],
    "home.linkAugments": [/칼바람 아수라장 증강/],
    "home.linkTierList": [/증강/, /티어/],
    "augments.metaTitle": [/칼바람 아수라장 증강/, /티어/],
    "augments.metaDescription": [/칼바람 아수라장 증강/],
    "tiers.metaIndexTitle": [/칼바람 아수라장 증강/, /티어/],
  },
};

describe("zh-CN and ko head-term wording", () => {
  for (const [locale, keys] of Object.entries(TERMS)) {
    for (const [key, patterns] of Object.entries(keys)) {
      test(`${locale} ${key}`, () => {
        const text = message(locale, key);
        for (const pattern of patterns) expect(text).toMatch(pattern);
      });
    }
  }

  test("the home hero links to the augment list and tier list", () => {
    const hero = readFileSync(path.join(process.cwd(), "src/components/home/HomeHeroActions.tsx"), "utf-8");
    expect(hero).toContain('href="/augments"');
    expect(hero).toContain('href="/tier-list"');
  });

  test.each(["/", "/augments", "/tier-list"])("%s keeps its own canonical and every hreflang", (route) => {
    for (const locale of ["zh-CN", "ko"] as const) {
      const meta = pageMetadata({ locale, path: route, title: "t", description: "d" });
      expect(meta.alternates?.canonical).toBe(localizedUrl(route, locale));
      expect(meta.alternates?.languages).toEqual(languageAlternates(route));
    }
  });
});
