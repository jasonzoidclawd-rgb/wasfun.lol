import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import locales from "@/i18n/locales.json";

// Search result copy (2026-12-19 audit): the tier list index described its UI
// ("Letters for the graded augments… Pick a rarity.") and patch pages were titled
// "Patch 26.24 · Patch Notes" with no mode name, so neither said what it was about.
const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf-8");
const messages = (code: string) => JSON.parse(read(`messages/${code}.json`));

describe("search result copy names the page's subject", () => {
  it("gives the tier list index its own meta description in every language", () => {
    expect(read("src/app/[locale]/tier-list/(list)/page.tsx")).toContain('description: t("metaIndexDescription")');
    for (const { code } of locales.locales) {
      const text: string = messages(code).tiers.metaIndexDescription;
      expect(text, code).toMatch(/S\+/);
      expect(text.length, code).toBeGreaterThan(40);
      expect(text, code).not.toBe(messages(code).tiers.indexLead);
    }
    expect(messages("en").tiers.metaIndexDescription).toContain("ARAM Mayhem augment tier list");
  });

  it("titles a patch page with the game mode and the patch in every language", () => {
    expect(read("src/app/[locale]/patch-notes/[patch]/page.tsx")).toContain('t("metaDetailTitle", { patch: patchVersion })');
    for (const { code } of locales.locales) {
      const text: string = messages(code).patchNotes.metaDetailTitle;
      expect(text, code).toContain("{patch}");
      expect(text.length, code).toBeGreaterThan(messages(code).patchNotes.patchLabel.length);
    }
    expect(messages("en").patchNotes.metaDetailTitle).toBe("ARAM Mayhem Patch {patch} Notes");
  });
});
