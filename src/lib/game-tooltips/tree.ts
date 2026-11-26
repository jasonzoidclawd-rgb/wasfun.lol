import type { TooltipRatio, TooltipTree, TooltipValue } from "@/lib/game-tooltips/data";
import { isFractionStat } from "@/lib/game-tooltips/ratio";

/**
 * Riot's formula as text when its inputs multiply each other, so it is no
 * "base (+ratio)": Sivir Q is
 * "(60 / 85 / 110 + 70% bonus AD) × (100% + 40% × crit chance × (crit damage − 100%))".
 *
 * A bracket made only of small plain numbers and fraction stats (crit chance,
 * crit damage, attack speed) is a multiplier and is printed in percent; every
 * other bracket keeps the page's usual numbers. Either way the text is the
 * same arithmetic; the choice only decides how it reads.
 */
export type TreeFormat = {
  /** A number in the page's language, at most `max` decimals. */
  num: (value: number, max?: number) => string;
  statLabel: (stat: string) => string;
  /** The page's own ratio text ("+60% AP", "+0.5 per 100% bonus attack speed"); `percent` as in ratio.ts. */
  ratioText: (ratio: TooltipRatio, percent: boolean) => string;
  /** The page's own flat part ("60 / 85 / 110", "5–60 (based on level)"). */
  flatText: (value: TooltipValue) => string;
};

const isLeaf = (node: TooltipTree): node is TooltipValue => !("mul" in node) && !("add" in node);
// 0.3 × 100 is 30.000000000000004
const hundred = (value: number) => Math.round(value * 1e6) / 1e4;

type Kind = "quantity" | "fraction" | "number";

function kind(node: TooltipTree): Kind {
  if (!isLeaf(node)) {
    const kinds = ("mul" in node ? node.mul : node.add).map(kind);
    return kinds.includes("quantity") ? "quantity" : kinds.includes("fraction") ? "fraction" : "number";
  }
  const ratios = node.r ?? [];
  const flats = [...(node.b ?? []), ...(node.lv ?? []), ...(node.lva ?? []), ...(node.st ?? []).map(([, x]) => x)];
  const fractions = ratios.every((r) => r.u !== "per" && isFractionStat(r.s));
  // "1.5 + 0.25% bonus AD", "0.12 + 0.02% AP": a multiplier near 1 that grows by under 1% per point
  const slight =
    flats.some((x) => x !== 0) &&
    flats.every((x) => Math.abs(x) <= 3) &&
    ratios.every((r) => r.u !== "per" && (isFractionStat(r.s) || (r.lv ?? r.c ?? []).every((c) => Math.abs(c) < 0.01)));
  if (!(fractions || slight) || flats.some((x) => Math.abs(x) > 10)) return "quantity";
  return ratios.length ? "fraction" : "number";
}

const times100 = (v: TooltipValue): TooltipValue => ({
  ...v,
  pct: true,
  ...(v.b ? { b: v.b.map(hundred) } : {}),
  ...(v.lv ? { lv: v.lv.map(hundred) } : {}),
  ...(v.lva ? { lva: v.lva.map(hundred) } : {}),
  ...(v.st ? { st: v.st.map(([level, x]): [number, number] => [level, hundred(x)]) } : {}),
});

function ratioTerm(r: TooltipRatio, percent: boolean, alone: boolean, fmt: TreeFormat): string {
  const coefs = r.lv ?? r.c ?? [];
  const fraction = isFractionStat(r.s);
  const one = coefs.every((c) => Math.abs(c - 1) < 1e-9);
  // "AD × …", "Fury × …", "crit damage − 100%": a whole stat needs no "100%" in front
  if (r.u !== "per" && one && (alone || (percent && fraction))) return fmt.statLabel(r.s);
  if (percent && (fraction || r.u === "per")) {
    const amount = coefs.map((c) => fmt.num(hundred(c), 2)).join(r.lv ? "–" : " / ");
    return fraction ? `${amount}% × ${fmt.statLabel(r.s)}` : `${amount}% ${fmt.statLabel(r.s)}`;
  }
  // Under 1% per point is a slight multiplier ("150% + 25% per 100 bonus AD", Volibear W): the
  // coefficient is a fraction per point, so in percent points it is 100 times that.
  if (!fraction && r.u !== "per" && coefs.every((c) => Math.abs(c * 100) < 1))
    return fmt.ratioText({ ...r, ...(r.lv ? { lv: r.lv.map(hundred) } : { c: coefs.map(hundred) }) }, true).replace(/^\+/, "");
  return fmt.ratioText(r, false).replace(/^\+/, "");
}

/** [text, how many terms it adds up] */
function leafText(v: TooltipValue, percent: boolean, fmt: TreeFormat): [string, number] {
  const ratios = v.r ?? [];
  const shown = percent ? times100(v) : v;
  const hasFlat = Boolean(v.b || v.lv || v.st) && !(v.b?.length === 1 && v.b[0] === 0 && ratios.length > 0);
  const terms = ratios.map((r) => ratioTerm(r, percent, !hasFlat && ratios.length === 1, fmt));
  const ladder = v.st || v.lv || v.lva ? 1 : 0; // "5–60 (based on level)" is bracketed inside a product
  if (!hasFlat) return [terms.join(" + "), terms.length];
  if (v.b?.length === 1 && v.b[0] < 0 && !v.lva && terms.length) {
    // "crit damage − 100%", not "-100% + crit damage"
    return [`${terms.join(" + ")} − ${fmt.flatText({ ...shown, b: [-(shown.b as number[])[0]] })}`, terms.length + 1];
  }
  return [[fmt.flatText(shown), ...terms].join(" + "), terms.length + 1 + ladder];
}

function nodeText(node: TooltipTree, percent: boolean, fmt: TreeFormat): [string, number] {
  if ("mul" in node) {
    const factors = node.mul.map((child) => {
      const [text, terms] = nodeText(child, percent || kind(child) === "fraction", fmt);
      return "add" in child || terms > 1 ? `(${text})` : text;
    });
    return [factors.join(" × "), 1];
  }
  if ("add" in node) {
    const inner = percent || kind(node) !== "quantity";
    const terms = node.add.map((child) => nodeText(child, inner, fmt)[0]);
    return [terms.join(" + "), terms.length];
  }
  return leafText(node, percent, fmt);
}

/** `percent`: the whole formula is a percent (mDisplayAsPercent), so every plain number in it is one. */
export function treeText(tree: TooltipTree, percent: boolean, fmt: TreeFormat): string {
  return nodeText(tree, percent, fmt)[0];
}
