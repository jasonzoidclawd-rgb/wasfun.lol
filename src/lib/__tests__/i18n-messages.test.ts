import { describe, expect, test } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { routing } from "@/i18n/routing";

const locales = routing.locales;

// Latin tokens that read the same in every language: the brand, the mode name
// (kept in English everywhere), the game's stat acronyms, and code
// placeholders. Anything else left in English is untranslated.
const UNTRANSLATED_ALLOWED_TOKENS = new Set([
  "wasfun", "lol", "app", "Riot", "ARAM", "Mayhem", "KDA", "DPS", "DoT", "HOT", "VIP", "MAYHEM", "XXXX",
]);

// Latin-script languages share many single game words with English (Patch,
// Mana, Tank, Champions), so only a phrase of three or more English words left
// as is counts as untranslated there. In other scripts any English word does.
const NON_LATIN_LOCALES = new Set(["zh-TW", "zh-CN", "ja", "ko", "ru"]);
const LATIN_PHRASE_WORDS = 3;

const requiredKeys = [
  "nav.champions",
  "nav.toggleMenu",
  "common.patchLabel",
  "items.goldUnit",
  "items.catCriticalStrike",
  "items.catAbilityHaste",
  "items.catHealthRegen",
  "items.catMagicPenetration",
  "items.catArmorPenetration",
  "items.catNonbootsMovement",
  "items.catOnHit",
  "items.catActive",
  "damageSim.title",
  "damageSim.subtitle",
  "damageSim.buildCalculator",
  "damageSim.formulaReference",
  "damageSim.attacker",
  "damageSim.target",
  "damageSim.selectChampionPlaceholder",
  "damageSim.searchItemPlaceholder",
  "damageSim.selectParticipantsPrompt",
  "damageSim.physicalDamage",
  "damageSim.magicDamage",
  "damageSim.sustainUtility",
  "damageSim.abilities",
  "damageSim.itemBuild",
  "damageSim.noSustainStats",
  "membership.statusActiveOverlayTester",
  "membership.downloadsTitle",
  "membership.downloadWindows",
  "membership.downloadMac",
  "membership.downloadUnavailable",
  "membership.downloadExpires",
  "membership.alphaWarningTitle",
  "membership.alphaWarningUnsigned",
  "membership.alphaWarningSmartScreen",
  "membership.alphaWarningTesterOnly",
  "membership.alphaWarningSensitiveLogs",
] as const;

function readMessages(locale: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(path.join(process.cwd(), "messages", `${locale}.json`), "utf-8"),
  );
}

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [prefix];

  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

function flattenEntries(value: unknown, prefix = ""): [string, unknown][] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [[prefix, value]];

  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flattenEntries(child, prefix ? `${prefix}.${key}` : key),
  );
}

function getByPath(messages: Record<string, unknown>, keyPath: string): unknown {
  return keyPath.split(".").reduce<unknown>((current, key) => {
    if (!current || typeof current !== "object") return undefined;
    return (current as Record<string, unknown>)[key];
  }, messages);
}

describe("i18n messages", () => {
  test("all supported locales expose the same message keys", () => {
    const expectedKeys = flattenKeys(readMessages("en")).sort();

    for (const locale of locales) {
      expect(flattenKeys(readMessages(locale)).sort(), locale).toEqual(expectedKeys);
    }
  });

  test("all page/tab UI namespaces have required localized labels", () => {
    for (const locale of locales) {
      const messages = readMessages(locale);
      for (const key of requiredKeys) {
        expect(getByPath(messages, key), `${locale}:${key}`).toEqual(expect.any(String));
        expect(getByPath(messages, key), `${locale}:${key}`).not.toBe("");
      }
    }
  });

  test("damage amplification stacking formula is not the section label", () => {
    for (const locale of locales) {
      const messages = readMessages(locale);
      const label = getByPath(messages, "damageSim.stackingRule");
      const formula = getByPath(messages, "damageSim.stackingRuleFormula");

      expect(formula, `${locale}:damageSim.stackingRuleFormula`).toEqual(expect.any(String));
      expect(formula, `${locale}:damageSim.stackingRuleFormula`).not.toBe("");
      expect(formula, `${locale}:damageSim.stackingRuleFormula`).not.toBe(label);
    }
  });

  test("no locale leaves an English phrase untranslated", () => {
    const english = new Map(flattenEntries(readMessages("en")));

    for (const locale of locales) {
      if (locale === "en") continue;
      const untranslated = flattenEntries(readMessages(locale))
        .filter(([key, value]) => typeof value === "string" && value === english.get(key))
        .filter(([, value]) => {
          const words = (String(value).replace(/\{[^}]*\}/g, "").match(/[A-Za-z]{3,}/g) ?? []).filter(
            (token) => !UNTRANSLATED_ALLOWED_TOKENS.has(token),
          );
          return words.length >= (NON_LATIN_LOCALES.has(locale) ? 1 : LATIN_PHRASE_WORDS);
        })
        .map(([key]) => key);

      expect(untranslated, locale).toEqual([]);
    }
  });

  test("the augment list's thin-row caption states no game count", () => {
    // scripts/lint_rendered_html.py fails any visible "<number> games" outside the champion sections that carry
    // data-provider-counts, and the public augments list is not one of them (the ja and ko forms fail it too)
    for (const locale of locales) {
      const text = getByPath(readMessages(locale), "augList.metaThin");
      expect(text, `${locale}:augList.metaThin`).toEqual(expect.any(String));
      expect(text, `${locale}:augList.metaThin`).not.toMatch(/\d|\{[^}]*\}/);
    }
  });

  test("no locale page shows a developer command or an English data-missing sentence", () => {
    // The items list showed "Items data not yet generated. Run npm run update-data" in all 13 languages.
    const root = path.join(process.cwd(), "src", "app", "[locale]");
    const pages = (readdirSync(root, { recursive: true }) as string[]).filter((file) => /\.tsx$/.test(file));
    const offenders = pages.filter((file) => /npm run|not yet generated/i.test(readFileSync(path.join(root, file), "utf-8")));
    expect(offenders).toEqual([]);
  });

  test("no rendered number is written with toFixed, which puts a point in every language", () => {
    // Champion pages showed "+2.5%", patch notes "0.35" and game counts "8.3k" on /de and /fr.
    const notShown: Record<string, string> = {
      "src/components/champions/ChampionsIndex.tsx": "no page renders it",
      "src/lib/seo/champion-detail.ts": "JSON-LD values, read by machines",
      "src/lib/scoring/augment-interactions.ts": "English reasons only tests read",
      "src/lib/riot/augment-slots.ts": "pipeline diagnostics",
    };
    const offenders = ["src/app", "src/components", "src/lib"].flatMap((dir) =>
      (readdirSync(path.join(process.cwd(), dir), { recursive: true }) as string[])
        .map((file) => path.join(dir, file))
        .filter((file) => /\.tsx?$/.test(file) && !/__tests__|\.test\.ts$/.test(file) && !(file in notShown))
        .filter((file) => /\.toFixed\(/.test(readFileSync(path.join(process.cwd(), file), "utf-8"))),
    );
    expect(offenders).toEqual([]);
  });
});
