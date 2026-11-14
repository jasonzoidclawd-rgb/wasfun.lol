import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { aliasMatches, augmentTitleAlias, searchKey, searchMatches, shownAliasGroups, shownAliases, titleAlias, type AliasFile, type EntityAlias } from "@/lib/aliases/entity-aliases";
import { aliasesForPage, loadEntityAliases } from "@/lib/aliases/load-aliases";
import { routing } from "@/i18n/routing";
import { withAliases } from "@/lib/seo/page-metadata";

const row = (alias: string, kind: EntityAlias["kind"], show = true): EntityAlias => ({ alias, kind, source: "test", show });

describe("entity alias display rules", () => {
  const list = [
    row("Yasuo", "english"),
    row("疾風劍豪", "cross-region"),
    row("ys", "nickname", false),
    row("劍豪", "nickname"),
    row("亞索", "hero-name"),
  ];

  test("shows the name players say first, English last, and never search-only rows", () => {
    expect(shownAliases(list)).toEqual(["亞索", "劍豪", "疾風劍豪", "Yasuo"]);
    expect(shownAliases(list, 2)).toEqual(["亞索", "劍豪"]);
  });

  test("the visible line keeps the other region's official name apart, so it never reads as this region's name", () => {
    expect(shownAliasGroups(list)).toEqual({ names: ["亞索", "劍豪", "Yasuo"], crossRegion: ["疾風劍豪"] });
    expect(shownAliasGroups(list, 2)).toEqual({ names: ["亞索", "劍豪"], crossRegion: [] });
    expect(shownAliasGroups(undefined)).toEqual({ names: [], crossRegion: [] });
    // The Collector: 蒐集者 on the Taiwan client, 收集者 only on Tencent's China client.
    const collector = loadEntityAliases("zh-TW").items["6676"];
    expect(shownAliasGroups(collector)).toEqual({ names: ["The Collector"], crossRegion: ["收集者"] });
    const tc = (key: "alsoCalled" | "alsoCalledCrossRegion", v: { names: string }) =>
      key === "alsoCalled" ? `又稱：${v.names}` : `國服：${v.names}`;
    expect(withAliases("蒐集者的屬性。", aliasesForPage("items", "6676", "zh-TW").description, tc)).toBe(
      "蒐集者的屬性。 又稱：The Collector 國服：收集者",
    );
    expect(withAliases("x", { names: [], crossRegion: [] }, tc)).toBe("x");
  });

  test("a title carries at most one alias, never an English or epithet stand-in", () => {
    expect(titleAlias(list)).toBe("亞索");
    expect(titleAlias([row("Yasuo", "english"), row("疾風劍豪", "cross-region")])).toBeUndefined();
  });

  test("an augment title carries the English name, or on Chinese pages the other region's name", () => {
    const augment = [row("Danza de la muerte", "cross-region"), row("Totentanz", "english")];
    expect(augmentTitleAlias(augment, "es")).toBe("Totentanz");
    expect(augmentTitleAlias(augment, "zh-TW")).toBe("Danza de la muerte");
    expect(augmentTitleAlias([row("Totentanz", "english", false)], "ko")).toBeUndefined();
    expect(augmentTitleAlias(undefined, "de")).toBeUndefined();
    expect(aliasesForPage("augments", "jeweled-bracelet", "ko").title).toBe("Jeweled Bracelet");
  });

  test("search ignores case, width, spacing and name punctuation", () => {
    expect(searchKey("Ｔｗｉｓｔｅｄ Fate")).toBe("twistedfate");
    expect(aliasMatches([row("TF", "abbrev")], "tf")).toBe(true);
    expect(aliasMatches([row("Kai'Sa", "english")], "kaisa")).toBe(true);
    expect(aliasMatches([row("ys", "nickname", false)], "YS")).toBe(true);
    expect(aliasMatches([row("TF", "abbrev")], " ")).toBe(false);
    expect(aliasMatches(undefined, "tf")).toBe(false);
  });

  test("names match without accents, in either kana, and by Korean initials", () => {
    expect(searchMatches("senor", ["Señor Porro"])).toBe(true);
    expect(searchMatches("やすお", ["ヤスオ"])).toBe(true);
    expect(searchMatches("ㅇㅅㅇ", ["야스오"])).toBe(true);
    expect(searchMatches("ㅌㅍ", ["트위스티드 페이트"], [row("트페", "abbrev")])).toBe(true);
    expect(searchMatches("ㅌㅍ", ["야스오"])).toBe(false);
    expect(searchMatches("drmundo", ["Dr. Mundo"])).toBe(true);
    expect(searchMatches("", ["Dr. Mundo"])).toBe(false);
  });

  test("letters accents cannot strip and joining marks never block a match", () => {
    expect(searchMatches("nunu willump", ["Nunu & Willump"])).toBe(true);
    expect(searchMatches("lodz", ["Łódź"])).toBe(true);
    expect(searchMatches("dong co", ["Động Cơ Đỡ Đòn"])).toBe(true);
    expect(searchMatches("strasse", ["Straße"])).toBe(true);
    expect(searchMatches("istek", ["İstek"])).toBe(true);
    expect(searchMatches("kilic", ["Kılıç"])).toBe(true);
    expect(searchMatches("coeur", ["Cœur"])).toBe(true);
  });
});

describe("published alias matrix", () => {
  const read = (locale: string) =>
    JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", "aliases", `${locale}.json`), "utf8")) as AliasFile;

  test("every site language has an alias file", () => {
    for (const code of routing.locales) expect(read(code).locale).toBe(code);
  });

  test("Chinese pages carry the hero names each region's players say", () => {
    expect(aliasesForPage("champions", "yasuo", "zh-CN").title).toBe("亚索");
    expect(aliasesForPage("champions", "yasuo", "zh-TW").title).toBe("亞索");
    expect(shownAliases(read("zh-CN").champions.yasuo)).toContain("犽宿");
  });

  test("metadata stays inside its caps", () => {
    for (const code of routing.locales) {
      const file = read(code);
      for (const key of Object.keys(file.champions)) {
        const page = aliasesForPage("champions", key, code);
        expect(page.description.names.length + page.description.crossRegion.length).toBeLessThanOrEqual(3);
        expect(page.alternateNames.length).toBeLessThanOrEqual(8);
      }
    }
  });
});
