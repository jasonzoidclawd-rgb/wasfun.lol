import { describe, expect, it } from "vitest";
import {
  augmentHighRates,
  extrasForFeed,
  itemPerformance,
  mapSides,
  rarityOdds,
  roleSides,
  type AramkitExtras,
  type BracketFeed,
} from "@/lib/stats/aramkit-extras";

const doc: AramkitExtras = {
  dataVersion: "data/16.21-20261028-630a0df07f2a",
  items: {
    "rite of ruin": {
      id: "123430",
      name: "Rite of Ruin",
      all: { games: 3_720_522, winRate: 59.25, pickRate: 1.7 },
      slots: {
        "2": { games: 900_000, winRate: 58.1, pickRate: 2.1 },
        "1": { games: 1_200_000, winRate: 57.4, pickRate: 3.3 },
        "6": { games: 120, winRate: 70, pickRate: 0.1 },
      },
      roles: {
        tank: { games: 40_000, winRate: 55.0, pickRate: 0.4 },
        mage: { games: 800_000, winRate: 60.2, pickRate: 4.1 },
        ghost: { games: 800_000, winRate: 90, pickRate: 9 },
      },
    },
  },
  rarity: {
    stages: {
      "2": { games: 10, odds: { silver: 15, gold: 55, prismatic: 30 } },
      "1": { games: 10, odds: { silver: 12.07, gold: 60.09, prismatic: 27.84 } },
      "3": { games: 10, odds: { silver: 50, gold: 50 } },
    },
    next: {
      "1-2": {
        prismatic: { odds: { silver: 18, gold: 56, prismatic: 26 } },
        silver: { odds: { silver: 4.89, gold: 56.26, prismatic: 38.85 } },
      },
    },
  },
  maps: [
    { id: 1, slug: "howling-abyss", games: 100, share: 100, blueWinRate: 52.06, redWinRate: 47.94, durationSeconds: 1011 },
    { id: 2, slug: "bloom-bridge", games: 0, share: 0, blueWinRate: 0, redWinRate: 0, durationSeconds: 0 },
  ],
};

describe("aramkit extras", () => {
  it("gives an item's rates overall, by slot in order and by known role, dropping thin cells", () => {
    const perf = itemPerformance(doc, "Rite of Ruin", 400)!;
    expect(perf.all).toEqual({ wr: 59.25, pr: 1.7 });
    expect(perf.slots.map((s) => s.slot)).toEqual([1, 2]);
    expect(perf.roles.map((r) => r.role)).toEqual(["mage", "tank"]);
    expect(itemPerformance(doc, "Unknown Item", 400)).toBeNull();
    expect(itemPerformance(doc, "Rite of Ruin", 5_000_000)).toBeNull();
  });

  it("orders rarity picks and skips incomplete odds", () => {
    const odds = rarityOdds(doc)!;
    expect(odds.picks.map((p) => p.pick)).toEqual([1, 2]);
    expect(odds.next.map((n) => n.from)).toEqual(["silver", "prismatic"]);
    expect(rarityOdds({})).toBeNull();
  });

  it("keeps only played maps", () => {
    expect(mapSides(doc)).toEqual([{ slug: "howling-abyss", share: 100, blue: 52.06, red: 47.94, durationSeconds: 1011 }]);
    expect(mapSides(null)).toEqual([]);
  });

  it("sums each augment's high-rank rate over champions, weighted by games", () => {
    const feed: BracketFeed = {
      champions: {
        a: { augments: [{ augmentId: "X", games: 300, winRate: 50, high: { games: 300, winRate: 60 } }] },
        b: { augments: [{ augmentId: "X", games: 100, winRate: 54, high: { games: 100, winRate: 40 } }, { augmentId: "Y", games: 50, winRate: 50, high: { games: 10, winRate: 50 } }] },
      },
    };
    const high = augmentHighRates(feed, 100);
    expect(high.get("X")).toEqual({ wr: 55, all: 51 });
    expect(high.has("Y")).toBe(false);
  });

  it("weights each class's side rates by champion games", () => {
    const feed: BracketFeed = {
      champions: {
        a: { games: 300, sideWinRate: { blue: 54, red: 50 } },
        b: { games: 100, sideWinRate: { blue: 50, red: 46 } },
        c: { games: 100, sideWinRate: { blue: 50, red: 50 } },
      },
    };
    const roles = { a: "mage", b: "mage", c: "unknown" } as Record<string, string>;
    expect(roleSides(feed, (s) => roles[s])).toEqual([{ role: "mage", blue: 53, red: 49 }]);
  });

  it("the extras show only beside the ARAMKit release the feeds came from", () => {
    expect(extrasForFeed(doc, "data/16.21-20261028-630a0df07f2a")).toBe(doc);
    // the AramHex gap lane holds the feeds: ARAMKit's older item and map rates must not sit beside them
    expect(extrasForFeed(doc, "aramhex/16.22-normal-seq13")).toBeNull();
    expect(extrasForFeed(doc, undefined)).toBeNull();
    expect(extrasForFeed({ ...doc, dataVersion: undefined }, undefined)).toBeNull();
    expect(extrasForFeed(null, "data/16.21-20261028-630a0df07f2a")).toBeNull();
  });
});
