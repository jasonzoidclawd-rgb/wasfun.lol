import { describe, expect, test } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// Riot's own words for the mode and for "augment" in each language (CDragon
// stringtables; MODE_NAMES in src/lib/seo/llms-txt.ts). A visitor reading their
// own language should meet the client's words, not a mainland, English or
// made-up stand-in. fr keeps "ARAM Mayhem" in its body copy (no Riot name in
// use there); vi leads its search titles with Riot VN's "ARAM Hỗn Loạn" below.
const FORBIDDEN: Record<string, RegExp[]> = {
  "zh-TW": [/大亂鬥/, /增強(?!版)/, /增幅符文/, /增幅(?!裝置)/],
  "zh-CN": [/ARAM ?大乱斗/, /增幅装置/, /增幅条目/],
  ja: [/ARAM ?メイヘム/, /Mayhem/],
  ko: [/메이헴/, /Mayhem/],
  es: [/Mayhem/],
  "pt-BR": [/Mayhem/, /\bAumentos?\b/],
  ru: [/Mayhem/, /[Уу]силени[еяйюим]/],
  tr: [/Mayhem/, /[Gg]üçlendirme/],
};

// Keys whose wording is about something else: the English alias kept for search
// in the site description, the wiki's own table name, a champion "buff", damage
// amplification, and the short phone tab label.
const ALLOWED_KEYS = new Set([
  "metadata.description",
  "champDetail.balance.source",
  "champion.buffed",
  "patchNotes.kinds.buffed",
  "nav.augmentsTab",
  "damageSim.tagDmgAmp",
  "damageSim.damageAmplification",
  "damageSim.trueDamageInteractionNote",
  "damageSim.giantSlayerInteractionNote",
  "damageSim.fxAmpTotal",
]);

// The words players type into a search box, which are not Riot's: TW players
// search 海克斯大亂鬥 (Google's suggestions for it on 2026-11-13: 數據網站, 數據,
// 排行, 所有增幅, 攻略, 4.0) and shorten it to 海鬥; bare 海斗 suggests an anime
// character there, so zh-TW no longer carries it. Mainland players say 海斗
// (zh-CN guides write "海克斯大乱斗（简称海斗）"). They may appear only in
// parentheses right after Riot's name, so the official name always leads, and
// every search-facing title plus the footer line on every page must carry them.
const SEARCH_ALIASES: Record<string, { form: RegExp; keys: string[] }> = {
  "zh-TW": {
    form: /大混戰（海克斯大亂鬥、海鬥[^）]*）/g,
    keys: [
      "metadata.title",
      "metadata.description",
      "champion.metaTitle",
      "champion.metaDetailTitle",
      "champion.metaDetailDescription",
      "planMeter.metaTitle",
      "augments.metaTitle",
      "augments.metaDetailTitle",
      "augments.metaDetailDescription",
      "items.metaDetailDescription",
      "tiers.metaIndexTitle",
      "tiers.metaTitle",
      "overlay.metaTitle",
      "footer.tagline",
    ],
  },
  "zh-CN": {
    form: /海克斯大乱斗（海斗[^）]*）/g,
    keys: [
      "metadata.title",
      "metadata.description",
      "champion.metaTitle",
      "champion.metaDetailTitle",
      "champion.metaDetailDescription",
      "planMeter.metaTitle",
      "augments.metaTitle",
      "augments.metaDetailTitle",
      "augments.metaDetailDescription",
      "items.metaDetailDescription",
      "footer.tagline",
    ],
  },
};

// Most players outside Asia search the English name: in es, pt-BR, tr, de, pl
// and fr every ranking competitor puts "ARAM Mayhem" in its titles (keyword
// maps, 2026-11-03, /mnt/project-files/seo-keywords-2026-11-03/). Like the
// Chinese aliases above it may appear only in parentheses right after Riot's
// name, and every search-facing title carries it.
const ENGLISH_ALIAS_KEYS = [
  "metadata.title",
  "champion.metaTitle",
  "champion.metaDetailTitle",
  "tiers.metaIndexTitle",
  "tiers.metaTitle",
  "augments.metaTitle",
  "augments.metaDetailTitle",
];
for (const [locale, riotName] of Object.entries({
  de: "ARAM: Chaos",
  pl: "ARAM: Chaos",
  fr: "ARAM : Chaos",
  es: "ARAM: Caos",
  "pt-BR": "ARAM: Desordem",
  tr: "ARAM: Şamata",
})) {
  SEARCH_ALIASES[locale] = { form: new RegExp(`${riotName} \\(ARAM Mayhem\\)`, "g"), keys: ENGLISH_ALIAS_KEYS };
}
// Riot VN's client and patch notes call the mode "ARAM Hỗn Loạn" (the vi-vn
// lead of the 26.21 notes in public/data/patch-notes.json), and the pages that
// rank for Vietnamese searches use it; the English name stays as the alias.
SEARCH_ALIASES.vi = { form: /ARAM Hỗn Loạn \(ARAM Mayhem\)/g, keys: ENGLISH_ALIAS_KEYS };

// What a player types to find an in-game helper, per language, belongs in the
// overlay page's search title: it used to say only "wasfun.app for Windows and
// Mac", which matches no search at all.
const OVERLAY_TITLE: Record<string, RegExp> = {
  en: /ARAM Mayhem Overlay/,
  "zh-TW": /輔助程式/,
  "zh-CN": /助手/,
  ko: /칼바람 아수라장 증강 티어 프로그램/,
};

// The mode's name as each language's search titles spell it. A champion, augment
// or item page is found by "<name> + mode", and the augment pages, the most
// common search landing, once said only "<name> Augment Guide".
const MODE_IN_TITLE: Record<string, RegExp> = {
  en: /ARAM Mayhem/,
  de: /ARAM: Chaos/,
  pl: /ARAM: Chaos/,
  fr: /ARAM : Chaos/,
  tr: /ARAM: Şamata/,
  es: /ARAM: Caos/,
  "pt-BR": /ARAM: Desordem/,
  ru: /ARAM: Хаос/,
  vi: /ARAM Mayhem/,
  "zh-TW": /大混戰/,
  "zh-CN": /海克斯大乱斗/,
  ja: /メイヘム/,
  ko: /아수라장/,
};
const ENTITY_TITLE_KEYS = ["champion.metaDetailTitle", "augments.metaDetailTitle", "items.metaDetailTitle"];

function strings(value: unknown, prefix = ""): [string, string][] {
  if (typeof value === "string") return [[prefix, value]];
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) => strings(child, prefix ? `${prefix}.${key}` : key));
  }
  return [];
}

describe("Riot's mode and augment words", () => {
  for (const [locale, patterns] of Object.entries(FORBIDDEN)) {
    test(`${locale} uses Riot's words`, () => {
      const messages = JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${locale}.json`), "utf8"));
      const alias = SEARCH_ALIASES[locale]?.form;
      const offenders = strings(messages)
        .filter(([key]) => !ALLOWED_KEYS.has(key))
        .map(([key, text]): [string, string] => [key, alias ? text.replace(alias, "") : text])
        .filter(([, text]) => patterns.some((pattern) => pattern.test(text)))
        .map(([key, text]) => `${key}: ${text}`);
      expect(offenders).toEqual([]);
    });
  }

  // Korean searchers ask for an augment's item build as 템트리 ("간지럼괴물 템트리", "간지럼 괴물 템":
  // Search Console, 2026-11-30), not 티어; the augment pages show builds on the first screen.
  test("ko augment pages name the item build the way Korean players search it", () => {
    const ko = JSON.parse(readFileSync(path.join(process.cwd(), "messages", "ko.json"), "utf8"));
    for (const key of ["metaDetailTitle", "metaLiveTail", "whoBuildsTitle"]) expect(ko.augments[key], key).toMatch(/템트리/);
  });

  // English searchers ask for "<augment> build" / "best items" / "how does <augment> work" (Search Console,
  // 2026-11-02..29: weapon of destiny tank / best items / how does it work); the pages rank 7th to 9th with a
  // 0.2%-0.7% click rate, and the builds sit on the first screen. The build word leads so a cut title keeps it.
  test("en augment pages lead with the build and keep the how-it-works question", () => {
    const en = JSON.parse(readFileSync(path.join(process.cwd(), "messages", "en.json"), "utf8"));
    expect(en.augments.metaDetailTitle).toMatch(/^\{name\} Build\b/);
    expect(en.augments.metaDetailTitle).toMatch(/How It Works/);
    expect(en.augments.metaDetailTitle).toMatch(/ARAM Mayhem/);
  });

  test("every language's overlay page title names the mode", () => {
    for (const file of readdirSync(path.join(process.cwd(), "messages")).filter((name) => name.endsWith(".json"))) {
      const locale = file.replace(/\.json$/, "");
      const messages = JSON.parse(readFileSync(path.join(process.cwd(), "messages", file), "utf8"));
      const title: string = messages.overlay?.metaTitle ?? "";
      expect(title, locale).toMatch(MODE_IN_TITLE[locale]);
      if (OVERLAY_TITLE[locale]) expect(title, locale).toMatch(OVERLAY_TITLE[locale]);
    }
  });

  for (const [locale, { form, keys }] of Object.entries(SEARCH_ALIASES)) {
    test(`${locale} titles carry the words players search`, () => {
      const messages = JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${locale}.json`), "utf8"));
      const byKey = new Map(strings(messages));
      const missing = keys.filter((key) => !new RegExp(form.source).test(byKey.get(key) ?? ""));
      expect(missing).toEqual([]);
    });
  }

  test("every locale is covered", () => {
    const locales = readdirSync(path.join(process.cwd(), "messages")).map((file) => file.replace(/\.json$/, ""));
    expect(Object.keys(MODE_IN_TITLE).sort()).toEqual(locales.sort());
  });

  for (const [locale, mode] of Object.entries(MODE_IN_TITLE)) {
    test(`${locale} entity page titles name the mode`, () => {
      const messages = JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${locale}.json`), "utf8"));
      const byKey = new Map(strings(messages));
      const missing = ENTITY_TITLE_KEYS.filter((key) => !mode.test(byKey.get(key) ?? ""));
      expect(missing).toEqual([]);
    });
  }
});
