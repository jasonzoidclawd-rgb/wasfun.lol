import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

/**
 * The calculator's items already come from mayhemCatalog, which keeps the
 * base item (id below 100 000) Mayhem sells. An older skip of every base row
 * without a slug dropped 205 of the 230 (Infinity Edge, Rabadon's Deathcap…).
 */
describe("damage calculator item list", () => {
  const page = readFileSync(path.join(process.cwd(), "src/app/[locale]/damage-sim/page.tsx"), "utf-8");

  test("takes the Mayhem catalog as it is, with no id-range skip", () => {
    expect(page).toContain("mayhemCatalog(");
    expect(page).not.toMatch(/id\s*<\s*200_000\s*&&\s*!item\.slug/);
  });
});

/**
 * Riot's Giant Slayer (frozen 2026-11-18): "deal 10% / 15% / 25% / 30% (based
 * on target's size) bonus damage against enemy champions with greater size
 * than you". The calculator said it scaled with bonus HP above 1,750, and
 * named an "Infernal Might" that is in neither augment catalog.
 */
describe("damage calculator augment notes", () => {
  const page = readFileSync(path.join(process.cwd(), "src/app/[locale]/damage-sim/page.tsx"), "utf-8");
  const messages = (locale: string) =>
    JSON.parse(readFileSync(path.join(process.cwd(), `messages/${locale}.json`), "utf-8")).damageSim;

  test.each(["en", "zh-TW"])("Giant Slayer is about size, not health (%s)", (locale) => {
    const m = messages(locale);
    for (const key of ["giantSlayerAmp", "giantSlayerInteractionNote"]) {
      expect(m[key]).not.toMatch(/1,?750|HP|生命/);
      expect(m[key]).toMatch(/larger|大/);
    }
  });

  test("names no Infernal Might", () => {
    expect(page).not.toContain("infernal-might");
    expect(messages("en").infernalMightAmp).toBeUndefined();
  });
});
