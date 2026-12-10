import { describe, expect, it } from "vitest";
import {
  parseChampionRates,
  pickPickRate,
  pickWinRate,
  poolIsCurrent,
  rerollBeatsBest,
  withheldRates,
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

  it("has no number when the best card is already S+: nothing can beat it, so it would always read 0%", () => {
    expect(rerollBeatsBest(["top", "low", "mid"], [1, 5, 3], pool, rarityOf)).toBeNull();
  });

  it("keeps a 0% that comes from the pool, below S+", () => {
    // Best on screen: high (S). Off screen: card-b S, card-c B, low C, mid A — none beats S.
    expect(rerollBeatsBest(["high", "top", "card-a"], [2, 3, 4], pool, rarityOf)).toEqual({ up: 0, poolSize: 4, best: 0 });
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
    changeSince: null,
    builds: null,
    pairs: [],
    offer: null,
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
        "tank-engine": { wr: 55.4, pr: 12.1, rarity: "gold", picks: {}, prPicks: {}, wrChange: null, prChange: null },
        deft: { wr: 47.1, pr: null, rarity: "silver", picks: {}, prPicks: {}, wrChange: null, prChange: null },
      },
      tiers: null,
      live: [],
      pool: null,
      gamePatch: null,
      changeSince: null,
      builds: null,
      pairs: [],
      offer: null,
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
    expect(rates?.pool).toBeNull();
    expect(rates?.gamePatch).toBeNull();
    expect(rates?.live).toEqual([
      { slug: "heavy-crown", rarity: "gold", names: ["Heavy Crown", "沉重王冠"] },
    ]);
  });

  it("keeps the new-this-patch mark of a live augment, and only a true one", () => {
    const rates = parseChampionRates(
      {
        ...body,
        live: [
          { slug: "rise", rarity: "gold", names: ["RISE!"], newThisPatch: true },
          { slug: "old", rarity: "gold", names: ["Old"], newThisPatch: "yes" },
          { slug: "plain", rarity: "gold", names: ["Plain"] },
        ],
      },
      "garen",
    );
    expect(rates?.live).toEqual([
      { slug: "rise", rarity: "gold", names: ["RISE!"], newThisPatch: true },
      { slug: "old", rarity: "gold", names: ["Old"] },
      { slug: "plain", rarity: "gold", names: ["Plain"] },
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
    const rate: AugmentRate = {
      wr: 54.7,
      pr: null,
      rarity: "gold",
      picks: { "1": 58.5 },
      prPicks: {},
      wrChange: null,
      prChange: null,
    };
    expect(pickWinRate(rate, 2)).toEqual({ wr: 54.7, pick: null });
    expect(pickWinRate(rate, null)).toEqual({ wr: 54.7, pick: null });
  });
});

describe("pick rates and the win rate's change", () => {
  const body = {
    champion: "brand",
    changeSince: "2026-10-25",
    augments: {
      "combusting-interest": {
        wr: 54.7,
        pr: 30.1,
        rarity: "gold",
        tier: 1,
        picks: { "1": 58.5 },
        prPicks: { "1": 14.2, "3": 9.9, "7": 50, "2": "5" },
        wrChange: -0.8,
        prChange: 0.35,
      },
      "plain-row": { wr: 50, pr: null, rarity: "silver", tier: 3 },
      "bad-change": { wr: 50, pr: 4, rarity: "silver", tier: 3, wrChange: "up", prChange: "down" },
    },
  };
  const rates = parseChampionRates(body, "brand")!;

  it("reads each pick's pick rate, the change and the release it is measured against", () => {
    const rate = rates.augments["combusting-interest"];
    expect(rate.prPicks).toEqual({ "1": 14.2, "3": 9.9 });
    expect(rate.wrChange).toBe(-0.8);
    expect(rate.prChange).toBe(0.35);
    expect(rates.changeSince).toBe("2026-10-25");
  });

  it("leaves both empty when the site sends neither", () => {
    expect(rates.augments["plain-row"].prPicks).toEqual({});
    expect(rates.augments["plain-row"].wrChange).toBeNull();
    expect(rates.augments["plain-row"].prChange).toBeNull();
    expect(rates.augments["bad-change"].wrChange).toBeNull();
    expect(rates.augments["bad-change"].prChange).toBeNull();
    expect(parseChampionRates({ champion: "brand", augments: {} }, "brand")!.changeSince).toBeNull();
  });

  it("takes the pick's rate when there is one, else the overall pick rate", () => {
    const rate = rates.augments["combusting-interest"];
    expect(pickPickRate(rate, 1)).toEqual({ pr: 14.2, pick: 1 });
    expect(pickPickRate(rate, 2)).toEqual({ pr: 30.1, pick: null });
    expect(pickPickRate(rate, null)).toEqual({ pr: 30.1, pick: null });
    expect(pickPickRate(rates.augments["plain-row"], 1)).toBeNull();
  });
});

describe("parseChampionRates offer", () => {
  it("reads the offer-odds block when the site sends it", () => {
    const body = {
      champion: "yasuo",
      augments: {},
      offer: { patch: "26.23", rarityChain: { first: { gold: 2 } }, cards: { bees: { rarity: "gold", weight: 1.25 } } },
    };
    expect(parseChampionRates(body, "yasuo")?.offer).toEqual({
      patch: "26.23",
      rarityChain: { first: { gold: 2 }, next: {} },
      cards: { bees: { rarity: "gold", weight: 1.25 } },
    });
    expect(parseChampionRates({ champion: "yasuo", augments: {} }, "yasuo")?.offer).toBeNull();
  });
});

describe("withheldRates", () => {
  const answer = {
    provider: "aramkit", patch: "26.22", dataDate: "2026-11-17", gamePatch: "26.22", changeSince: null,
    augments: { "tank-engine": { rarity: "gold" } as AugmentRate },
    tiers: { "tank-engine": 2 }, pool: { "tank-engine": 2 },
    live: [{ slug: "tank-engine", rarity: "gold", names: ["Tank Engine"] }],
    builds: null, pairs: [{} as ChampionRates["pairs"][number]],
    offer: { patch: "26.22", rarityChain: { first: { gold: 1 }, next: {} }, cards: { "tank-engine": { rarity: "gold", weight: 1 } } },
  } satisfies ChampionRates;

  it("takes the rates, tiers, reroll pool and pairs out of an answer fetched before the switch", () => {
    const off = withheldRates(answer, true);
    expect(off.augments).toEqual({});
    expect(off.tiers).toBeNull();
    expect(off.pool).toBeNull();
    expect(off.pairs).toEqual([]);
    expect(off.offer).toBeNull();
    expect(off.live).toBe(answer.live);
  });

  it("leaves the answer alone while the site sends statistics", () => {
    expect(withheldRates(answer, false)).toBe(answer);
  });
});
