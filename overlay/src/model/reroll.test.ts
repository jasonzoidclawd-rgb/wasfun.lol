import { describe, expect, it } from "vitest";
import {
  parseChampionRates,
  pickWinRate,
  poolIsCurrent,
  rerollBeatsBest,
  type AugmentRate,
  type ChampionRates,
} from "./reroll";

// Tiers: 1 = S+ … 5 = C.
const pool: Record<string, number> = {
  "card-a": 3,
  "card-b": 2,
  "card-c": 4,
  low: 5,
  mid: 3,
  high: 2,
  top: 1,
  "gold-top": 1,
};
const rarityOf = new Map<string, AugmentRate["rarity"]>([
  ["card-a", "silver"],
  ["card-b", "silver"],
  ["card-c", "silver"],
  ["low", "silver"],
  ["mid", "silver"],
  ["high", "silver"],
  ["top", "silver"],
  ["gold-top", "gold"],
]);
const cards = ["card-a", "card-b", "card-c"];

describe("rerollBeatsBest", () => {
  it("counts the same-rarity augments off screen that beat the best card", () => {
    // Best on screen: card-b (S). Pool off screen: low C, mid A, high S, top S+.
    expect(rerollBeatsBest(cards, [3, 2, 4], pool, rarityOf)).toEqual({ up: 0.25, poolSize: 4, best: 1 });
  });

  it("does not count an equal tier as better", () => {
    expect(rerollBeatsBest(cards, [3, 3, 4], pool, rarityOf)).toEqual({ up: 0.5, poolSize: 4, best: 0 });
  });

  it("skips cards without a tier when finding the best", () => {
    expect(rerollBeatsBest(cards, [null, null, 4], pool, rarityOf)?.best).toBe(2);
    expect(rerollBeatsBest(cards, [null, null, null], pool, rarityOf)).toBeNull();
  });

  it("gives an S+ card nothing to beat", () => {
    expect(rerollBeatsBest(["top", "low", "mid"], [1, 5, 3], pool, rarityOf)?.up).toBe(0);
  });

  it("has nothing to say when nothing could come up", () => {
    expect(rerollBeatsBest(["gold-top"], [1], pool, rarityOf)).toBeNull();
    expect(rerollBeatsBest(["unknown"], [2], pool, rarityOf)).toBeNull();
  });
});

describe("poolIsCurrent", () => {
  const rates = (patch: string | null, gamePatch: string | null, withPool = true): ChampionRates => ({
    provider: "aramkit",
    patch,
    dataDate: null,
    augments: {},
    tiers: null,
    live: [],
    pool: withPool ? { a: 1 } : null,
    gamePatch,
    championWr: null,
    baselines: {},
    builds: null,
  });

  it("holds only when the data is for the patch being played", () => {
    expect(poolIsCurrent(rates("26.21", "26.21"))).toBe(true);
    expect(poolIsCurrent(rates("26.20", "26.21"))).toBe(false);
    expect(poolIsCurrent(rates("26.21", null))).toBe(false);
    expect(poolIsCurrent(rates("26.21", "26.21", false))).toBe(false);
    expect(poolIsCurrent(null)).toBe(false);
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
        "tank-engine": { wr: 55.4, pr: 12.1, rarity: "gold", picks: {} },
        deft: { wr: 47.1, pr: null, rarity: "silver", picks: {} },
      },
      tiers: null,
      live: [],
      pool: null,
      gamePatch: null,
      championWr: null,
      baselines: {},
      builds: null,
    });
  });

  it("reads the champion's own average, confidence classes and new augments", () => {
    const rates = parseChampionRates(
      {
        ...body,
        championWr: 52.3,
        baselines: { all: 54.3, "1": 58.5, "5": 40, bad: "x" },
        augments: {
          "tank-engine": {
            wr: 55.4,
            pr: 12.1,
            rarity: "gold",
            picks: { "1": 58.5, "4": 52 },
            conf: "solid",
            pickConf: { "1": "solid", "4": "thin", "2": "maybe" },
          },
          deft: { wr: 47.1, pr: null, rarity: "silver", conf: "huge" },
        },
        live: [{ slug: "get-jinxed", rarity: "gold", names: ["Get Jinxed"], newThisPatch: true }],
      },
      "garen",
    );
    expect(rates?.championWr).toBe(52.3);
    expect(rates?.baselines).toEqual({ all: 54.3, "1": 58.5 });
    expect(rates?.augments["tank-engine"]).toMatchObject({ conf: "solid", pickConf: { "1": "solid", "4": "thin" } });
    expect(rates?.augments.deft.conf).toBeUndefined();
    expect(rates?.live).toEqual([{ slug: "get-jinxed", rarity: "gold", names: ["Get Jinxed"], newThisPatch: true }]);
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
    expect(rates?.pool).toBeNull();
    expect(rates?.gamePatch).toBeNull();
    expect(rates?.live).toEqual([
      { slug: "heavy-crown", rarity: "gold", names: ["Heavy Crown", "沉重王冠"] },
    ]);
  });

  it("reads the reroll pool and the game's patch", () => {
    const rates = parseChampionRates(
      { ...body, pool: { "tank-engine": 2, rare: 5, odd: 9, text: "1" }, gamePatch: "26.21" },
      "garen",
    );
    expect(rates?.pool).toEqual({ "tank-engine": 2, rare: 5 });
    expect(rates?.gamePatch).toBe("26.21");
  });

  it("ignores an answer for another champion or an error body", () => {
    expect(parseChampionRates(body, "teemo")).toBeNull();
    expect(parseChampionRates({ error: "augment-stats-unavailable" }, "garen")).toBeNull();
    expect(parseChampionRates(null, "garen")).toBeNull();
  });
});

describe("pick win rates", () => {
  it("reads each pick's win rate and drops anything else", () => {
    const body = {
      champion: "brand",
      augments: {
        "combusting-interest": {
          wr: 54.7,
          pr: 30.1,
          rarity: "gold",
          tier: 1,
          picks: { "1": 58.5, "4": 49.2, "5": 60, "2": "51" },
        },
      },
    };
    const rate = parseChampionRates(body, "brand")!.augments["combusting-interest"];
    expect(rate.picks).toEqual({ "1": 58.5, "4": 49.2 });
    expect(pickWinRate(rate, 4)).toEqual({ wr: 49.2, pick: 4 });
  });

  it("falls back to the all-picks average", () => {
    const rate: AugmentRate = { wr: 54.7, pr: null, rarity: "gold", picks: { "1": 58.5 } };
    expect(pickWinRate(rate, 2)).toEqual({ wr: 54.7, pick: null });
    expect(pickWinRate(rate, null)).toEqual({ wr: 54.7, pick: null });
  });
});
