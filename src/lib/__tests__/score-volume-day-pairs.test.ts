import { describe, expect, it } from "vitest";
import { dayPairRates } from "@/lib/score/volume";

/** 60 champions snapshotted on two days of one patch. */
function histories(winRateMove: (i: number) => number) {
  return Array.from({ length: 60 }, (_, i) => [
    { snapshot: "20261002_000000", patch: "26.20", winRate: 50, pickRate: 1 },
    { snapshot: "20261004_000000", patch: "26.20", winRate: 50 + winRateMove(i), pickRate: 1.1 },
  ]);
}
const starts = { "26.20": "2026-10-01" };

describe("dayPairRates", () => {
  it("gives a finite rate when the win rates moved", () => {
    const [pair] = dayPairRates(histories((i) => (i % 2 ? 0.3 : -0.2)), starts);
    expect(Number.isFinite(pair.gamesPerDay)).toBe(true);
  });

  it("gives no rate for a day-pair whose median move is zero, rather than infinite games", () => {
    // Most win rates unchanged (only pick rates moved): the median ratio is 0,
    // so the pair carries no noise information.
    expect(dayPairRates(histories((i) => (i < 40 ? 0 : 0.3)), starts)).toEqual([]);
  });
});
