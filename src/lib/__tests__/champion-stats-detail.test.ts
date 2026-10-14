import { describe, expect, it } from "vitest";
import {
  computeChampionAugmentTable,
  computeChampionPerformance,
  type ChampionStatsFeed,
} from "@/lib/champions/champion-stats-detail";

const feed = (status = "champion-specific"): ChampionStatsFeed => ({
  provenance: { provider: "aramkit" },
  semantics: { "augments[].winRate": { status } },
  profileUnits: { kda: "ratio", damageShare: "percent" },
  champions: {
    nocturne: {
      winRate: 48.5,
      games: 3000,
      sourceRank: 95,
      sideWinRate: { blue: 50.8, red: 46.8 },
      profile: { kda: 2.8, damageShare: 21, notOurs: 9 },
      high: { winRate: 49.6, pickRate: 3.1, games: 750, sourceTier: 3 },
      augments: [
        { augmentId: "A", winRate: 52, appearanceRate: 8, games: 900, sourceTier: 1, availableStages: [1, 2, 3, 4],
          high: { winRate: 55, games: 200 }, stages: { "1": { winRate: 53, pickRate: 2, games: 300 } } },
        { augmentId: "B", winRate: 45, games: 100 },
        { augmentId: null, winRate: 60, games: 1000 },
      ],
    },
    teemo: { games: 1000, profile: { kda: 3.4, damageShare: 25 } },
    zed: { games: 1000, profile: { kda: 1.6 } },
  },
});

describe("computeChampionPerformance", () => {
  it("places each per-game average among every champion, with a games-weighted average", () => {
    const p = computeChampionPerformance(feed(), "nocturne");
    expect(p).not.toBeNull();
    if (!p) return;
    expect(p.stats.map((s) => s.key)).toEqual(["kda", "damageShare"]);
    const kda = p.stats[0];
    expect([kda.rank, kda.count, kda.unit]).toEqual([2, 3, "ratio"]);
    expect(kda.average).toBeCloseTo((2.8 * 3000 + 3.4 * 1000 + 1.6 * 1000) / 5000);
    expect(p.sides).toEqual({ blue: 50.8, red: 46.8 });
    expect(p.high).toEqual({ wr: 49.6, pr: 3.1, games: 750, tier: "A" });
    expect([p.games, p.rank, p.count]).toEqual([3000, 95, 3]);
  });

  it("is null when the provider publishes nothing beyond the header", () => {
    const f = feed();
    f.champions.ahri = { winRate: 50, games: 10 };
    expect(computeChampionPerformance(f, "ahri")).toBeNull();
    expect(computeChampionPerformance(f, "missing")).toBeNull();
  });
});

describe("computeChampionAugmentTable", () => {
  it("lists the champion's own rows with lift over its own win rate", () => {
    const t = computeChampionAugmentTable(feed(), "nocturne");
    expect(t?.championWr).toBe(48.5);
    expect(t?.rows.map((r) => r.augmentId)).toEqual(["A", "B"]);
    const a = t!.rows[0];
    expect([a.lift, a.tier, a.picks, a.highWr, a.highGames]).toEqual([3.5, "S+", [1, 2, 3, 4], 55, 200]);
    expect(a.stages).toEqual({ "1": { wr: 53, pr: 2, games: 300 } });
    expect(t!.rows[1]).toMatchObject({ pr: null, tier: null, picks: [], highWr: null, lift: -3.5 });
  });

  it("refuses rates that are not the champion's own", () => {
    for (const status of ["global-copy", "mixed", "unknown"]) {
      expect(computeChampionAugmentTable(feed(status), "nocturne")).toBeNull();
    }
  });
});
