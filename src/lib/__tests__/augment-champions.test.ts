import { describe, expect, test } from "vitest";
import { computeAugmentChampions, computeAugmentRoles, offeredCounts, restrictedChampions, restrictedTo, type AugmentChampionsFeed } from "@/lib/augments/augment-champions";
import { mostPlayedChampions } from "@/lib/augments/augment-champions";

const feed = (rows: Record<string, { winRate: number; games: number; stages?: Record<string, { winRate: number; games: number }> }>): AugmentChampionsFeed => ({
  semantics: { "augments[].winRate": { status: "champion-specific" } },
  champions: Object.fromEntries(Object.entries(rows).map(([slug, r]) => [slug, { augments: [{ augmentId: "Aug", ...r }, { augmentId: "Other", winRate: 99, games: 9999 }] }])),
});

describe("who should take an augment", () => {
  test("lists strong and weak champions by actual win rate and skips thin pairs", () => {
    const r = computeAugmentChampions(
      feed({
        small: { winRate: 61, games: 420 }, // just over the data floor
        solid: { winRate: 60, games: 50000 },
        good: { winRate: 58, games: 30000 },
        thin: { winRate: 90, games: 100 }, // under the data floor
        weak: { winRate: 44, games: 20000 },
        meh: { winRate: 49, games: 20000 },
      }),
      "Aug",
      50,
      { best: 2, worst: 1 },
    );
    expect(r.available).toBe(true);
    if (!r.available) return;
    expect(r.baseline).toBe(50);
    expect(r.offered).toBe(6); // every champion with a row, thin ones included
    expect(r.best.map((x) => x.slug)).toEqual(["small", "solid"]);
    expect(r.best[1]).toEqual({ slug: "solid", wr: 60, lift: 10 });
    expect(r.worst).toEqual([{ slug: "weak", wr: 44, lift: -6 }]);
  });

  test("pools the picks across champions", () => {
    const r = computeAugmentChampions(
      feed({
        a: { winRate: 55, games: 1000, stages: { "1": { winRate: 60, games: 600 }, "2": { winRate: 50, games: 200 } } },
        b: { winRate: 52, games: 1000, stages: { "1": { winRate: 40, games: 200 } } },
      }),
      "Aug",
      null,
    );
    if (!r.available) throw new Error("unavailable");
    expect(r.baseline).toBe(53.5);
    expect(r.rounds).toEqual([
      { pick: 1, share: 80, wr: 55 },
      { pick: 2, share: 20, wr: null }, // 200 games: under the floor, no rate
    ]);
  });

  test("never lists a global-copy feed as a champion's own rate", () => {
    const f = feed({ a: { winRate: 60, games: 5000 } });
    f.semantics = { "augments[].winRate": { status: "global-copy" } };
    expect(computeAugmentChampions(f, "Aug", 50)).toEqual({ available: false, reason: "no-champion-rates" });
    expect(computeAugmentChampions(feed({ a: { winRate: 60, games: 5000 } }), "Missing", 50)).toEqual({ available: false, reason: "no-pairs" });
  });

  test("says how many champions a restricted augment goes to, instead of any champion", () => {
    const f = feed({ a: { winRate: 50, games: 900 }, b: { winRate: 50, games: 900 } }); // "Other" goes to every champion
    for (const slug of ["c", "d", "e"]) f.champions[slug] = { augments: [{ augmentId: "Other", winRate: 50, games: 900 }] };
    f.champions.f = { augments: [] };
    const counts = offeredCounts(f);
    expect(restrictedTo(counts, "Aug", false)).toBe(2); // 2 of 6 champions
    f.champions.a.augments = [{ augmentId: "Rare", winRate: 50, games: 900 }];
    for (const slug of ["b", "c", "d"]) f.champions[slug].augments!.push({ augmentId: "Rare", winRate: 50, games: 900 });
    expect(restrictedTo(offeredCounts(f), "Rare", false)).toBeNull(); // 4 of 6: more than half, not labelled
    expect(restrictedTo(counts, "Other", false)).toBeNull(); // 5 of 6
    expect(restrictedTo(counts, "Aug", true)).toBeNull(); // too few games to read a missing row as "not offered"
    expect(restrictedTo(counts, "Missing", false)).toBeNull();
    f.semantics = { "augments[].winRate": { status: "global-copy" } };
    expect(offeredCounts(f)).toBeNull();
  });

  test("names the champions a restricted augment went to, only when the count is shown", () => {
    const f: AugmentChampionsFeed = {
      semantics: { "augments[].winRate": { status: "champion-specific" } },
      champions: Object.fromEntries(["zed", "a", "b", "c", "d", "garen"].map((s) => [s, { augments: [{ augmentId: "Other", winRate: 50, games: 900 }] }])),
    };
    f.champions.zed.augments!.push({ augmentId: "Spin", winRate: 50, games: 900 });
    f.champions.garen.augments!.push({ augmentId: "Spin", winRate: 50, games: 900 });
    const counts = offeredCounts(f);
    expect(restrictedChampions(counts, "Spin", false)).toEqual(["garen", "zed"]); // sorted, every champion with a row
    expect(restrictedChampions(counts, "Spin", true)).toBeNull(); // too few games: no list, like no count
    expect(restrictedChampions(counts, "Other", false)).toBeNull(); // every champion: not restricted
    expect(restrictedChampions(counts, "Missing", false)).toBeNull();
    expect(restrictedChampions(null, "Spin", false)).toBeNull(); // statistics off or not champion-specific
  });
});

describe("an augment by role", () => {
  const roles: Record<string, string> = { yi: "fighter", kayn: "fighter", darius: "fighter", ekko: "assassin", zac: "tank", tiny: "tank", lux: "mage" };
  const roleOf = (slug: string) => roles[slug];

  test("pools each role's win rate by games, best role first, naming its best champions", () => {
    const rows = computeAugmentRoles(
      feed({
        yi: { winRate: 61, games: 1000 },
        kayn: { winRate: 60, games: 3000 },
        darius: { winRate: 52, games: 1000 },
        ekko: { winRate: 58, games: 2000 },
        zac: { winRate: 50, games: 4000 },
        tiny: { winRate: 90, games: 100 }, // under the data floor: not counted, not named
        unknown: { winRate: 70, games: 5000 }, // no class: left out
      }),
      "Aug",
      55,
      roleOf,
      { shown: 2 },
    );
    expect(rows).toEqual([
      { role: "fighter", wr: 58.6, lift: 3.6, champions: 3, top: ["yi", "kayn"] },
      { role: "assassin", wr: 58, lift: 3, champions: 1, top: ["ekko"] },
      { role: "tank", wr: 50, lift: -5, champions: 1, top: ["zac"] },
    ]);
  });

  test("shows no roles from a feed that copies the global rate", () => {
    const f = feed({ yi: { winRate: 61, games: 1000 }, zac: { winRate: 50, games: 1000 } });
    f.semantics = { "augments[].winRate": { status: "global-copy" } };
    expect(computeAugmentRoles(f, "Aug", 55, roleOf)).toEqual([]);
  });
});

describe("most played champions (the augment page's next step)", () => {
  const feed = (status = "champion-specific") => ({
    semantics: { "augments[].winRate": { status } },
    champions: {
      jhin: { augments: [{ augmentId: "WeaponOfDestiny", winRate: 48, games: 9000 }] },
      karthus: { augments: [{ augmentId: "WeaponOfDestiny", winRate: 55, games: 12000 }] },
      vayne: { augments: [{ augmentId: "WeaponOfDestiny", winRate: 60, games: 500 }] },
      teemo: { augments: [{ augmentId: "WeaponOfDestiny", winRate: 70, games: 120 }, { augmentId: "Other", games: 99999 }] },
      zed: { augments: [{ augmentId: "WeaponOfDestiny", games: 7000 }] },
    },
  });

  test("orders champions by games with the augment, never by win rate, above the data floor", () => {
    expect(mostPlayedChampions(feed(), "WeaponOfDestiny", 3, 400)).toEqual(["karthus", "jhin", "zed"]);
    expect(mostPlayedChampions(feed(), "WeaponOfDestiny", 9, 400)).toEqual(["karthus", "jhin", "zed", "vayne"]);
  });

  test("lists nobody when the feed's rows are not the champion's own", () => {
    expect(mostPlayedChampions(feed("global"), "WeaponOfDestiny", 3, 400)).toEqual([]);
  });
});
