import { describe, expect, it } from "vitest";
import { feedVolume } from "@/lib/score/pack";
import { volumeFromPairGames } from "@/lib/score/volume";

/** ARAMGG publishes no snapshot history, but does publish champion+augment pair games. */
const champion = (pickRate: number, pairGames: (number | null)[]) => ({
  winRate: 50,
  pickRate,
  patch: "26.19",
  dataDate: "2026-10-07",
  augments: pairGames.map((games, i) => ({ rarity: "gold" as const, sourceSlug: `a${i}`, augmentId: null, appearanceRate: 1, winRate: 50, games })),
  items: {},
});

describe("grade volume without snapshot history", () => {
  const field = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`c${i}`, champion(2, [100 + i, 40, null])]));

  it("bounds the total from below by each champion's largest pair count over its pick rate", () => {
    const v = volumeFromPairGames(Object.values(field));
    expect(v?.status).toBe("lower-bound");
    expect(v?.champions).toBe(60);
    // ratios are (100..159) / 0.02; their median is 129.5 / 0.02
    expect(v?.games).toBeCloseTo(129.5 / 0.02);
  });

  it("refuses a partial field and rows without counts", () => {
    expect(volumeFromPairGames(Object.values(field).slice(0, 10))).toBeNull();
    expect(volumeFromPairGames(Array.from({ length: 60 }, () => champion(2, [null, null])))).toBeNull();
  });

  it("an ARAMGG build feed gets a volume, so grades are not blanked", () => {
    const v = feedVolume({ patch: "26.19", dataDate: "2026-10-07", champions: field }, {});
    expect(v?.games).toBeGreaterThan(0);
  });
});
