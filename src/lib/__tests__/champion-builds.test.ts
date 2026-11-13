import { describe, expect, it } from "vitest";
import { augmentHeadlineCore, buildItemIds, computeChampionBuilds, headlineCore, fitsForAugments, resolveBuildItems, type FeedBuilds } from "@/lib/champions/champion-builds";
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
  itemFits: {
    ARAM_A: [
      { item: "3031", ...r(5000, 19, 54), lift: 4 },
      { item: "3036", ...r(600, 5, 59.6), lift: 7.8 },
      { item: "6333", ...r(200, 2, 70), lift: 9 },
      { item: "3814", ...r(900, 6, 51), lift: null },
    ],
    ARAM_B: [{ item: "3142", ...r(300, 3, 60), lift: 1 }],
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

  it("lists the items bought with each augment only while augment statistics are on", () => {
    expect(computeChampionBuilds(feed(), 400)!.fits).toEqual({});
    const b = computeChampionBuilds(feed(), 400, { augmentStats: true })!;
    // best win rate first among rows with enough games, thin rows after; a row without a lift is dropped
    expect(b.fits.ARAM_A.map((x) => [x.item, x.wr, x.lift])).toEqual([["3036", 59.6, 7.8], ["3031", 54, 4], ["6333", 70, 9]]);
    // for the augments held, in the order taken: only rows with enough games, at most `perAugment`
    expect(fitsForAugments(b, ["ARAM_B", "ARAM_A", "ARAM_NONE"], 400, 1)).toEqual([{ augment: "ARAM_A", rows: [b.fits.ARAM_A[0]] }]);
    expect(buildItemIds(b)).toContain("6333");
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

  it("keeps the viewer's language when the Mayhem row has no name in it", () => {
    // Rite of Ruin 16.22: the Mayhem row has no id and only an English name
    const rite = {
      mayhemExclusive: [{ id: null, name: "Rite of Ruin", cost: 0, description: "", icon: "m.png" }],
      items: [{ id: 123430, name: "Rite of Ruin", name_zh_TW: "殞落之祭", cost: 3000, description: "", icon: "r.png" }],
    } as unknown as ItemsFile;
    expect(resolveBuildItems(["123430"], rite, "zh-TW")["123430"].name).toBe("殞落之祭");
    expect(resolveBuildItems(["123430"], rite, "en")["123430"].name).toBe("Rite of Ruin");
  });
});

describe("builds per augment", () => {
  const withAugment = (): FeedBuilds => {
    const sub = feed();
    delete sub.itemFits;
    sub.families![0].cores![0] = { ...sub.families![0].cores![0], items: ["3031", "6676", "3036"], routes: [
      { order: ["6676", "3031", "3036"], ...r(3000, 90, 61), starters: [], boots: [{ item: "3006", ...r(2500, 80, 60) }], later: [] },
    ] };
    return { ...feed(), augmentBuilds: { ARAM_A: sub, ARAM_THIN: { ...sub, families: [] } } };
  };

  it("are read like the champion's own, only while augment statistics are on", () => {
    expect(computeChampionBuilds(withAugment(), 400)!.byAugment).toEqual({});
    const b = computeChampionBuilds(withAugment(), 400, { augmentStats: true })!;
    expect(Object.keys(b.byAugment)).toEqual(["ARAM_A"]); // one without families is left out
    expect(b.byAugment.ARAM_A.byAugment).toEqual({});
    expect(augmentHeadlineCore(b, "ARAM_A", 400)?.routes[0].order).toEqual(["6676", "3031", "3036"]);
    // no per-augment build: null, so callers fall back to the champion's own and say so
    expect(augmentHeadlineCore(b, "ARAM_B", 400)).toBeNull();
    expect(augmentHeadlineCore(b, "ARAM_A", 7000)).toBeNull();
    expect(buildItemIds(b)).toContain("3006");
  });
});

describe("headlineCore", () => {
  it("is the core the Plan tab opens on, only with enough games", () => {
    const b = computeChampionBuilds(feed(), 400)!;
    expect(headlineCore(b, 400)?.items).toEqual(["126697", "6696", "6676"]);
    expect(headlineCore(b, 7000)).toBeNull();
    expect(headlineCore(null, 400)).toBeNull();
  });
});
