import { describe, expect, test } from "vitest";
import type { TooltipEntry } from "@/lib/game-tooltips/data";
import { abilityMaxRank, shapeAbilityMetric } from "@/lib/patch-notes/rank-arrays";

// Rank counts as public/data/game-tooltips/en.json (26.23) lists them.
const ULTIMATE: TooltipEntry = { text: ["Deals ", { b: [450, 700, 925], n: "Damage" }, " damage."] };
const BASIC: TooltipEntry = { text: ["Costs ", { b: [45], n: "Cost" }, " and deals ", { b: [10, 20, 30, 40, 50], n: "D" }] };
const FLAT: TooltipEntry = { text: ["Deals ", { b: [100], n: "Damage" }] };

describe("abilityMaxRank", () => {
  test("is the longest per-rank list, or null when every value is flat", () => {
    expect(abilityMaxRank(ULTIMATE)).toBe(3);
    expect(abilityMaxRank(BASIC)).toBe(5);
    expect(abilityMaxRank(FLAT)).toBeNull();
    expect(abilityMaxRank(null)).toBeNull();
  });
});

describe("shapeAbilityMetric", () => {
  test("effect amounts drop rank 0 and the ranks past the last one (26.23 Vel'Koz R)", () => {
    expect(
      shapeAbilityMetric(
        "abilities.R.effect_amounts.Effect1Amount",
        "[0.0, 450.0, 700.0, 925.0, 0.0, 0.0, 0.0]",
        "[0.0, 450.0, 700.0, 950.0, 0.0, 0.0, 0.0]",
        3,
      ),
    ).toEqual({ hidden: false, before: [450, 700, 925], after: [450, 700, 950] });
  });

  test("cooldowns and costs keep ranks 1..max (26.23 K'Sante W cost)", () => {
    expect(
      shapeAbilityMetric(
        "abilities.W.cost_coefficients",
        "[45.0, 50.0, 55.0, 60.0, 65.0, 70.0]",
        "[45.0, 45.0, 45.0, 45.0, 45.0, 45.0]",
        5,
      ),
    ).toEqual({ hidden: false, before: [45, 50, 55, 60, 65], after: [45, 45, 45, 45, 45] });
  });

  test("a change only past the last rank is hidden (26.24 PBE Wukong R cost)", () => {
    expect(
      shapeAbilityMetric("abilities.R.cost_coefficients", "[100.0, 100.0, 100.0, 100.0, 100.0, 0.0]", "[100.0, 100.0, 100.0, 100.0, 100.0, 100.0]", 3),
    ).toEqual({ hidden: true, reason: "unusedRanks" });
  });

  test("a legacy field emptied to zeros is not printed as a change to 0 (26.24 PBE Ryze, Kennen)", () => {
    expect(
      shapeAbilityMetric("abilities.E.effect_amounts.Effect1Amount", "[85.0, 85.0, 125.0, 165.0, 205.0, 245.0, 285.0]", "[0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]", 5),
    ).toEqual({ hidden: true, reason: "cleared" });
    expect(shapeAbilityMetric("abilities.Q.coefficients.coefficient1", 0.5, 0.0, 5)).toEqual({ hidden: true, reason: "cleared" });
  });

  test("without a rank count, or outside ability fields, values pass through", () => {
    expect(shapeAbilityMetric("abilities.R.cooldown_coefficients", "[1.0, 2.0]", "[1.0, 3.0]", null)).toEqual({
      hidden: false,
      before: "[1.0, 2.0]",
      after: "[1.0, 3.0]",
    });
    expect(shapeAbilityMetric("base_stats.attackRange", "525.0", "550.0", null)).toEqual({ hidden: false, before: "525.0", after: "550.0" });
  });
});
