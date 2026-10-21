import { describe, expect, it } from "vitest";
import { rerollOdds, type AugmentRate } from "./reroll";

const silver = (wr: number): AugmentRate => ({ wr, pr: 5, rarity: "silver" });
const rates: Record<string, AugmentRate> = {
  shown: silver(55),
  "also-shown": silver(70),
  low: silver(50),
  mid: silver(54),
  high: silver(60),
  top: silver(62),
  gold: { wr: 90, pr: 5, rarity: "gold" },
};

describe("rerollOdds", () => {
  it("compares the card with the same-rarity augments not on screen", () => {
    // Pool: low 50, mid 54, high 60, top 62 (also-shown and gold left out).
    expect(rerollOdds("shown", ["shown", "also-shown", "other"], rates)).toEqual({
      better: 0.5,
      change: 1.5,
      poolSize: 4,
    });
  });

  it("says a reroll of the best card is a likely loss", () => {
    const odds = rerollOdds("top", ["top", "also-shown"], rates);
    expect(odds?.better).toBe(0);
    expect(odds?.change).toBeLessThan(0);
  });

  it("has nothing to say without the card's own rate or any replacement", () => {
    expect(rerollOdds("unknown", [], rates)).toBeNull();
    expect(rerollOdds("gold", [], rates)).toBeNull();
  });
});
