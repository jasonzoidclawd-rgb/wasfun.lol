/**
 * The WR a champion surface prints next to an augment says whose games it measured. Proof run 36798238905
 * (herdr B1): the members' "Ranked for this champion" list printed the augment's WR across all champions as a
 * bare percentage, one number on every champion page, while the feed held each champion's own pair WR.
 *
 * Under champion-specific semantics the value is the champion's own denominator-backed pair WR or nothing;
 * otherwise it is the all-champion WR, scoped "global" for the caller to label. Appearance stays "Seen".
 * Frozen replay r1 (Q11, Q16): a WR its counts reproduce only to 0.06 points was shown (60.059 printed 60.1% where
 * 3000 / 5000 is 60.0%), and the accessor dropped when the provider generated the WR and its minimum games.
 *
 * The frozen-candidate block runs when ARAMGG_CANDIDATE names a replayed candidate directory.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildAugmentStats } from "@/lib/augments/broadcast-stats";
import {
  buildChampionAugmentPairStats,
  championAugmentWinRates,
  type ChampionPairFeed,
} from "@/lib/champions/augment-pair-stats";

const WORLD = "aramgg-client-upload/WORLD";
const CN = "tencent/CN";

const row = (id: string, wins: number, games: number, over: Record<string, unknown> = {}) => ({
  sourceSlug: `s-${id}`, augmentId: id, rarity: "gold", population: CN, appearanceRate: 3.2,
  winRate: Math.round((10000 * wins) / games) / 100, wins, games,
  winRatePopulation: WORLD, winRatePatch: "26.19", winRateDate: "2026-09-30",
  winRateGeneratedAt: "2026-09-30T16:48:05.608Z", winRateMinimumGames: 255, ...over,
});
const MEASURED = { population: WORLD, patch: "26.19", date: "2026-09-30", generatedAt: "2026-09-30T16:48:05.608Z", minimumGames: 255 };

// null: a feed that states no semantics (undefined would take the default)
function feed(status: string | null = "champion-specific"): ChampionPairFeed {
  return {
    patch: "26.19",
    dataDate: "2026-09-26",
    provenance: { provider: "aramgg" },
    semantics: status ? { "augments[].winRate": { status } } : undefined,
    units: { appearanceRate: { status: "unconfirmed", meaning: "pair appearance; denominator not defined" } },
    champions: {
      yasuo: { augments: [row("X", 550, 1000), row("Y", 300, 600)] },
      lux: { augments: [row("X", 470, 1000), row("Y", 0, 0, { winRate: null, wins: null, games: null, winRatePopulation: undefined })] },
      teemo: { augments: [row("X", 900, 1000, { winRate: 55 })] }, // counts do not reproduce the rate
    },
  } as ChampionPairFeed;
}

const GLOBAL_X = 52;

describe("a champion's augment WR is its own or none", () => {
  it("shows Yasuo and Lux their own pair WRs, never the all-champion WR", () => {
    const yasuo = championAugmentWinRates(feed(), "yasuo")("X", GLOBAL_X);
    const lux = championAugmentWinRates(feed(), "lux")("X", GLOBAL_X);
    expect(yasuo).toEqual({ scope: "champion", value: 55, wins: 550, games: 1000, ...MEASURED });
    expect(lux).toEqual({ scope: "champion", value: 47, wins: 470, games: 1000, ...MEASURED });
  });

  it("shows nothing, not the all-champion WR, when a champion-specific feed has no measured pair", () => {
    expect(championAugmentWinRates(feed(), "lux")("Y", 49)).toEqual({ scope: "unavailable" }); // not published
    expect(championAugmentWinRates(feed(), "lux")("Z", 49)).toEqual({ scope: "unavailable" }); // not listed
    expect(championAugmentWinRates(feed(), "teemo")("X", GLOBAL_X)).toEqual({ scope: "unavailable" }); // counts disagree
    expect(championAugmentWinRates(feed(), "zed")("X", GLOBAL_X)).toEqual({ scope: "unavailable" }); // champion absent
  });

  it("gives the all-champion WR, scoped global, while the feed's champion rows are not champion-specific", () => {
    for (const status of ["global-copy", "mixed", "unknown", null]) {
      expect(championAugmentWinRates(feed(status), "yasuo")("X", GLOBAL_X)).toEqual({ scope: "global", value: GLOBAL_X });
    }
    expect(championAugmentWinRates(null, "yasuo")("X", GLOBAL_X)).toEqual({ scope: "global", value: GLOBAL_X });
    expect(championAugmentWinRates(feed("global-copy"), "yasuo")("X", null)).toEqual({ scope: "unavailable" });
  });

  it("decides on the feed's semantics, not on its provider", () => {
    const relabelled = { ...feed(), provenance: { provider: "arammayhem.com" } };
    expect(championAugmentWinRates(relabelled, "yasuo")("X", GLOBAL_X)).toMatchObject({ scope: "champion", value: 55 });
    const copies = { ...feed("global-copy"), provenance: { provider: "aramgg" } };
    expect(championAugmentWinRates(copies, "yasuo")("X", GLOBAL_X)).toEqual({ scope: "global", value: GLOBAL_X });
  });

  it("shows nothing when the counts reproduce the WR only roughly: a rate is exact to half a unit in the last place published", () => {
    const f = feed();
    f.champions!.yasuo.augments = [
      row("X", 3000, 5000, { winRate: 60.059 }), // 3000 / 5000 is 60.0%: the page would print 60.1%
      row("Y", 3000, 5000, { winRate: 60.01 }),
      row("W", 3000, 5000, { winRate: 60.004 }), // published to three places: exact to 0.0005
      row("Z", 391, 736, { winRate: 53.13 }), // 53.125%: the frozen candidate's largest gap (teemo, Goldrend)
    ];
    const wr = championAugmentWinRates(f, "yasuo");
    expect(wr("X", GLOBAL_X)).toEqual({ scope: "unavailable" });
    expect(wr("Y", GLOBAL_X)).toEqual({ scope: "unavailable" });
    expect(wr("W", GLOBAL_X)).toEqual({ scope: "unavailable" });
    expect(wr("Z", GLOBAL_X)).toEqual({ scope: "champion", value: 53.13, wins: 391, games: 736, ...MEASURED });
  });

  it("shows nothing when one champion lists an augment twice: which row is its own is unknown", () => {
    const twice = feed();
    twice.champions!.yasuo.augments!.push(row("X", 600, 1000, { sourceSlug: "s-X2" }));
    expect(championAugmentWinRates(twice, "yasuo")("X", GLOBAL_X)).toEqual({ scope: "unavailable" });
  });
});

describe("the pair accessor keeps what the WR measured", () => {
  it("keeps wins, games and the outcome's population, patch, date, generation time and minimum games apart from the appearance population", () => {
    const r = buildChampionAugmentPairStats(feed(), "yasuo")!.rows[0];
    expect(r).toMatchObject({
      augmentId: "X", winRate: 55, wins: 550, games: 1000, winRatePopulation: WORLD, winRatePatch: "26.19", winRateDate: "2026-09-30",
      winRateGeneratedAt: "2026-09-30T16:48:05.608Z", winRateMinimumGames: 255,
    });
    // the provider's ranking/appearance population is a different one, kept under its own name
    expect(r.appearancePopulation).toBe(CN);
    expect(r).not.toHaveProperty("population");
  });

  it("drops the outcome's provenance with the outcome when the WR is not the champion's own", () => {
    const r = buildChampionAugmentPairStats(feed("global-copy"), "yasuo")!.rows[0];
    expect(r).toMatchObject({
      winRate: null, wins: null, games: null, winRatePopulation: null, winRatePatch: null, winRateDate: null,
      winRateGeneratedAt: null, winRateMinimumGames: null,
    });
  });

  it("keeps appearance as Seen: never a pick rate", () => {
    const r = buildChampionAugmentPairStats(feed(), "yasuo")!.rows[0];
    expect(r.appearanceRate).toBe(3.2);
    expect(r).not.toHaveProperty("pickRate");
    expect(r).not.toHaveProperty("pr");
    expect(championAugmentWinRates(feed(), "yasuo")("X", GLOBAL_X)).not.toHaveProperty("appearanceRate");
  });
});

const CANDIDATE = process.env.ARAMGG_CANDIDATE ?? "";

describe.skipIf(!CANDIDATE)("over the frozen 16.19.2 candidate", () => {
  it("gives Yasuo, Jinx, Lux, Leona and Yuumi their own pair WR on every augment measured on all five", () => {
    const read = (f: string) => JSON.parse(readFileSync(path.join(CANDIDATE, f), "utf-8"));
    const build = read("champion-build-feed.json") as ChampionPairFeed;
    const stats = buildAugmentStats(read("augment-stats-feed.json"), null);
    const champs = ["yasuo", "jinx", "lux", "leona", "yuumi"];
    const pairRow = (c: string, id: string) => build.champions![c].augments!.find((a) => a.augmentId === id && a.winRate != null);
    const shared = [...stats.byId.keys()].filter((id) => champs.every((c) => pairRow(c, id)));
    expect(shared.length).toBeGreaterThanOrEqual(10);
    let differs = 0;
    for (const c of champs) {
      const wr = championAugmentWinRates(build, c);
      for (const id of shared) {
        const own = pairRow(c, id)! as {
          winRate: number; wins: number; games: number; winRatePopulation?: string; winRatePatch?: string; winRateDate?: string;
          winRateGeneratedAt?: string; winRateMinimumGames?: number;
        };
        const global = stats.byId.get(id)!.wr;
        const shown = wr(id, global);
        expect(shown).toEqual({
          scope: "champion", value: own.winRate, wins: own.wins, games: own.games,
          population: own.winRatePopulation ?? null, patch: own.winRatePatch ?? null, date: own.winRateDate ?? null,
          generatedAt: own.winRateGeneratedAt ?? null, minimumGames: own.winRateMinimumGames ?? null,
        });
        if (own.winRate !== global) {
          differs++;
          expect(shown.scope === "champion" && shown.value).not.toBe(global);
        }
      }
    }
    expect(differs).toBeGreaterThan(0);
  });

  it("never gives an all-champion WR on any champion page", () => {
    const read = (f: string) => JSON.parse(readFileSync(path.join(CANDIDATE, f), "utf-8"));
    const build = read("champion-build-feed.json") as ChampionPairFeed;
    const stats = buildAugmentStats(read("augment-stats-feed.json"), null);
    const scopes: Record<string, number> = {};
    let measured = 0;
    for (const [slug, champ] of Object.entries(build.champions!)) {
      const wr = championAugmentWinRates(build, slug);
      for (const [id, s] of stats.byId) {
        const shown = wr(id, s.wr);
        scopes[shown.scope] = (scopes[shown.scope] ?? 0) + 1;
      }
      measured += champ.augments!.filter((a) => a.augmentId && stats.byId.has(a.augmentId) && a.winRate != null && a.wins != null && a.games).length;
    }
    expect(scopes.global).toBeUndefined();
    // every measured pair of a live augment, and nothing else, is shown as the champion's own
    expect(scopes.champion).toBe(measured);
  });
});
