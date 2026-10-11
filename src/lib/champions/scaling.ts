import type { ChampionBaseStats } from "@/lib/types";

/** Riot's per-level growth curve: growth × (level − 1) × (0.7025 + 0.0175 × (level − 1)). */
export function growthAt(growth: number, level: number): number {
  return growth * (level - 1) * (0.7025 + 0.0175 * (level - 1));
}

export type ScalingStatKey =
  | "health"
  | "mana"
  | "attackDamage"
  | "attackSpeed"
  | "armor"
  | "magicResist"
  | "hpRegen"
  | "attackRange"
  | "moveSpeed";

/** One champion's stat as [base, growth]; growth 0 means the stat does not scale with level. */
export type ScalingPair = [number, number];

export type ScalingStat = {
  key: ScalingStatKey;
  decimals: number;
  /** Attack speed grows as a percentage of base attack speed, not by a flat amount. */
  percentGrowth?: boolean;
};

/** Every stat here is better higher, so rank 1 is always the best value. */
export const SCALING_STATS: ScalingStat[] = [
  { key: "health", decimals: 0 },
  { key: "mana", decimals: 0 },
  { key: "attackDamage", decimals: 0 },
  { key: "attackSpeed", decimals: 3, percentGrowth: true },
  { key: "armor", decimals: 0 },
  { key: "magicResist", decimals: 0 },
  { key: "hpRegen", decimals: 1 },
  { key: "attackRange", decimals: 0 },
  { key: "moveSpeed", decimals: 0 },
];

/** A champion's [base, growth] for a stat, or null when the stat does not apply. */
export function scalingPair(stats: ChampionBaseStats, key: ScalingStatKey): ScalingPair | null {
  switch (key) {
    case "health":
      return [stats.baseHP, stats.hpGrowth];
    // Only real mana pools are comparable: energy, fury and manaless kits carry
    // flat placeholder values (0, 100, 200…) with no growth.
    case "mana":
      return stats.mpGrowth > 0 ? [stats.baseMP, stats.mpGrowth] : null;
    case "attackDamage":
      return [stats.baseAD, stats.adGrowth];
    case "attackSpeed":
      return [stats.baseAS, stats.asGrowth];
    case "armor":
      return [stats.baseArmor, stats.armorGrowth];
    case "magicResist":
      return [stats.baseMR, stats.mrGrowth];
    case "hpRegen":
      return [stats.baseHPRegen, stats.hpRegenGrowth];
    case "attackRange":
      return [stats.attackRange, 0];
    case "moveSpeed":
      return [stats.moveSpeed, 0];
  }
}

export function valueAt(pair: ScalingPair, level: number, percentGrowth = false): number {
  const [base, growth] = pair;
  return percentGrowth ? base * (1 + growthAt(growth, level) / 100) : base + growthAt(growth, level);
}

/**
 * The compact table the level explorer ships to the browser: for each stat,
 * this champion's pair and every champion's pairs (this one included), so the
 * rank can be recomputed at any level without another request.
 */
export type ScalingTable = {
  key: ScalingStatKey;
  decimals: number;
  percentGrowth: boolean;
  self: ScalingPair;
  field: ScalingPair[];
}[];

export function buildScalingTable(self: ChampionBaseStats, all: ChampionBaseStats[]): ScalingTable {
  return SCALING_STATS.flatMap((stat) => {
    const pair = scalingPair(self, stat.key);
    if (!pair || !Number.isFinite(pair[0]) || pair[0] <= 0) return [];
    const field = all
      .map((s) => scalingPair(s, stat.key))
      .filter((p): p is ScalingPair => !!p && Number.isFinite(p[0]) && p[0] > 0);
    return [{ key: stat.key, decimals: stat.decimals, percentGrowth: !!stat.percentGrowth, self: pair, field }];
  });
}

/** 1-based rank (1 = highest) with ties sharing the better rank. */
export function rankAt(row: ScalingTable[number], level: number): { value: number; rank: number; count: number; values: number[] } {
  const round = (v: number) => Number(v.toFixed(row.decimals));
  const value = round(valueAt(row.self, level, row.percentGrowth));
  const values = row.field.map((p) => round(valueAt(p, level, row.percentGrowth)));
  const rank = 1 + values.filter((v) => v > value).length;
  return { value, rank, count: values.length, values };
}
