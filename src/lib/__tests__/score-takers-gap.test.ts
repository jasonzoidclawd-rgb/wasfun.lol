import { describe, expect, test } from "vitest";
import { augmentPosteriors, type Feeds } from "@/lib/score/engine";

// The takers baseline weights each champion by its pick rate. With no champion
// pick rate in the feed it was 0/0: every posterior came out NaN and gradeSet
// gave every augment of the rarity a D. No pick rates is a gap: no grades.
const rows = ["a", "b", "c", "d"].map((slug, i) => ({
  sourceSlug: slug, augmentId: slug, name: slug, rarity: "gold" as const,
  availability: "live", winRate: 46 + i * 2, pickRate: 5 + i,
}));
const champion = (pickRate: number | null) => ({
  winRate: 50, pickRate, patch: "x", dataDate: "x", items: {},
  augments: [{ rarity: "gold" as const, sourceSlug: "a", augmentId: "a", appearanceRate: 10, winRate: null }],
});
const feeds = (pickRate: number | null): Feeds => ({
  augmentRows: rows, champions: { x: champion(pickRate), y: champion(pickRate) }, championWinRates: "global-copy",
});

describe("takers baseline without champion pick rates", () => {
  test("no champion pick rate gives no posteriors, not NaN ones", () => {
    expect(augmentPosteriors(feeds(null), "gold", { volume: 1e6 })).toEqual([]);
    expect(augmentPosteriors(feeds(0), "gold", { volume: 1e6 })).toEqual([]);
  });

  test("with pick rates every posterior is a number", () => {
    const posteriors = augmentPosteriors(feeds(3), "gold", { volume: 1e6 });
    expect(posteriors).toHaveLength(4);
    for (const p of posteriors) expect(Number.isFinite(p.m) && Number.isFinite(p.v)).toBe(true);
  });
});
