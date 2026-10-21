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
  untiered: silver(65),
  gold: { wr: 90, pr: 5, rarity: "gold" },
};
const tiers: Record<string, number> = {
  shown: 3,
  "also-shown": 1,
  low: 4,
  mid: 3,
  high: 2,
  top: 1,
  gold: 1,
};

describe("rerollOdds", () => {
  it("counts the same-rarity augments off screen with a better tier", () => {
    // Pool: low B, mid A, high S, top S+ (also-shown, untiered and gold left out).
    expect(rerollOdds("shown", ["shown", "also-shown", "other"], rates, tiers)).toEqual({
      up: 0.5,
      poolSize: 4,
    });
  });

  it("goes by the tier, not the win rate", () => {
    // mid (A, 54%) is below shown's 55% but the same tier: not an upgrade.
    const odds = rerollOdds("mid", ["mid"], rates, tiers);
    expect(odds).toEqual({ up: 0.6, poolSize: 5 });
  });

  it("gives an S+ card no chance of a better one", () => {
    expect(rerollOdds("top", ["top", "also-shown"], rates, tiers)?.up).toBe(0);
  });

  it("leaves out augments no longer offered", () => {
    const live = new Set(["shown", "low", "mid"]);
    expect(rerollOdds("shown", ["shown"], rates, tiers, live)).toEqual({ up: 0, poolSize: 2 });
  });

  it("has nothing to say without the card's rate and tier or any replacement", () => {
    expect(rerollOdds("unknown", [], rates, tiers)).toBeNull();
    expect(rerollOdds("untiered", [], rates, tiers)).toBeNull();
    expect(rerollOdds("gold", [], rates, tiers)).toBeNull();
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
