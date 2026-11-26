import type { TooltipRatio, TooltipTree, TooltipValue } from "./data";

/**
 * Stats Riot's formulas read as a fraction, 1.0 = 100% (scripts/game_tooltips.py
 * FRACTION_INPUTS is the same list; game-tooltip-ratio.test.ts keeps the two equal).
 * Heal and shield power (mStat 34) is one: in 26.23 kiwi.bin Mercy's Strike adds
 * 0.2 x stat 34 to a 0.025 max-health fraction, Sound Barrier 0.5 x stat 34 to a
 * 0.2-0.4 move-speed fraction and Empowered by the Faithful executes below
 * 0.25 x stat 34 of max health. Read in points (15 for 15%), each would be several
 * times the target's whole health or speed.
 */
const FRACTION_STATS = new Set(["attack_speed", "crit_chance", "crit_damage", "life_steal", "heal_shield_power"]);

/** Stats Riot's formulas read in points, as the stat panel shows them (100 AP, 2,000 health). */
const POINT_STATS = new Set([
  "ap", "ad", "health", "armor", "magic_resist", "mana", "move_speed", "ability_haste", "lethality", "fury",
  "attack_range", "current_health", "missing_health", "flat_magic_penetration",
]);

const baseName = (key: string) => key.replace(/^target_/, "").replace(/^(bonus|base)_/, "");

/** "bonus_attack_speed", "target_current_health_percent" → is it a 0–1 fraction? */
export function isFractionStat(key: string): boolean {
  const stat = baseName(key);
  return FRACTION_STATS.has(stat) || stat.endsWith("_percent");
}

/** Does the page know whether this stat is a fraction or points? A ratio on any other stat is masked. */
export function scaleKnown(key: string): boolean {
  if (/^(stacks|elapsed)/.test(key)) return true;
  return isFractionStat(key) || POINT_STATS.has(baseName(key));
}

/** A value with a ratio on a stat of unknown scale prints as a gap: a guessed scale can be 100 times off. */
export function hasUnknownScale(node: TooltipTree): boolean {
  if ("mul" in node) return node.mul.some(hasUnknownScale);
  if ("add" in node) return node.add.some(hasUnknownScale);
  const value = node as TooltipValue;
  return (
    (value.r ?? []).some((r) => !scaleKnown(r.s)) ||
    (value.split ?? []).some(hasUnknownScale) ||
    (value.x ? hasUnknownScale(value.x) : false)
  );
}

export type RatioFormat = {
  /** A number in the page's language, at most `max` decimals. */
  num: (value: number, max: number) => string;
  statLabel: (stat: string) => string;
  /** "{amount} per 100% {stat}" */
  perHundred: (amount: string, stat: string) => string;
  /** "{amount} per 100 {stat}" */
  perHundredPoints: (amount: string, stat: string) => string;
};

/**
 * One ratio of a tooltip value as the page prints it.
 *
 * `percent`: the value itself is a percent. Either game_tooltips.py scaled it
 * (mDisplayAsPercent, `pct`) or Riot's template prints its own "%" beside the
 * slot (`@TotalHealthDamage@%`). Both ways the coefficient is in percent points
 * per point of the stat (per 1.0 of a fraction stat); otherwise it is in the
 * value's own units.
 *
 * Every form reads the same way, so the number shown is the number meant:
 *   "+60% AP"                    60% of the stat's points
 *   "+0.5 per 100 AP"            per 100 points, in the value's units
 *   "+0.5% per 100 AP"           per 100 points, in percent points
 *   "+300 per 100% HSP"          per 100% of a fraction stat
 *   "+3 per stack"               per stack
 */
export function ratioText(r: TooltipRatio, percent: boolean, f: RatioFormat): string {
  const coefs = r.lv ?? r.c ?? [];
  // A number printed with "%" shows at most one decimal (tooltipNumber), any other at most two.
  const amount = (scale: number, withSign: boolean) => {
    const max = withSign ? 1 : 2;
    const text = r.lv
      ? `${f.num(r.lv[0] * scale, max)}–${f.num(r.lv[1] * scale, max)}`
      : coefs.map((c) => f.num(c * scale, max)).join(" / ");
    return `+${text}${withSign ? "%" : ""}`;
  };
  const stat = f.statLabel(r.s);
  if (r.u === "per") return `${amount(1, percent)} ${stat}`;
  if (isFractionStat(r.s)) return f.perHundred(amount(1, percent), stat);
  // A points stat: the share of one point, in percent (0.6 → "60%")
  const shares = coefs.map((c) => Math.abs(c * 100));
  if (percent) {
    // under one percent point per point of the stat: Riot's own "(+4% per 100 AP)"
    if (shares.every((s) => s < 100)) return f.perHundredPoints(amount(100, true), stat);
    return `${amount(100, true)} ${stat}`;
  }
  // Under 1% per point that one decimal cannot print (Mel's 0.75% AP would read "0.8%"): what 100
  // points add. "+0.5% max Health" prints exactly and stays as Riot writes it.
  const oneDecimal = shares.every((s) => Math.abs(Math.round(s * 10) - s * 10) < 1e-6);
  if (shares.every((s) => s < 1) && !oneDecimal) return f.perHundredPoints(amount(100, false), stat);
  return `${amount(100, true)} ${stat}`;
}
