import { describe, expect, it } from "vitest";
import { computePickStages, PICK_MIN_GAMES, type PickStagesFeed } from "@/lib/augments/pick-stages";

const stage = (winRate: number, games: number) => ({ winRate, pickRate: 10, games });

const feed = (status = "champion-specific"): PickStagesFeed => ({
  provenance: { provider: "aramkit" },
  semantics: { "augments[].winRate": { status } },
  champions: {
    nocturne: {
      augments: [
        { augmentId: "A", stages: { "1": stage(55, 900), "2": stage(51, 800) } },
        { augmentId: "B", stages: { "1": stage(60, PICK_MIN_GAMES - 1), "2": stage(58, 700) } },
        { augmentId: "C", stages: { "1": stage(53, 2000) } },
        { augmentId: "D" },
      ],
    },
  },
});

describe("computePickStages", () => {
  it("ranks each pick by the champion's own win rate, above the games floor", () => {
    const r = computePickStages(feed(), "nocturne");
    expect(r.available).toBe(true);
    if (!r.available) return;
    expect(r.provider).toBe("aramkit");
    expect(r.picks.map((p) => p.pick)).toEqual([1, 2]);
    expect(r.picks[0].rows.map((x) => x.augmentId)).toEqual(["A", "C"]);
    expect(r.picks[0].ranked).toBe(2);
    expect(r.picks[1].rows.map((x) => x.augmentId)).toEqual(["B", "A"]);
  });

  it("caps the rows shown, never the count", () => {
    const r = computePickStages(feed(), "nocturne", { shown: 1 });
    if (!r.available) throw new Error("unavailable");
    expect(r.picks[0].rows).toHaveLength(1);
    expect(r.picks[0].ranked).toBe(2);
  });

  it("refuses rates that are not the champion's own", () => {
    for (const status of ["global-copy", "mixed", "unknown"]) {
      expect(computePickStages(feed(status), "nocturne")).toEqual({ available: false, reason: "no-champion-rates" });
    }
  });

  it("is unavailable when the feed has no per-pick rows for the champion", () => {
    expect(computePickStages(feed(), "teemo")).toEqual({ available: false, reason: "no-stages" });
  });
});
