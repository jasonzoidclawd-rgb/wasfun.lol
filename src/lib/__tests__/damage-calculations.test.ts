import { describe, expect, test } from "vitest";
import { computeDamageCalculation } from "../data/damage-calculations";
import type { CombinedStats, ChampionStatsAtLevel } from "../data/championStats";

const attackerStats: CombinedStats = {
  totalAD: 200,
  totalAP: 0,
  attackSpeed: 1.5,
  critChance: 0.25,
  critDamage: 0.5,
  lethality: 18,
  armorPenPct: 0.2,
  magicPenFlat: 12,
  magicPenPct: 0.1,
  lifeSteal: 0,
  omnivamp: 0,
};

const targetStats: ChampionStatsAtLevel = {
  hp: 2000,
  ad: 100,
  armor: 80,
  mr: 50,
  attackSpeed: 1,
  attackRange: 550,
  moveSpeed: 325,
  mp: 1000,
};

describe("computeDamageCalculation", () => {
  test("does not apply attacker defensive items to the target by default", () => {
    const result = computeDamageCalculation(attackerStats, targetStats);

    expect(result.targetArmor).toBe(80);
    expect(result.targetMR).toBe(50);
  });

  test("only applies explicit target defensive bonuses", () => {
    const result = computeDamageCalculation(attackerStats, targetStats, {
      armor: 40,
      magicResist: 25,
    });

    expect(result.targetArmor).toBe(120);
    expect(result.targetMR).toBe(75);
  });

  test("penetration, crit and DPS follow the game's damage formulas", () => {
    // worked by hand: armor 80 → ×(1 − 20%) = 64 → − 18 lethality = 46, so physical
    // damage is ×100/146; magic resist 50 → ×(1 − 10%) = 45 → − 12 = 33, ×100/133.
    // A crit is 200% base (the wiki's Critical strike page: back to 200% in V26.01)
    // plus the 50% bonus; the average auto weighs it by the 25% crit chance.
    const result = computeDamageCalculation(attackerStats, targetStats);
    const auto = (200 * 100) / 146;

    expect(result.effectiveArmor).toBe(46);
    expect(result.armorMult).toBeCloseTo(100 / 146, 10);
    expect(result.autoPhys).toBeCloseTo(auto, 10);
    expect(result.critMult).toBe(2.5);
    expect(result.critAutoPhys).toBeCloseTo(auto * 2.5, 10);
    expect(result.avgAutoPhys).toBeCloseTo(auto * 1.375, 10);
    expect(result.dps).toBeCloseTo(auto * 1.375 * 1.5, 10);
    expect(result.effectiveMR).toBe(33);
    expect(result.mrMult).toBeCloseTo(100 / 133, 10);
  });

  test("penetration never takes resistances below zero", () => {
    const result = computeDamageCalculation({ ...attackerStats, lethality: 500, magicPenFlat: 500 }, targetStats);

    expect(result.effectiveArmor).toBe(0);
    expect(result.armorMult).toBe(1);
    expect(result.effectiveMR).toBe(0);
    expect(result.mrMult).toBe(1);
  });
});
