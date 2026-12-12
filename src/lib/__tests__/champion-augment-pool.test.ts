import { describe, expect, test } from "vitest";
import { observedChampionPool, type OwnChampionAugments, type PoolFeed } from "../champions/augment-pool";

const live = { status: "confirmed_live" };
const catalog = [
  { slug: "bees", augmentId: "Bees", availability: live },
  { slug: "warlock-juicebox", augmentId: "WarlockJuicebox", availability: live },
  { slug: "void-immolation", augmentId: "VoidImmolation", availability: live },
  { slug: "reload", augmentId: "Reload", availability: live },
  { slug: "old-card", augmentId: "OldCard", availability: { status: "removed" } },
];
const feed: PoolFeed = {
  patch: "26.24",
  champions: {
    ryze: { augments: [{ augmentId: "Bees" }] },
    lux: { augments: [{ augmentId: "WarlockJuicebox" }, { augmentId: "VoidImmolation" }, { augmentId: "OldCard" }] },
  },
};
const own: OwnChampionAugments = { patch: "26.24", champions: { ryze: { "void-immolation": 1 } } };
const slugs = (r: ReturnType<typeof observedChampionPool>) => r?.offered.map((a) => a.slug);

describe("champion augment pool from games", () => {
  test("provider rows, own games and augments measured nowhere; nothing from kit rules", () => {
    const pool = observedChampionPool({ champion: "ryze", catalog, feed, own });
    expect(slugs(pool)).toEqual(["bees", "void-immolation", "reload"]);
    expect(pool?.excluded).toEqual([
      { slug: "warlock-juicebox", reason: "unseen" },
      { slug: "old-card", reason: "lifecycle" },
    ]);
  });

  test("own games from another patch do not count", () => {
    const stale = { ...own, patch: "26.23" };
    expect(slugs(observedChampionPool({ champion: "ryze", catalog, feed, own: stale }))).toEqual(["bees", "reload"]);
    expect(slugs(observedChampionPool({ champion: "ryze", catalog, feed, own: stale, gamePatch: "26.23.1" }))).toEqual([
      "bees",
      "void-immolation",
      "reload",
    ]);
  });

  test("no rows and no own games for the champion: no pool rather than a guessed one", () => {
    expect(observedChampionPool({ champion: "zed", catalog, feed, own })).toBeNull();
    expect(observedChampionPool({ champion: "ryze", catalog, feed: null, own: null })).toBeNull();
  });

  test("without a feed only own games count (nothing is 'measured nowhere')", () => {
    expect(slugs(observedChampionPool({ champion: "ryze", catalog, feed: null, own, gamePatch: "26.24" }))).toEqual([
      "void-immolation",
    ]);
  });
});
