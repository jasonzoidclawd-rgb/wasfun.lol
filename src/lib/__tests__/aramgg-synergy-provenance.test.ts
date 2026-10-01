/**
 * Synergy compares a champion's own WR on an augment with the augment's WR across all champions. That is a
 * like-for-like test only when both were measured on the same population and patch, and the all-champion
 * baseline carries its own game count. Proof run 36798238905 (astraHigh A1, herdr B2, Q18): synergy listed 355
 * champion rows by comparing ARAMGG client-upload WORLD pair WRs (20 of them from 26.18) with Tencent CN
 * all-champion WRs. Unknown provenance is never treated as a match.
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
  winRatePopulation: WORLD, winRatePatch: "26.19", winRateDate: "2026-09-30", ...over,
});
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

  it("makes no claim against a baseline without its own game count", () => {
    expect(computeSynergy(feed({ yasuo: pair() }) as never, "A", baseline({ games: null }) as never))
      .toEqual({ available: false, reason: "baseline-without-denominator" });
  });

  it("tests a comparable pair, and only comparable pairs, with the existing method", () => {
    expect(computeSynergy(feed({ yasuo: pair() }) as never, "A", baseline() as never))
      .toEqual({ available: true, rows: [{ slug: "yasuo", wr: 60, lift: 10, games: 5000 }] });
    // teemo's 26.18 row would qualify on its numbers; it is another patch, so it is not tested
    const mixed = feed({ yasuo: pair(), teemo: pair({ winRate: 70, wins: 3500, winRatePatch: "26.18" }) });
    expect(computeSynergy(mixed as never, "A", baseline() as never))
      .toEqual({ available: true, rows: [{ slug: "yasuo", wr: 60, lift: 10, games: 5000 }] });
  });

  it("tests no pair whose counts do not reproduce its WR", () => {
    // 3000 / 5000 is 60%, not 70%: the row is not a measured outcome, so there is nothing to test
    expect(computeSynergy(feed({ yasuo: pair({ winRate: 70 }) }) as never, "A", baseline() as never))
      .toEqual({ available: false, reason: "no-champion-rates" });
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
