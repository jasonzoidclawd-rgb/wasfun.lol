import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

// Riot's own words for the mode and for "augment" in each language (CDragon
// stringtables; MODE_NAMES in src/lib/seo/llms-txt.ts). A visitor reading their
// own language should meet the client's words, not a mainland, English or
// made-up stand-in. fr and vi keep "ARAM Mayhem" (no Riot name in use there).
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
  "champion.mechanicUltPower",
  "nav.augmentsTab",
  "damageSim.tagDmgAmp",
  "damageSim.damageAmplification",
  "damageSim.trueDamageInteractionNote",
  "damageSim.giantSlayerInteractionNote",
  "damageSim.fxAmpTotal",
]);

// The words players type into a search box, which are not Riot's: TW players say
// 大亂鬥 or 海斗 for the mode, mainland players 海斗 (Jason, 2026-10-26; zh-CN
// guides write "海克斯大乱斗（简称海斗）"). They may appear only in parentheses
// right after Riot's name, so the official name always leads, and every
// search-facing title plus the footer line on every page must carry them.
const SEARCH_ALIASES: Record<string, { form: RegExp; keys: string[] }> = {
  "zh-TW": {
    form: /大混戰（大亂鬥、海斗[^）]*）/g,
    keys: [
      "metadata.title",
      "metadata.description",
      "champion.metaTitle",
      "champion.metaDetailTitle",
      "champion.metaDetailDescription",
      "planMeter.metaTitle",
      "augments.metaTitle",
      "augments.metaDetailDescription",
      "items.metaDetailDescription",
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
      "augments.metaDetailDescription",
      "items.metaDetailDescription",
      "footer.tagline",
    ],
  },
};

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

  for (const [locale, { form, keys }] of Object.entries(SEARCH_ALIASES)) {
    test(`${locale} titles carry the words players search`, () => {
      const messages = JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${locale}.json`), "utf8"));
      const byKey = new Map(strings(messages));
      const missing = keys.filter((key) => !new RegExp(form.source).test(byKey.get(key) ?? ""));
      expect(missing).toEqual([]);
    });
  }
});
