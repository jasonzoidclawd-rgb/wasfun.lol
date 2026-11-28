import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import registry from "@/i18n/locales.json";
import { routing } from "@/i18n/routing";
import { LOCALE_META, patchLocaleChain, siteLocaleFor } from "@/i18n/locales";
import { localizedDescription, localizedName } from "@/lib/i18n/localized-name";

describe("locale registry", () => {
  test("routing and src/i18n/locales.json list the same languages in the same order", () => {
    expect(registry.locales.map((locale) => locale.code)).toEqual([...routing.locales]);
  });

  test("every language has distinct field suffixes and Riot locale codes", () => {
    const metas = Object.values(LOCALE_META);
    for (const key of ["suffix", "ddragon", "patch"] as const) {
      const values = metas.map((meta) => meta[key]);
      expect(new Set(values).size, key).toBe(values.length);
    }
    expect(LOCALE_META.en.suffix).toBeNull();
  });

  test("localized names and descriptions resolve through the registry suffix", () => {
    const record = { name: "Heavy Hitter", name_pt_BR: "Peso-Pesado", description: "English", description_de: "Deutsch" };
    expect(localizedName(record, "pt-BR")).toBe("Peso-Pesado");
    expect(localizedName(record, "de")).toBe("Heavy Hitter");
    expect(localizedDescription(record, "de")).toBe("Deutsch");
    expect(localizedDescription(record, "fr")).toBe("English");
  });

  test("patch-note locale chains end in English and keep the zh-TW → zh-CN fallback", () => {
    expect(patchLocaleChain("zh-TW")).toEqual(["zh-tw", "zh-cn", "en"]);
    expect(patchLocaleChain("es")).toEqual(["es-mx", "en"]);
    expect(patchLocaleChain("en")).toEqual(["en"]);
    expect(patchLocaleChain("xx")).toEqual(["en"]);
    expect(siteLocaleFor("pt-br")).toBe("pt-BR");
  });

  test("no other file keeps its own list of the site's languages (AGENTS.md: only src/i18n/locales.json)", () => {
    // a list that starts like the registry's; a copy was left at the first five
    // languages when the other eight were added, so its checks skipped them
    const list = /\[\s*"en",\s*"zh-TW",\s*"zh-CN",\s*"ja",\s*"ko"/;
    // the overlay draws in these five languages only (its own scope, not a copy);
    // two tests hold a hand-written pattern per language for those five
    const ownLists = new Set([
      "src/lib/api/overlay-builds.ts",
      "src/lib/__tests__/membership-copy-truth.test.ts",
      "src/lib/__tests__/pick-rate-coverage.test.ts",
    ]);
    const files = (readdirSync(path.join(process.cwd(), "src"), { recursive: true }) as string[])
      .map((file) => path.join("src", file).split(path.sep).join("/"))
      .filter((file) => /\.tsx?$/.test(file) && file !== "src/i18n/routing.ts");
    expect(files.length).toBeGreaterThan(100);
    const copies = files.filter((file) => !ownLists.has(file) && list.test(readFileSync(file, "utf-8")));
    expect(copies).toEqual([]);
  });
});
