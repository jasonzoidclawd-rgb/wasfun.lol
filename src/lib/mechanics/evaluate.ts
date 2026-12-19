import type { TooltipPart, TooltipTree, TooltipValue } from "@/lib/game-tooltips/data";

/**
 * Evaluates Riot's own formula for one value (public/data/game-tooltips/<locale>.json, written by
 * scripts/game_tooltips.py from the game files) against a stat sheet. Where the formula needs a
 * stat the sheet lacks, or a level rule the data does not state, the answer is a gap, never a guess.
 *
 * Stat names are the formula's own: "ad", "bonus_ad", "ap", "crit_chance" (1.0 = 100%),
 * "crit_damage" (the whole multiplier, so 1.75 for 175%: Riot's formulas subtract 1 from it).
 */
export type StatSheet = Record<string, number>;
export type Evaluation = { ok: true; value: number } | { ok: false; gap: string };
export type EvalContext = { stats: StatSheet; rank: number; level: number };

export type TooltipFileLike = {
  augments?: Record<string, { text: TooltipPart[] }>;
  spells?: Record<string, Record<string, { text: TooltipPart[] }>>;
  items?: Record<string, { stats?: TooltipPart[]; text?: TooltipPart[] }>;
};

const gap = (reason: string): Evaluation => ({ ok: false, gap: reason });
const isLeaf = (node: TooltipTree): node is TooltipValue => !("mul" in node) && !("add" in node);

/** One entry per rank, or one for every rank. */
function byRank(values: number[], rank: number): number | null {
  if (values.length === 1) return values[0];
  return values[rank - 1] ?? null;
}

/** [at level 1, at level 18]: the data does not say how the levels between are filled. */
function byLevelEnds(values: number[], level: number): number | null {
  if (level === 1) return values[0];
  if (level === 18) return values[1];
  return null;
}

function leaf(value: TooltipValue, ctx: EvalContext): Evaluation {
  if (value.gap) return gap(value.gap);
  if (value.live) return gap(`filled in by the game (${value.live})`);
  if (value.split) return gap("melee and ranged values differ");
  if (value.x) return evaluateTree(value.x, ctx);

  let total = 0;
  if (value.b) {
    const flat = byRank(value.b, ctx.rank);
    if (flat === null) return gap(`no rank ${ctx.rank} value`);
    total += flat;
  }
  if (value.st) {
    const steps = value.st.filter(([from]) => from <= ctx.level);
    if (!steps.length) return gap(`no value below level ${value.st[0][0]}`);
    total += steps[steps.length - 1][1];
  }
  for (const [field, values] of [["lv", value.lv], ["lva", value.lva]] as const) {
    if (!values) continue;
    const atLevel = byLevelEnds(values, ctx.level);
    if (atLevel === null) return gap(`${field}: only level 1 and 18 are stated`);
    total += atLevel;
  }
  for (const ratio of value.r ?? []) {
    const stat = ctx.stats[ratio.s];
    if (stat === undefined) return gap(`stat ${ratio.s} is not on the sheet`);
    let coefficient: number | null = null;
    if (ratio.c) coefficient = byRank(ratio.c, ctx.rank);
    else if (ratio.lv) coefficient = byLevelEnds(ratio.lv, ctx.level);
    if (coefficient === null) return gap(`ratio on ${ratio.s} has no coefficient for this rank or level`);
    total += coefficient * stat;
  }
  return { ok: true, value: total };
}

export function evaluateTree(node: TooltipTree, ctx: EvalContext): Evaluation {
  if (isLeaf(node)) return leaf(node, ctx);
  const parts = "mul" in node ? node.mul : node.add;
  let total = "mul" in node ? 1 : 0;
  for (const part of parts) {
    const out = evaluateTree(part, ctx);
    if (!out.ok) return out;
    total = "mul" in node ? total * out.value : total + out.value;
  }
  return { ok: true, value: total };
}

/** The value in a tooltip part list whose slot name is `slot`. */
export function slotValue(parts: TooltipPart[] | undefined, slot: string): TooltipValue | null {
  for (const part of parts ?? []) if (typeof part !== "string" && part.n === slot) return part;
  return null;
}
