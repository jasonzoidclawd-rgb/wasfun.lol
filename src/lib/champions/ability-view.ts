import type { AbilityEntry } from "@/lib/types";
import { formatUpTo } from "@/lib/i18n/format-decimal";

// Ultimates that rank up four times because the champion learns them at level 1.
const FOUR_RANK_ULTS = new Set(["elise", "jayce", "karma", "nidalee"]);

/**
 * How many skill ranks an ability really has. The ability feed pads cost and
 * cooldown arrays to five entries, so an ultimate's last two values are
 * extrapolations the game never reaches; a passive scales with champion level,
 * not rank.
 */
export function rankCount(championSlug: string, key: AbilityEntry["key"]): number | null {
  if (key === "passive") return null;
  if (key === "R") return FOUR_RANK_ULTS.has(championSlug) ? 4 : 3;
  return 5;
}

export type AbilityLadderKey = "damage" | "cost" | "cooldown";

export type AbilityLadder = {
  key: AbilityLadderKey;
  /** One entry per rank, or a single entry when the value never changes. */
  values: number[];
  seconds?: boolean;
};

export type AbilityRatioKey = "ap" | "bonusAd" | "totalAd" | "health";

export type AbilityView = {
  ladders: AbilityLadder[];
  /** The number of rank columns the ladders use (1 when nothing changes by rank). */
  ranks: number;
  /** A passive's values change with champion level: shown as a first–last range. */
  levelScaled: boolean;
  ratios: { key: AbilityRatioKey; percent: number }[];
  range: number | null;
  cc: { type: string; seconds: number | null } | null;
  damageType: string | null;
  flags: ("aoe" | "dot" | "onHit" | "dash" | "heal" | "shield")[];
};

const clean = (n: number) => Math.round(n * 100) / 100;

/** A ladder value or CC duration as the reader writes it: 0.75 is "0,75" in German. */
export const abilityNumber = (n: number, locale: string) => formatUpTo(n, 2, locale);

export function abilityView(championSlug: string, ability: AbilityEntry): AbilityView {
  const s = ability.stats ?? {};
  const ranks = rankCount(championSlug, ability.key);
  const ladder = (key: AbilityLadderKey, raw: number[] | undefined, seconds = false): AbilityLadder[] => {
    if (!raw?.length) return [];
    const values = (ranks ? raw.slice(0, ranks) : raw).map(clean);
    if (values.every((v) => v === 0)) return [];
    const flat = values.every((v) => v === values[0]);
    return [{ key, values: flat ? [values[0]] : values, seconds }];
  };
  const ladders = [
    ...ladder("damage", s.baseDamage),
    ...ladder("cost", s.manaCost),
    ...ladder("cooldown", s.cooldown, true),
  ];
  const ratios: AbilityView["ratios"] = [];
  if (s.apRatio) ratios.push({ key: "ap", percent: Math.round(s.apRatio * 100) });
  if (s.adRatio) ratios.push({ key: "bonusAd", percent: Math.round(s.adRatio * 100) });
  if (s.totalAdRatio) ratios.push({ key: "totalAd", percent: Math.round(s.totalAdRatio * 100) });
  if (s.hpRatio) ratios.push({ key: "health", percent: Math.round(s.hpRatio * 100) });

  const flags: AbilityView["flags"] = [];
  if (s.isAoe) flags.push("aoe");
  if (s.isDot) flags.push("dot");
  if (s.isOnHit) flags.push("onHit");
  if (s.dash) flags.push("dash");
  if (s.heal) flags.push("heal");
  if (s.shield) flags.push("shield");

  return {
    ladders,
    ranks: Math.max(1, ...ladders.map((l) => l.values.length)),
    levelScaled: ranks === null,
    ratios,
    // Self-cast abilities carry a token range (20, 25…) that is not a reach.
    range: typeof s.range === "number" && s.range >= 50 ? s.range : null,
    cc: s.ccType ? { type: s.ccType, seconds: s.ccDuration ?? null } : null,
    damageType: s.damageType ?? null,
    flags,
  };
}

/** Riot's inline icon slots (`%i:OnHit%`) render as icons in the client and as noise here. */
export const stripIconSlots = (text: string) =>
  text.replace(/%i:[A-Za-z]+%\s*/g, "").replace(/\s{2,}/g, " ").trim();
