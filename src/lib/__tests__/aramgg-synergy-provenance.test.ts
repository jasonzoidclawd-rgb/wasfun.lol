/**
 * Synergy compares a champion's own WR on an augment with the augment's WR across all champions. That is a
 * like-for-like test only when both were measured on the same population and patch, and the all-champion
 * baseline carries its own game count. Proof run 36798238905 (astraHigh A1, herdr B2, Q18): synergy listed 355
 * champion rows by comparing ARAMGG client-upload WORLD pair WRs (20 of them from 26.18) with Tencent CN
 * all-champion WRs. Unknown provenance is never treated as a match.
 * Frozen replay r1 (Q3, Q4, Q6, Q11, Q16): a listed row dropped the wins and provenance behind its WR, a population
 * with an unstated part passed as known, and a WR its counts reproduce only to 0.06 points was tested.
 * Frozen replay r2, before its freeze: a population with one part, an extra one, a blank one or "unstated" in
 * another case still passed as known.
 *
 * The frozen-candidate block runs when ARAMGG_CANDIDATE names a replayed candidate directory.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildAugmentStats, computeSynergy } from "@/lib/augments/broadcast-stats";

const WORLD = "aramgg-client-upload/WORLD";
const CN = "tencent/CN";

type Pair = Record<string, unknown>;
const pair = (over: Pair = {}): Pair => ({
  augmentId: "A", winRate: 60, wins: 3000, games: 5000, population: CN,
  winRatePopulation: WORLD, winRatePatch: "26.19", winRateDate: "2026-09-30",
  winRateGeneratedAt: "2026-09-30T16:48:05.608Z", winRateMinimumGames: 255, ...over,
});
// what a listed row says: the champion's WR, the evidence behind it, and its lift over the all-champion WR
const YASUO = {
  slug: "yasuo", wr: 60, lift: 10, wins: 3000, games: 5000, population: WORLD, patch: "26.19", date: "2026-09-30",
  generatedAt: "2026-09-30T16:48:05.608Z", minimumGames: 255,
};
const feed = (rows: Record<string, Pair>) => ({
  semantics: { "augments[].winRate": { status: "champion-specific" } },
  champions: Object.fromEntries(Object.entries(rows).map(([slug, r]) => [slug, { augments: [r] }])),
});
type Outcome = { population: string | null; patch: string | null; date: string | null; games: number | null };
const baseline = (over: Partial<Outcome> = {}, wr = 50) => ({
  wr, wrOutcome: { population: WORLD, patch: "26.19", date: "2026-09-30", games: 400_000, ...over },
});

describe("synergy compares like with like or not at all", () => {
  it("makes no claim from a WORLD pair WR against a Tencent CN all-champion WR (the frozen blocker)", () => {
    expect(computeSynergy(feed({ yasuo: pair() }) as never, "A", baseline({ population: CN }) as never))
      .toEqual({ available: false, reason: "population-mismatch" });
  });

  it("makes no claim from another patch's pair WR", () => {
    expect(computeSynergy(feed({ yasuo: pair({ winRatePatch: "26.18" }) }) as never, "A", baseline() as never))
      .toEqual({ available: false, reason: "patch-mismatch" });
  });

  it("never treats unknown provenance as equal", () => {
    const cases: [Pair, Partial<Outcome>][] = [
      [{ winRatePopulation: undefined }, {}],
      [{}, { population: null }],
      [{ winRatePatch: undefined }, {}],
      [{}, { patch: null }],
      // the appearance population is not the win rate's: it never stands in for it
      [{ winRatePopulation: undefined, population: WORLD }, {}],
    ];
    for (const [over, base] of cases) {
      expect(computeSynergy(feed({ yasuo: pair(over) }) as never, "A", baseline(base) as never))
        .toEqual({ available: false, reason: "missing-outcome-provenance" });
    }
  });

  it("never treats a population with an unstated part as known, even when both sides state the same one", () => {
    // the lane writes "unstated" for a missing source or region (aramgg_normalize._population)
    for (const population of ["unstated/WORLD", "aramgg-client-upload/unstated", "unstated/unstated"]) {
      expect(computeSynergy(feed({ yasuo: pair({ winRatePopulation: population }) }) as never, "A", baseline({ population }) as never))
        .toEqual({ available: false, reason: "missing-outcome-provenance" });
    }
  });

  it("knows a population only as a stated source and a stated region: a missing, blank, extra or 'unstated' part is unknown", () => {
    for (const population of ["WORLD", "aramgg-client-upload", "aramgg-client-upload/WORLD/extra", " /WORLD",
      "aramgg-client-upload/ ", "UNSTATED/WORLD", "aramgg-client-upload/Unstated"]) {
      expect(computeSynergy(feed({ yasuo: pair({ winRatePopulation: population }) }) as never, "A", baseline({ population }) as never))
        .toEqual({ available: false, reason: "missing-outcome-provenance" });
    }
  });

  it("makes no claim against a baseline without its own game count", () => {
    expect(computeSynergy(feed({ yasuo: pair() }) as never, "A", baseline({ games: null }) as never))
      .toEqual({ available: false, reason: "baseline-without-denominator" });
  });

  it("tests a comparable pair, and only comparable pairs, with the existing method", () => {
    expect(computeSynergy(feed({ yasuo: pair() }) as never, "A", baseline() as never))
      .toEqual({ available: true, rows: [YASUO] });
    // teemo's 26.18 row would qualify on its numbers; it is another patch, so it is not tested
    const mixed = feed({ yasuo: pair(), teemo: pair({ winRate: 70, wins: 3500, winRatePatch: "26.18" }) });
    expect(computeSynergy(mixed as never, "A", baseline() as never))
      .toEqual({ available: true, rows: [YASUO] });
  });

  it("keeps the evidence behind every WR it lists: counts that reproduce it, and what it measured", () => {
    const rows = {
      yasuo: pair(),
      ahri: pair({ winRate: 58.02, wins: 2901, winRateDate: "2026-09-29", winRateGeneratedAt: undefined, winRateMinimumGames: 100 }),
    };
    const syn = computeSynergy(feed(rows) as never, "A", baseline() as never);
    expect(syn.available && syn.rows.map((r) => r.slug)).toEqual(["yasuo", "ahri"]);
    for (const r of syn.available ? syn.rows : []) {
      const own = rows[r.slug as keyof typeof rows] as Record<string, unknown>;
      expect(Math.abs((100 * r.wins) / r.games - r.wr)).toBeLessThanOrEqual(0.005 + 1e-9);
      expect(r).toEqual({
        slug: r.slug, wr: own.winRate, lift: r.lift, wins: own.wins, games: own.games,
        population: own.winRatePopulation, patch: own.winRatePatch, date: own.winRateDate,
        // stated where the row states it, null where it does not: never invented
        generatedAt: own.winRateGeneratedAt ?? null, minimumGames: own.winRateMinimumGames,
      });
    }
  });

  it("tests no pair whose counts do not reproduce its WR", () => {
    // 3000 / 5000 is 60%, not 70%: the row is not a measured outcome, so there is nothing to test
    expect(computeSynergy(feed({ yasuo: pair({ winRate: 70 }) }) as never, "A", baseline() as never))
      .toEqual({ available: false, reason: "no-champion-rates" });
  });

  it("tests no pair whose counts reproduce its WR only roughly: a rate is exact to half a unit in the last place published", () => {
    // 3000 / 5000 is 60.000%: 60.059 and 60.01 are not that rate at two places, 60.004 not at the three it states
    for (const winRate of [60.059, 60.01, 60.004]) {
      expect(computeSynergy(feed({ yasuo: pair({ winRate }) }) as never, "A", baseline() as never))
        .toEqual({ available: false, reason: "no-champion-rates" });
    }
  });
});

describe("the all-champion stat says what its WR measured", () => {
  it("keeps the row's WR population, the feed's patch and date, and the row's own game count", () => {
    const s = buildAugmentStats({
      patch: "26.19", dataDate: "2026-09-26",
      rows: [
        { augmentId: "T", winRate: 47.68, pickRate: 14.77, availability: "live", population: CN },
        { augmentId: "U", winRate: 52.1, pickRate: 3, availability: "live", population: CN, winRatePopulation: WORLD, games: 40210, wins: 20949 },
        { augmentId: "L", winRate: 55, pickRate: 9, availability: "live" },
      ],
    } as never, null);
    expect(s.byId.get("T")?.wrOutcome).toEqual({ population: CN, patch: "26.19", date: "2026-09-26", games: null });
    expect(s.byId.get("U")?.wrOutcome).toEqual({ population: WORLD, patch: "26.19", date: "2026-09-26", games: 40210 });
    expect(s.byId.get("L")?.wrOutcome).toEqual({ population: null, patch: "26.19", date: "2026-09-26", games: null });
  });
});

const CANDIDATE = process.env.ARAMGG_CANDIDATE ?? "";

describe.skipIf(!CANDIDATE)("over the frozen 16.19.2 candidate", () => {
  type Row = { augmentId?: string | null; sourceSlug: string; winRate: number | null; wins?: number; games?: number; winRatePopulation?: string; winRatePatch?: string };
  const read = (f: string) => JSON.parse(readFileSync(path.join(CANDIDATE, f), "utf-8"));

  it("lists no unsupported synergy: every measured pair is WORLD, every baseline Tencent CN", () => {
    const build = read("champion-build-feed.json") as { champions: Record<string, { augments: Row[] }> };
    const glob = read("augment-stats-feed.json") as { patch: string; rows: { augmentId?: string; population?: string; winRatePopulation?: string; games?: number }[] };
    const stats = buildAugmentStats(glob as never, null);
    const measuredOn = (id: string) =>
      Object.values(build.champions).some((c) => c.augments.some((a) => a.augmentId === id && a.winRate != null && a.games));
    const reasons: Record<string, number> = {};
    const testedAnyway: string[] = [];
    const unsupported: string[] = [];
    let listed = 0;
    for (const [id, s] of stats.byId) {
      const syn = computeSynergy(build as never, id, s);
      if (!syn.available) {
        reasons[syn.reason] = (reasons[syn.reason] ?? 0) + 1;
        continue;
      }
      listed += syn.rows.length;
      if (measuredOn(id)) testedAnyway.push(id);
      // a listed row is supported only when its own WR and the baseline measured one population and patch
      const base = glob.rows.find((g) => g.augmentId === id)!;
      for (const r of syn.rows) {
        const own = build.champions[r.slug].augments.find((a) => a.augmentId === id)!;
        const basePopulation = base.winRatePopulation ?? base.population;
        if (!own.winRatePopulation || own.winRatePopulation !== basePopulation || own.winRatePatch !== glob.patch || !base.games) {
          unsupported.push(`${r.slug}/${id}`);
        }
      }
    }
    // the proof run listed 355 such rows
    expect(unsupported).toEqual([]);
    expect(listed).toBe(0);
    // every augment with a measured pair is refused, and refused for its population
    expect(testedAnyway).toEqual([]);
    expect(reasons).toEqual({ "population-mismatch": [...stats.byId.keys()].filter(measuredOn).length });
    // the two rows the reviewers cited
    for (const [slug, id] of [["zilean", "ARAM_MountainSoul"], ["twistedfate", build.champions.twistedfate.augments.find((a) => a.sourceSlug === "2062")!.augmentId!]]) {
      const syn = computeSynergy(build as never, id, stats.byId.get(id)!);
      expect(syn, `${slug} + ${id}`).toEqual({ available: false, reason: "population-mismatch" });
    }
  });
});
