import type { TooltipEntry, TooltipPart, TooltipTree, TooltipValue } from "@/lib/game-tooltips/data";
import { parseMetricValue } from "./metric-format";

/**
 * Champion ability arrays as Riot's notes print them.
 *
 * CommunityDragon keeps fixed-length arrays: cooldowns, costs and ranges hold
 * ranks 1-6, `effect_amounts` hold ranks 0-6. An ability has 5 ranks (an
 * ultimate 3, some champions 4 or 6), so the tail past the last rank and the
 * effect's rank 0 are never in the game ("0/450/700/925/0/0/0" is Vel'Koz R's
 * 450/700/925). The rank count comes from the same ability's in-game tooltip
 * (game-tooltips/<locale>.json: a per-rank value lists one number per rank);
 * without it the array is left whole.
 */

/** Ranks of an ability: the longest per-rank list in its tooltip, or null when every value is flat. */
export function abilityMaxRank(entry: TooltipEntry | null | undefined): number | null {
  let max = 0;
  const visit = (node: TooltipTree | undefined) => {
    if (!node) return;
    if ("mul" in node) return node.mul.forEach(visit);
    if ("add" in node) return node.add.forEach(visit);
    const value = node as TooltipValue;
    if ((value.b?.length ?? 0) > 1) max = Math.max(max, value.b!.length);
    for (const ratio of value.r ?? []) if ((ratio.c?.length ?? 0) > 1) max = Math.max(max, ratio.c!.length);
    value.split?.forEach(visit);
    visit(value.x);
  };
  const parts: TooltipPart[] = [...(entry?.text ?? []), ...(entry?.below ?? [])];
  for (const part of parts) if (typeof part !== "string") visit(part);
  for (const row of entry?.levelUp ?? []) visit(row.value);
  return max > 1 ? max : null;
}

export type HiddenReason = "unnamed" | "cleared" | "unusedRanks";

export type ShapedMetric =
  | { hidden: false; before: unknown; after: unknown }
  | { hidden: true; reason: HiddenReason };

const ABILITY_RE = /^abilities\.[QWER]\.([a-z_]+)(?:\.|$)/;
const RANK_FROM_ONE = new Set(["cooldown_coefficients", "cost_coefficients", "range"]);
const LEGACY_NUMBERS = new Set(["effect_amounts", "coefficients"]);

const allZero = (values: number[]) => values.length > 0 && values.every((value) => value === 0);

/**
 * Trim an ability array to its real ranks, and say when the row should not be
 * printed: a legacy field Riot emptied (every number now 0, the old ones were
 * not) reads as "→ 0" though the game does not do 0; a change only past the
 * last rank is no change in the game.
 */
export function shapeAbilityMetric(label: string, before: unknown, after: unknown, maxRank: number | null): ShapedMetric {
  const field = ABILITY_RE.exec(label)?.[1];
  if (!field) return { hidden: false, before, after };
  const a = parseMetricValue(before);
  const b = parseMetricValue(after);

  const numbers = (value: ReturnType<typeof parseMetricValue>) =>
    value.type === "numbers" ? value.values : value.type === "number" ? [value.value] : null;
  let was = numbers(a);
  let now = numbers(b);
  if (!was || !now) return { hidden: false, before, after };

  if (LEGACY_NUMBERS.has(field) && allZero(now) && !allZero(was)) return { hidden: true, reason: "cleared" };

  if (a.type === "numbers" && b.type === "numbers" && maxRank) {
    if (RANK_FROM_ONE.has(field) && was.length >= maxRank && now.length >= maxRank) {
      was = was.slice(0, maxRank);
      now = now.slice(0, maxRank);
    } else if (field === "effect_amounts" && was.length > maxRank && now.length > maxRank) {
      was = was.slice(1, maxRank + 1);
      now = now.slice(1, maxRank + 1);
    }
    if (was.every((value, index) => value === now![index])) return { hidden: true, reason: "unusedRanks" };
    return { hidden: false, before: was, after: now };
  }
  return { hidden: false, before, after };
}
