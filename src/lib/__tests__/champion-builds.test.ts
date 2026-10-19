import { describe, expect, it } from "vitest";
import { buildItemIds, computeChampionBuilds, resolveBuildItems, type FeedBuilds } from "@/lib/champions/champion-builds";
import type { ItemsFile } from "@/lib/items/catalog";

const r = (games: number, share: number, winRate: number) => ({ games, share, winRate });

const feed = (): FeedBuilds => ({
  variant: "filtered",
  games: 10000,
  pickRate: 60,
  families: [
    {
      key: "lethality", games: 8000, pickRate: 80, winRate: 48,
      cores: [
        { items: ["126697", "6696", "6676"], ...r(6000, 75, 49), routes: [
          { order: ["126697", "6696", "6676"], ...r(5000, 83, 50),
            starters: [{ items: ["1036", "3134"], ...r(3000, 60, 50) }, { items: ["1036"], ...r(1000, 20, 46) }],
            boots: [{ item: "3008", ...r(500, 10, 52) }, { item: "0", ...r(4000, 80, 49.5) }],
            later: [{ item: "3036", ...r(1000, 20, 55) }] },
        ] },
        { items: ["6676", "6696", "6699"], ...r(2000, 25, 45), routes: [] },
        { items: [], ...r(10, 1, 90), routes: [] },
      ],
    },
    { key: "crit", games: 0, pickRate: 1, winRate: 70, cores: [] },
  ],
  slots: {
    "2": [{ item: "6696", games: 3000, pickRate: 30, winRate: 49 }, { item: "6676", games: 1000, pickRate: 10, winRate: 45 }],
    "1": [{ item: "126697", games: 5000, pickRate: 50, winRate: 48 }],
    x: [{ item: "1", games: 1, pickRate: 1, winRate: 1 }],
  },
});

describe("computeChampionBuilds", () => {
  it("compares each row with the rows listed beside it, never with the champion's overall rate", () => {
    const b = computeChampionBuilds(feed(), 400)!;
    expect(b.games).toBe(10000);
    expect(b.families.map((f) => f.key)).toEqual(["lethality"]);
    const [fam] = b.families;
    // a lone family has nothing beside it to compare with
    expect(fam.vs).toBeNull();
    // cores against their family's own win rate; a core without items is dropped
    expect(fam.cores.map((c) => [c.items[0], c.vs])).toEqual([["126697", 1], ["6676", -3]]);
    const route = fam.cores[0].routes[0];
    expect(route.vs).toBe(1); // against its core
    // boots against the games-weighted rate of the boots listed: (52*500 + 49.5*4000) / 4500
    expect(route.boots.map((x) => x.vs)).toEqual([2.2, -0.3]);
    expect(route.starters.map((x) => x.vs)).toEqual([1, -3]);
    expect(route.later[0].vs).toBeNull();
    // slots in order 1..6 and only numeric labels; within a slot, against the slot's rows
    expect(b.slots.map((s) => s.slot)).toEqual([1, 2]);
    expect(b.slots[1].rows.map((x) => x.vs)).toEqual([1, -3]);
  });

  it("ranks cores best first among those with enough games, and marks the most played", () => {
    const f = feed();
    f.families![0].cores!.push(
      { items: ["6697", "3036", "6694"], ...r(3000, 10, 51), routes: [] },
      { items: ["3142", "6694", "3036"], ...r(100, 1, 90), routes: [] },
    );
    const cores = computeChampionBuilds(f, 400)!.families[0].cores;
    // 51% on 3000 games beats 49% on 6000; 90% on 100 games is too thin to rank and goes last
    expect(cores.map((c) => [c.wr, c.mostBuilt])).toEqual([[51, false], [49, true], [45, false], [90, false]]);
  });

  it("is null when the provider publishes no builds", () => {
    expect(computeChampionBuilds(undefined, 400)).toBeNull();
    expect(computeChampionBuilds({ families: [], slots: {} }, 400)).toBeNull();
  });

  it("names every item once, leaving out 'no boots'", () => {
    const ids = buildItemIds(computeChampionBuilds(feed(), 400)!);
    expect(ids).toContain("3008");
    expect(ids).not.toContain("0");
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("resolveBuildItems", () => {
  const data = {
    mayhemExclusive: [],
    items: [
      { id: 126697, name: "Hubris", name_zh_TW: "傲慢", cost: 3000, description: "", icon: "a.png" },
      { id: 6697, name: "Hubris", name_zh_TW: "傲慢", cost: 3000, description: "", icon: "b.png" },
    ],
  } as unknown as ItemsFile;

  it("sends another copy of a Mayhem item to the Mayhem row, in the viewer's language", () => {
    expect(resolveBuildItems(["126697", "999"], data, "zh-TW")).toEqual({
      "126697": { name: "傲慢", icon: "b.png", href: "/items/6697" },
    });
  });
});
