import { describe, expect, it } from "vitest";
import type { TooltipRatio, TooltipTree, TooltipValue } from "@/lib/game-tooltips/data";
import { tooltipNumber } from "@/lib/game-tooltips/number";
import { treeText, type TreeFormat } from "@/lib/game-tooltips/tree";

// The page's formatters, reduced to plain English so the tree's own wording is what is read.
const fmt: TreeFormat = {
  num: (value) => String(value),
  statLabel: (stat) => stat,
  ratioText: (r: TooltipRatio, percent: boolean) =>
    r.u === "per"
      ? `+${(r.c ?? []).join(" / ")} per stack`
      : percent
        ? `+${(r.c ?? r.lv ?? []).map((c) => Math.round(c * 1e4) / 100).join(" / ")}% per 100 ${r.s}`
        : `+${(r.c ?? r.lv ?? []).map((c) => Math.round(c * 1e4) / 100).join(" / ")}% ${r.s}`,
  flatText: (v: TooltipValue) => {
    const pct = v.pct ? "%" : "";
    if (v.lv) return `${v.lv[0]}${pct}–${v.lv[1]}${pct} (based on level)`;
    return (v.b ?? []).map((x) => x + pct).join(" / ");
  },
};
const ratio = (s: string, c: number[]): TooltipRatio => ({ s, c, u: "pct" });
const critMultiplier = (k: number): TooltipTree => ({
  add: [{ b: [1] }, { mul: [{ b: [0], r: [ratio("crit_chance", [k])] }, { b: [-1], r: [ratio("crit_damage", [1])] }] }],
});

describe("tooltip numbers", () => {
  it("prints float noise as the number meant and never a non-zero number as zero", () => {
    expect(tooltipNumber(1.15 * 100, "en", 1)).toBe("115"); // was "115.0"
    expect(tooltipNumber(0.005, "en", 1)).toBe("0.005"); // Smolder Q, was "0.0"
    expect(tooltipNumber(0.02, "en", 1)).toBe("0.020"); // never a two-decimal percent
    expect(tooltipNumber(56.98, "en", 1)).toBe("57.0");
    expect(tooltipNumber(37.5, "de")).toBe("37,5");
    expect(tooltipNumber(0, "en", 1)).toBe("0");
  });
});

describe("formula tree text", () => {
  it("prints a multiplier near 1 that grows slightly per point in percent", () => {
    const volibearW: TooltipTree = { mul: [{ b: [5, 30], r: [ratio("ad", [1.1])] }, { b: [1.5], r: [ratio("bonus_ad", [0.0025])] }] };
    // 1.5 + 0.0025 x bonus AD: in percent points that is 25 per 100 bonus AD (the page's own wording)
    expect(treeText(volibearW, false, fmt)).toBe("(5 / 30 + 110% ad) × (150% + 25% per 100 bonus_ad)");
    // health per Fury is an amount, not a multiplier: 1.2% AP per point is no slight growth
    const perFury: TooltipTree = { mul: [{ b: [0], r: [ratio("fury", [1])] }, { b: [0.5, 0.95], r: [ratio("ap", [0.012])] }] };
    expect(treeText(perFury, false, fmt)).toBe("fury × (0.5 / 0.95 + 1.2% ap)");
  });

  it("writes a damage sum times a crit multiplier, the multiplier in percent", () => {
    const sivirQ: TooltipTree = { mul: [{ b: [60, 85, 110], r: [ratio("bonus_ad", [0.7])] }, critMultiplier(0.4)] };
    expect(treeText(sivirQ, false, fmt)).toBe(
      "(60 / 85 / 110 + 70% bonus_ad) × (100% + 40% × crit_chance × (crit_damage − 100%))",
    );
  });

  it("leaves a count or a rank ladder that multiplies as a plain number", () => {
    expect(treeText({ mul: [critMultiplier(1), { b: [22] }] }, false, fmt)).toBe(
      "(100% + crit_chance × (crit_damage − 100%)) × 22",
    );
    expect(treeText({ mul: [{ b: [30, 50], r: [ratio("ap", [0.12])] }, { b: [1.3, 1.35] }] }, false, fmt)).toBe(
      "(30 / 50 + 12% ap) × 1.3 / 1.35",
    );
  });

  it("prints every plain number as a percent when the whole formula is one", () => {
    const asheP: TooltipTree = {
      add: [{ b: [1] }, { mul: [{ b: [0], r: [ratio("crit_chance", [1])] }, { b: [1], r: [ratio("bonus_crit_damage", [1])] }] }],
    };
    expect(treeText(asheP, true, fmt)).toBe("100% + crit_chance × (100% + bonus_crit_damage)");
  });

  it("names a whole stat without 100% in front and brackets a level range inside a product", () => {
    const katarinaR: TooltipTree = {
      mul: [{ b: [0], r: [ratio("bonus_ad", [1])] }, { b: [0.16], r: [ratio("bonus_attack_speed", [0.5])] }],
    };
    expect(treeText(katarinaR, false, fmt)).toBe("bonus_ad × (16% + 50% × bonus_attack_speed)");
    expect(treeText({ mul: [{ b: [30, 50, 70], r: [ratio("ap", [0.12])] }, { lv: [1.3, 1.6] }] }, false, fmt)).toBe(
      "(30 / 50 / 70 + 12% ap) × (1.3–1.6 (based on level))",
    );
  });

  it("keeps a sum's product unbracketed and a per-stack amount as the page writes it", () => {
    const yasuoQ: TooltipTree = { add: [{ b: [20, 45] }, { mul: [{ b: [0], r: [ratio("ad", [1])] }, { b: [0], r: [ratio("crit_damage", [1])] }] }] };
    expect(treeText(yasuoQ, false, fmt)).toBe("20 / 45 + ad × crit_damage");
    const perStack: TooltipTree = { mul: [{ b: [0], r: [{ s: "stacks.x", c: [0.25], u: "per" }] }, critMultiplier(1.4)] };
    expect(treeText(perStack, false, fmt)).toBe("0.25 per stack × (100% + 140% × crit_chance × (crit_damage − 100%))");
  });
});
