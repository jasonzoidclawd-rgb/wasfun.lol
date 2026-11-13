import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { fitTail, leadSentence, leadSentences, nameList, percent, sentences, topAugmentIds } from "@/lib/seo/live-description";

const LOCALES = ["en", "zh-TW", "zh-CN", "ja", "ko", "de", "fr", "es", "pt-BR", "ru", "tr", "pl", "vi"];
const messages = (locale: string) =>
  JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${locale}.json`), "utf-8"));

describe("live search descriptions", () => {
  test("percent follows the page's language", () => {
    expect(percent(51.94, "en")).toBe("51.9%");
    expect(percent(51.94, "de")).toBe("51,9 %");
    expect(percent(51.94, "tr")).toBe("%51,9");
    expect(percent(50, "zh-TW")).toBe("50.0%");
  });

  test("names join the way the language lists them", () => {
    expect(nameList(["A", "B", "C"], "en")).toBe("A, B, and C");
    expect(nameList(["A", "B", "C"], "zh-TW")).toBe("A、B和C");
    expect(nameList(["A"], "de")).toBe("A");
  });

  test("top augments are the champion table's first rows: enough games, then win rate, then games", () => {
    const rows = [
      { augmentId: "thin", wr: 70, games: 50 },
      { augmentId: "b", wr: 58, games: 900 },
      { augmentId: "a", wr: 60, games: 500 },
      { augmentId: "c", wr: 58, games: 1200 },
      { augmentId: "d", wr: 40, games: 2000 },
    ];
    expect(topAugmentIds(rows, 400)).toEqual(["a", "c", "b"]);
    expect(topAugmentIds(rows, 400, 1)).toEqual(["a"]);
    expect(topAugmentIds([], 400)).toEqual([]);
  });

  test("the closing sentence stays only while the description fits a search result", () => {
    expect(fitTail("en", "Ashe: C tier.", "Boots and build orders.")).toBe("Ashe: C tier. Boots and build orders.");
    const long = "x".repeat(150) + ".";
    expect(fitTail("en", long, "Boots and build orders.")).toBe(long);
    expect(fitTail("en", long, null)).toBe(long);
    // a CJK character is about two wide: the limit halves
    expect(fitTail("zh-TW", "一".repeat(60) + "。", "另有鞋子、出裝順序。")).toBe("一".repeat(60) + "。" + "另有鞋子、出裝順序。");
    expect(fitTail("ja", "一".repeat(78) + "。", "ブーツとビルド順。")).toBe("一".repeat(78) + "。");
  });

  test("sentences drop the missing ones and space the way the language does", () => {
    expect(sentences("en", "One.", null, "Two.", undefined, "")).toBe("One. Two.");
    expect(sentences("zh-TW", "一。", "二。")).toBe("一。二。");
    expect(sentences("ja", "一。", null, "二。")).toBe("一。二。");
    expect(sentences("ko", "하나.", "둘.")).toBe("하나. 둘.");
  });

  test("lead sentence: the first one, footnotes dropped, long ones cut at a word", () => {
    expect(leadSentence("Gain 25% (+ 4.5% per 100 AP) crit chance. Then more.", "en")).toBe("Gain 25% (+ 4.5% per 100 AP) crit chance.");
    expect(leadSentence("Abilities gain 175 ability haste. On Kalista, more.[1]", "en")).toBe("Abilities gain 175 ability haste.");
    expect(leadSentence("技能可以暴擊。 增加暴擊率。", "zh-TW")).toBe("技能可以暴擊。");
    expect(leadSentence("스킬에 치명타가 적용될 수 있습니다. 치명타 확률을 얻습니다.", "ko")).toBe("스킬에 치명타가 적용될 수 있습니다.");
    const long = leadSentence(`Upgrades Stormsurge, ${"empowering Squall to strike ".repeat(6)}the area.`, "en");
    expect(long.length).toBeLessThanOrEqual(111);
    expect(long).toMatch(/\w…$/);
    expect(leadSentence("", "en")).toBe("");
  });

  test("an answer keeps whole sentences up to its limit and never ends mid-sentence", () => {
    const short = "Gain 25% (+ 4.5% per 100 AP) crit chance. Then more.[1]";
    expect(leadSentences(short, "en")).toBe("Gain 25% (+ 4.5% per 100 AP) crit chance. Then more.");
    const filler = "Takedowns add 33.3 gold of stats to the item. ";
    const long = leadSentences(`${filler.repeat(20)}`, "en");
    expect(long.length).toBeLessThanOrEqual(600);
    expect(long.length).toBeGreaterThan(500);
    expect(long.endsWith("to the item.")).toBe(true);
    const chinese = leadSentences("擊殺會永久提升這件裝備的數值。".repeat(40), "zh-TW");
    expect(chinese.length).toBeLessThanOrEqual(300);
    expect(chinese.endsWith("數值。")).toBe(true);
    // one sentence longer than the limit falls back to the cut lead
    expect(leadSentences(`Upgrades ${"the item again and ".repeat(40)}more.`, "en")).toMatch(/\w…$/);
    expect(leadSentences("", "en")).toBe("");
  });

  test.each(LOCALES)("%s has every live description string, with its placeholders", (locale) => {
    const m = messages(locale);
    const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();
    expect(placeholders(m.champion.metaLiveStats)).toEqual(["name", "patch", "pr", "tier", "wr"]);
    expect(placeholders(m.champion.metaLiveAugments)).toEqual(["augments"]);
    expect(placeholders(m.champion.metaLiveTail)).toEqual([]);
    expect(placeholders(m.augments.metaLiveStats)).toEqual(["name", "patch", "pr", "rarity", "wr"]);
    expect(placeholders(m.augments.metaLiveTail)).toEqual([]);
    expect(placeholders(m.augments.metaLiveStatsShort)).toEqual(["patch", "pr", "wr"]);
    // the augment description reuses the page's own "who should take it" answer line
    expect(placeholders(m.augments.whoAnswerBest)).toEqual(["best", "name"]);
    // rates arrive already formatted with their percent sign
    for (const s of [m.champion.metaLiveStats, m.augments.metaLiveStats, m.augments.metaLiveStatsShort]) expect(s).not.toMatch(/%/);
  });

  // Search results show about 160 Latin characters (80 CJK). After a full-length
  // effect lead (110 / 60) the rates must still be read in the result itself,
  // so the sentence that follows the lead carries no name, rarity or mode.
  test.each(LOCALES)("%s augment rates fit after a full effect lead", (locale) => {
    const unspaced = /^(zh|ja)\b/.test(locale);
    const short = (messages(locale).augments.metaLiveStatsShort as string)
      .replace("{patch}", "26.22")
      .replace("{wr}", percent(51.8, locale))
      .replace("{pr}", percent(7.4, locale));
    const lead = unspaced ? 60 : 110;
    expect(lead + (unspaced ? 0 : 1) + short.length).toBeLessThanOrEqual(unspaced ? 95 : 160);
  });
});
