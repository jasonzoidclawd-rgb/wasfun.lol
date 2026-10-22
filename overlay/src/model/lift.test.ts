import { describe, expect, it } from "vitest";
import { cardLift, formatLift, screenTie, type CardLift } from "./lift";
import type { AugmentRate } from "./reroll";

const rate: AugmentRate = {
  wr: 55.4,
  pr: 12.1,
  rarity: "gold",
  picks: { "1": 58.5, "4": 52 },
  conf: "solid",
  pickConf: { "1": "solid", "4": "thin" },
};
const baselines = { all: 54.3, "1": 56.0, "4": 53.1 };

describe("cardLift", () => {
  it("compares the pick's win rate with the champion's average at that pick", () => {
    expect(cardLift(rate, 1, baselines, 52.3)).toEqual({ lift: 2.5, thin: false, allPicks: false });
    expect(cardLift(rate, 4, baselines, 52.3)).toEqual({ lift: -1.1, thin: true, allPicks: false });
  });

  it("falls back to all picks, and says so, when the pick has too few games or is unknown", () => {
    expect(cardLift(rate, 2, baselines, 52.3)).toEqual({ lift: 1.1, thin: false, allPicks: true });
    expect(cardLift(rate, null, baselines, 52.3)).toEqual({ lift: 1.1, thin: false, allPicks: true });
  });

  it("uses the champion's win rate when the site sends no averages, and nothing without either", () => {
    expect(cardLift(rate, 2, {}, 52.3)).toEqual({ lift: 3.1, thin: false, allPicks: true });
    expect(cardLift(rate, 1, {}, null)).toBeNull();
  });
});

describe("screenTie", () => {
  const lift = (value: number, thin = false): CardLift => ({ lift: value, thin, allPicks: false });

  it("calls the two best cards a tie when they are within each other's noise", () => {
    // Solid ± 1.0 each: a tie under √2 ≈ 1.41 points apart.
    expect(screenTie([lift(2.0), lift(0.7), lift(-3)])).toBe(true);
    expect(screenTie([lift(2.0), lift(0.5), lift(-3)])).toBe(false);
    // A thin card widens it to √(2.2² + 1²) ≈ 2.42.
    expect(screenTie([lift(2.0), lift(-0.3, true)])).toBe(true);
  });

  it("needs two cards with numbers", () => {
    expect(screenTie([lift(2.0), null, null])).toBe(false);
    expect(screenTie([])).toBe(false);
  });
});

describe("formatLift", () => {
  it("signs the number and marks thin data", () => {
    expect(formatLift({ lift: 2.1, thin: false, allPicks: false })).toBe("+2.1");
    expect(formatLift({ lift: -1.6, thin: true, allPicks: false })).toBe("≈−1.6");
    expect(formatLift({ lift: 0, thin: false, allPicks: true })).toBe("0.0");
  });
});
