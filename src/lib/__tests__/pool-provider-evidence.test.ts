import { describe, expect, test } from "vitest";
import { abilityAugmentFit } from "../scoring/ability-augment-fit";
import { buildPoolProfile, isInAugmentPool } from "../scoring/augment-tailoring";
import type { AbilityProfile } from "../types";

/**
 * Pool exclusions that players' games contradict. Evidence: the ARAMKit
 * champion build feed (champion-specific rows, at least 100 games each, read
 * 2026-11-18) shows these augments taken by champions the old rules said could
 * never be offered them. Riot's text, frozen here, states no such limit.
 */
function profile(
  attackType: "melee" | "ranged",
  abilities: Array<{ key: "Q" | "W" | "E" | "R"; stats: Record<string, unknown> }>,
): AbilityProfile {
  return {
    damageType: "physical",
    attackType,
    playstyle: { damage: 3, durability: 3, crowdControl: 3, mobility: 2, utility: 2 },
    abilities: abilities.map((a) => ({ ...a, name: a.key, icon: "", description: "", stats: a.stats as never })),
  };
}

// Damage abilities only: no heal, shield, knock or projectile flag.
const plainKit = profile("melee", [
  { key: "Q", stats: { baseDamage: [60] } },
  { key: "W", stats: { baseDamage: [40] } },
  { key: "E", stats: { baseDamage: [50] } },
  { key: "R", stats: { baseDamage: [150] } },
]);

describe("Smart Tailoring keeps augments melee and manaless champions are offered", () => {
  // Melee champions in the feed: 58 for each of the three (3.03M, 1.91M, 1.63M games).
  test.each([
    ["scoped-weapons", "Gain ( 75 / 50) bonus attack range."],
    ["scopier-weapons", "Gain ( 200 / 100) bonus attack range."],
    ["scopiest-weapons", "Gain ( 250 / 150) bonus attack range."],
  ])("%s stays in a melee champion's pool (its text has a melee value)", (slug, description) => {
    const melee = buildPoolProfile("garen", plainKit);
    expect(melee.attackType).toBe("melee");
    expect(isInAugmentPool({ slug, description }, melee)).toBe(true);
  });

  // Manaless champions in the feed: 8 (205K games), e.g. Shyvana and Tryndamere.
  test("Ominous Pact stays in a manaless champion's pool (it costs health, not mana)", () => {
    const description =
      "Your abilities now have a health cost of 5% current health to cast them. In return, you gain ability power based on your missing health.";
    const garen = buildPoolProfile("garen", plainKit);
    expect(garen.resource).not.toBe("mana");
    expect(isInAugmentPool({ slug: "ominous-pact", description }, garen)).toBe(true);
  });

  test("Draw Your Sword still leaves melee pools", () => {
    expect(isInAugmentPool({ slug: "draw-your-sword", description: "" }, buildPoolProfile("garen", plainKit))).toBe(false);
  });
});

describe("an ability augment's requirement is its 'abilities that …' clause, not its effect", () => {
  // Feed: Rejuvenation on 2 champions without a heal/shield ability (106K games),
  // Ravenous Bind on 26 (1.64M). Mercy's Strike states no requirement either.
  test.each([
    ["rejuvenation", "Upgrades one of your champion's abilities, empowering the ability's cast to heal you for 30 – 100 (based on level)."],
    ["mercys-strike", "Upgrades one of your champion's abilities, empowering the ability's cast to enhance your next basic attack. The enhanced attack has 300 bonus range, gains 75% bonus attack speed, and deals bonus magic damage equal to 3% (+ 2% per 10% heal and shield power) of the target's maximum health."],
    ["ravenous-bind", "Upgrades one of your champion's abilities that has a immobilizing or grounding effect, empowering the ability to deal magic damage to affected targets and heal you."],
  ])("%s is not marked unusable for a kit with no heal or shield", (slug, wikiDescription) => {
    expect(abilityAugmentFit({ slug, type: "ability", wikiDescription }, plainKit)?.strength).toBeGreaterThan(0);
  });

  test("Double Defense still needs a shield ability", () => {
    const wikiDescription =
      "Upgrades one of your champion's abilities that has a shield effect, increasing the strength of the ability's shield.";
    expect(abilityAugmentFit({ slug: "double-defense", type: "ability", wikiDescription }, plainKit)?.strength).toBe(-2);
  });
});
