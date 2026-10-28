import { afterEach, describe, expect, test, vi } from "vitest";
import { buildAugmentTagIndex, loadAugmentTagIndex, metaFor } from "@/lib/augments/tag-meta";
import type { AugmentStats } from "@/lib/augments/broadcast-stats";
import type { ScorePack } from "@/lib/score/pack";
import { AUGMENT_STATS_ENV } from "@/lib/stats/kill-switch";

afterEach(() => {
  vi.unstubAllEnvs();
});

const stats: AugmentStats = {
  patch: "26.20",
  dataDate: "2026-10-09",
  previousDate: null,
  byId: new Map([
    ["WarlockJuicebox", { wr: 59.73, pr: 44.0, wrDay: null, prDay: null, thin: false, tier: "S+" }],
    ["ARAM_Terror", { wr: 46.78, pr: 2.42, wrDay: null, prDay: null, thin: false, tier: null }],
    ["ARAM_Few", { wr: 51.0, pr: 0.3, wrDay: null, prDay: null, thin: true, tier: "S" }],
  ]),
};

const option = (id: string, letter: "S" | "A" | "B" | "C" | "D", outlined: boolean, winRate: number, pickRate: number) =>
  ({ id, letter, outlined, winRate, pickRate }) as unknown as ScorePack["tierLists"]["gold"][number];

const pack: Pick<ScorePack, "tierLists" | "catalog"> = {
  tierLists: {
    prismatic: [],
    gold: [option("WarlockJuicebox", "S", false, 59.73, 44.0)],
    // graded from the feed row the stats join did not carry (e.g. filtered): numbers come from the option
    silver: [option("DoubleStrike", "B", true, 52.1, 3.0)],
  },
  catalog: new Map([
    ["WarlockJuicebox", { augmentId: "WarlockJuicebox", slug: "warlock-juicebox", name: "Warlock Juicebox" }],
    ["Quest_UltraHydra", { augmentId: "Quest_UltraHydra", slug: "ultra-hydra", name: "Ultra Hydra" }],
    ["DoubleStrike", { augmentId: "DoubleStrike", slug: "double-strike", name: "Double Strike" }],
  ]) as ScorePack["catalog"],
};

describe("buildAugmentTagIndex", () => {
  test("an augment carries the provider's tier (S+ to C, as on champion pages) and the feed's own rates", () => {
    const index = buildAugmentTagIndex(stats, pack)!;
    expect(index.patch).toBe("26.20");
    expect(index.dataDate).toBe("2026-10-09");
    expect(index.byId.get("WarlockJuicebox")).toEqual({ letter: "S+", outlined: false, wr: 59.73, pr: 44.0 });
    expect(index.bySlug.get("warlock-juicebox")).toBe(index.byId.get("WarlockJuicebox"));
  });

  test("the site's own model grade never reaches the tag: its S to D letters are another scale", () => {
    // pack grades WarlockJuicebox "S"; the tag shows the provider's "S+"
    expect(buildAugmentTagIndex(stats, pack)!.byId.get("WarlockJuicebox")?.letter).toBe("S+");
  });

  test("a tier on too few games is outlined", () => {
    expect(buildAugmentTagIndex(stats, null)!.byId.get("ARAM_Few")).toEqual({ letter: "S", outlined: true, wr: 51.0, pr: 0.3 });
  });

  test("rates without a tier are still metadata; an option without a stats row keeps its numbers and gets no letter", () => {
    const index = buildAugmentTagIndex(stats, pack)!;
    expect(index.byId.get("ARAM_Terror")).toEqual({ letter: null, outlined: false, wr: 46.78, pr: 2.42 });
    expect(index.byId.get("DoubleStrike")).toEqual({ letter: null, outlined: false, wr: 52.1, pr: 3.0 });
  });

  test("an augment in neither source has no metadata, which reads as 'no games measured yet'", () => {
    const index = buildAugmentTagIndex(stats, pack)!;
    expect(metaFor(index, { augmentId: "Quest_UltraHydra", slug: "ultra-hydra" })).toBeNull();
    expect(metaFor(index, { slug: "warlock-juicebox" })?.letter).toBe("S+");
    expect(metaFor(index, { augmentId: "ARAM_Terror" })?.wr).toBe(46.78);
  });

  test("works from the stats feed alone when no pack is built", () => {
    const index = buildAugmentTagIndex(stats, null)!;
    expect(index.byId.get("WarlockJuicebox")).toEqual({ letter: "S+", outlined: false, wr: 59.73, pr: 44.0 });
    expect(index.bySlug.size).toBe(0);
    expect(buildAugmentTagIndex(null, null)).toBeNull();
  });
});

describe("loadAugmentTagIndex", () => {
  test("the kill switch empties every tag: the index is null before any feed is read", () => {
    vi.stubEnv(AUGMENT_STATS_ENV, "off");
    expect(loadAugmentTagIndex()).toBeNull();
  });
});
