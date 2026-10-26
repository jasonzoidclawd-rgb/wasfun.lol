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
      const offenders = strings(messages)
        .filter(([key]) => !ALLOWED_KEYS.has(key))
        .filter(([, text]) => patterns.some((pattern) => pattern.test(text)))
        .map(([key, text]) => `${key}: ${text}`);
      expect(offenders).toEqual([]);
    });
  }
});
