import { describe, expect, it } from "vitest";
import { parseChampionRates, rerollOdds, type AugmentRate } from "./reroll";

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

describe("parseChampionRates", () => {
  const body = {
    provider: "aramkit",
    patch: "26.20",
    dataDate: "2026-10-17",
    champion: "garen",
    augments: {
      "tank-engine": { wr: 55.4, pr: 12.1, rarity: "gold" },
      deft: { wr: 47.1, pr: null, rarity: "silver" },
      broken: { wr: "55", pr: 1, rarity: "gold" },
      odd: { wr: 50, pr: 1, rarity: "mythic" },
    },
  };

  it("keeps the well-formed rows of the champion asked for", () => {
    expect(parseChampionRates(body, "garen")).toEqual({
      provider: "aramkit",
      patch: "26.20",
      dataDate: "2026-10-17",
      augments: {
        "tank-engine": { wr: 55.4, pr: 12.1, rarity: "gold" },
        deft: { wr: 47.1, pr: null, rarity: "silver" },
      },
      tiers: null,
      live: [],
    });
  });

  it("reads the tiers and live augment names when the site sends them", () => {
    const withTiers = {
      ...body,
      augments: {
        "tank-engine": { wr: 55.4, pr: 12.1, rarity: "gold", tier: 2 },
        deft: { wr: 47.1, pr: null, rarity: "silver", tier: null },
        odd: { wr: 50, pr: 1, rarity: "gold", tier: 7 },
      },
      live: [
        { slug: "heavy-crown", rarity: "gold", names: ["Heavy Crown", "沉重王冠", 3] },
        { slug: "bad", rarity: "mythic", names: ["Bad"] },
        { slug: "empty", rarity: "silver", names: [] },
      ],
    };
    const rates = parseChampionRates(withTiers, "garen");
    expect(rates?.tiers).toEqual({ "tank-engine": 2 });
    expect(rates?.live).toEqual([
      { slug: "heavy-crown", rarity: "gold", names: ["Heavy Crown", "沉重王冠"] },
    ]);
  });

  it("ignores an answer for another champion or an error body", () => {
    expect(parseChampionRates(body, "teemo")).toBeNull();
    expect(parseChampionRates({ error: "augment-stats-unavailable" }, "garen")).toBeNull();
    expect(parseChampionRates(null, "garen")).toBeNull();
  });
});
