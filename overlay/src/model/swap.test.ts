import { describe, expect, it } from "vitest";
import type { AugmentRate } from "./reroll";
import { compareSwap, directionOf } from "./swap";

const rate = (wr: number, picks: Record<string, number> = {}): AugmentRate => ({
  wr,
  pr: null,
  rarity: "gold",
  picks,
  prPicks: {},
  wrChange: null,
  prChange: null,
});

describe("directionOf", () => {
  it("rounds the way the site's arrows do", () => {
    expect(directionOf(0.8)).toBe("up");
    expect(directionOf(-0.8)).toBe("down");
    expect(directionOf(0.04)).toBe("flat");
    expect(directionOf(-0.04)).toBe("flat");
    expect(directionOf(0.1)).toBe("up");
  });
});

describe("compareSwap", () => {
  it("follows the tier letters, with the win-rate gap when it agrees", () => {
    expect(
      compareSwap({ before: rate(48.1), after: rate(50.2), pick: null, beforeTier: "B", afterTier: "A" }),
    ).toEqual({ direction: "up", points: 2.1 });
    expect(
      compareSwap({ before: rate(52), after: rate(49.5), pick: null, beforeTier: "S", afterTier: "B" }),
    ).toEqual({ direction: "down", points: -2.5 });
  });

  it("never shows a number that contradicts the letters", () => {
    // The new card has the better letter but the lower raw win rate.
    expect(
      compareSwap({ before: rate(51), after: rate(50.6), pick: null, beforeTier: "B", afterTier: "A" }),
    ).toEqual({ direction: "up", points: null });
  });

  it("lets the win rate decide when the letters tie", () => {
    expect(
      compareSwap({ before: rate(50), after: rate(51.3), pick: null, beforeTier: "A", afterTier: "A" }),
    ).toEqual({ direction: "up", points: 1.3 });
    expect(
      compareSwap({ before: rate(50), after: rate(50.02), pick: null, beforeTier: "A", afterTier: "A" }),
    ).toEqual({ direction: "flat", points: 0 });
  });

  it("compares the pick's own rates only when both cards have one", () => {
    const was = rate(50, { "2": 47 });
    const now = rate(51, { "2": 55 });
    expect(compareSwap({ before: was, after: now, pick: 2, beforeTier: "A", afterTier: "A" })).toEqual({
      direction: "up",
      points: 8,
    });
    // One has no rate for pick 2: both averages, not a pick rate against an average.
    expect(
      compareSwap({ before: rate(50), after: now, pick: 2, beforeTier: "A", afterTier: "A" }),
    ).toEqual({ direction: "up", points: 1 });
  });

  it("falls back to the letters alone when a rate is missing", () => {
    expect(compareSwap({ before: null, after: rate(50), pick: null, beforeTier: "C", afterTier: "S+" })).toEqual({
      direction: "up",
      points: null,
    });
    expect(compareSwap({ before: null, after: null, pick: null, beforeTier: "A", afterTier: "A" })).toEqual({
      direction: "flat",
      points: null,
    });
  });

  it("uses the win rate alone when the replaced card had no grade", () => {
    expect(
      compareSwap({ before: rate(48), after: rate(50), pick: null, beforeTier: null, afterTier: "A" }),
    ).toEqual({ direction: "up", points: 2 });
  });

  it("says nothing when nothing can be compared", () => {
    expect(compareSwap({ before: null, after: rate(50), pick: null, beforeTier: null, afterTier: "A" })).toBeNull();
  });
});
