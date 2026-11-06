import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeItemUsage, type UsageFeed } from "@/lib/items/item-usage";
import type { ItemsFile } from "@/lib/items/catalog";

const items = {
  items: [
    { id: 3031, name: "Infinity Edge" },
    { id: 223031, name: "Infinity Edge" },
    { id: 6676, name: "The Collector" },
    { id: 126697, name: "Hubris" },
  ],
  mayhemExclusive: [],
} as unknown as ItemsFile;

const row = (item: string, games: number, pickRate: number, winRate: number) => ({ item, games, pickRate, winRate });

const feed: UsageFeed = {
  champions: {
    yasuo: {
      builds: {
        items: [row("3031", 3000, 60, 56), row("223031", 1000, 20, 52), row("6676", 1000, 20, 46), row("999", 5000, 90, 50)],
        itemFits: {
          ARAM_A: [{ item: "3031", games: 600, share: 10, winRate: 60, lift: 4 }],
          ARAM_B: [{ item: "6676", games: 300, share: 5, winRate: 70, lift: 9 }],
        },
      },
    },
    yone: {
      builds: {
        items: [row("3031", 2000, 50, 50), row("6676", 300, 5, 70)],
        itemFits: { ARAM_A: [{ item: "223031", games: 400, share: 10, winRate: 50, lift: 1 }] },
      },
    },
    teemo: { builds: null },
  },
};

describe("computeItemUsage", () => {
  const usage = computeItemUsage(feed, items, 400);

  it("adds up each champion's copies of an item and compares it with the champion's other items", () => {
    const ie = usage.get("infinity edge")!;
    // Yasuo: 3031 and 223031 are one item, 4000 games at 55%; its other catalogued item (6676) is at 46%
    expect(ie.champions).toEqual([
      { slug: "yasuo", wr: 55, pr: 80, vs: 9 },
      { slug: "yone", wr: 50, pr: 50, vs: -20 },
    ]);
  });

  it("leaves out champions under the games floor and ids the catalog lacks", () => {
    expect(usage.get("the collector")!.champions).toEqual([{ slug: "yasuo", wr: 46, pr: 20, vs: -9 }]);
    expect([...usage.keys()].sort()).toEqual(["infinity edge", "the collector"]);
  });

  it("sums the augments its buyers held across champions, lift weighted by games", () => {
    expect(usage.get("infinity edge")!.augments).toEqual([{ augmentId: "ARAM_A", wr: 56, lift: 2.8 }]);
    // 300 games is under the floor
    expect(usage.get("the collector")!.augments).toEqual([]);
  });

  it("finds rows for most items players finish in the real feed", () => {
    const real = JSON.parse(readFileSync(path.join(process.cwd(), "data", "internal", "champion-build-feed.json"), "utf-8")) as UsageFeed;
    const catalog = JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", "items.json"), "utf-8")) as ItemsFile;
    const all = computeItemUsage(real, catalog, 400);
    // a provider without item builds (the AramHex gap lane) leaves the feed without items: nothing to find
    const feedHasItems = Object.values(real.champions ?? {}).some((c) => (c.builds?.items ?? []).length > 0);
    if (feedHasItems) expect(all.size).toBeGreaterThan(50);
    else expect(all.size).toBe(0);
    for (const u of all.values()) {
      for (const c of u.champions) expect(c.wr).toBeGreaterThan(0);
      expect(u.champions.map((c) => c.wr)).toEqual([...u.champions.map((c) => c.wr)].sort((a, b) => b - a));
    }
  });
});
