import { describe, expect, test } from "vitest";
import type { AugmentStats } from "@/lib/augments/broadcast-stats";
import { buildChampionPlan, empiricalWhy } from "@/lib/champion-plans/build";
import type { PickPayload } from "@/lib/score/pick-payload";

// Fable review 2026-10-27: on 38,110 Plan rows a kit-tag match moved a
// champion's WR with an augment by ~0.3 points, while a third of measured rows
// sit 2+ points from their usual edge. Reasons come from those numbers instead.
const row = (wr: number, games: number, stages: Record<string, { wr: number; pr: number | null; games: number }> = {}) => ({
  augmentId: "X", wr, pr: 1, games, lift: wr - 50, tier: null, picks: [], highWr: null, highGames: null, stages,
});

describe("empiricalWhy", () => {
  test("better or worse when the champion beats or trails the augment's usual edge by 2+ points", () => {
    // usual edge +1 (global 51); on this champion +4 → +3 relative
    expect(empiricalWhy(row(54, 5000), 51, 400)).toEqual({ kind: "better" });
    expect(empiricalWhy(row(47, 5000), 51, 400)).toEqual({ kind: "worse" });
  });

  test("a high-WR augment that is merely as good here as everywhere is par, not better", () => {
    expect(empiricalWhy(row(55, 5000), 54, 400)).toEqual({ kind: "par" });
  });

  test("one pick clearly strongest names that pick", () => {
    const stages = { "1": { wr: 55, pr: 1, games: 3000 }, "2": { wr: 51, pr: 1, games: 2000 }, "3": { wr: 50, pr: 1, games: 100 } };
    expect(empiricalWhy(row(52, 5100, stages), 51, 400)).toEqual({ kind: "bestPick", pick: "1" });
  });

  test("thin rows say rarely taken; no global number gives no empirical reason", () => {
    expect(empiricalWhy(row(70, 120), 50, 400)).toEqual({ kind: "rare" });
    expect(empiricalWhy(row(54, 5000), null, 400)).toBeNull();
  });
});

describe("buildChampionPlan reasons", () => {
  const payload = {
    champion: { slug: "x", name: "X", icon: null, letter: null, outlined: false, winRate: 50 },
    meta: { patch: "26.21", dataDate: "2026-10-25", provider: "fixture", tau: 1 },
    rarities: {
      prismatic: [{ id: "X", name: "Ex", icon: "", letter: "A", outlined: false, order: 0, plan: true, m: 1, v: 1, winRate: 51, pick: null, gamble: false }],
      gold: [],
      silver: [],
    },
    boots: [],
    builds: [],
  } as unknown as PickPayload;
  const stats = { patch: "26.21", dataDate: "2026-10-25", byId: new Map([["X", { wr: 51, pr: 1, wrDay: null, prDay: null, thin: false, tier: null }]]) } as unknown as AugmentStats;
  const base = {
    payload,
    championKit: ["attack"],
    catalog: [{ augmentId: "X", slug: "x", icon: "", rarity: "prismatic", kit_tags: ["attack"] }],
    stats,
    champion: { championWr: 50, rows: [row(54, 5000)] },
    minGames: 400,
  };

  test("kit reasons stay the default", () => {
    expect(buildChampionPlan(base).columns[0].rows[0].why).toEqual({ kind: "fits", tags: ["attack"] });
  });

  test("empirical reasons replace them when asked for", () => {
    const plan = buildChampionPlan({ ...base, reasons: "empirical" });
    expect(plan.reasons).toBe("empirical");
    expect(plan.columns[0].rows[0].why).toEqual({ kind: "better" });
  });
});
