import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildAugmentStats,
  buildChanges,
  changeKind,
  computeSynergy,
  loadAugmentStats,
  loadSynergy,
  resetAugmentStats,
  splitChangeLine,
} from "@/lib/augments/broadcast-stats";
import { handleSynergy, type SynergyDeps } from "@/lib/api/synergy";

afterEach(() => {
  vi.unstubAllEnvs();
  resetAugmentStats();
});

describe("augment stats", () => {
  it("joins today's feed with the previous day's snapshot, and only then draws a 24H change", () => {
    const today = { patch: "26.19", dataDate: "2026-09-25", rows: [{ augmentId: "A", winRate: 55.2, pickRate: 10, availability: "live" }, { augmentId: "B", winRate: 50, pickRate: 5, availability: "live" }] };
    const prev = { patch: "26.19", dataDate: "2026-09-24", rows: [{ augmentId: "A", winRate: 54.0, pickRate: 10.4, availability: "live" }] };
    const s = buildAugmentStats(today, prev, "2026-09-22T18:00:00Z");
    const wrOutcome = { population: null, patch: "26.19", date: "2026-09-25", games: null };
    expect(s.byId.get("A")).toEqual({ wr: 55.2, wrOutcome, pr: 10, wrDay: 1.2, prDay: -0.4 });
    expect(s.byId.get("B")).toEqual({ wr: 50, wrOutcome, pr: 5, wrDay: null, prDay: null });
    expect(buildAugmentStats(today, null).byId.get("A")?.wrDay).toBeNull();
  });

  it("draws no 24H change across a patch release even when the provider labels both days with the new patch", () => {
    // the provider labels pre-release data with the new patch; the release was 09-22 18:00Z
    const today = { patch: "26.19", dataDate: "2026-09-23", rows: [{ augmentId: "A", winRate: 55, pickRate: 10, availability: "live" }] };
    const prev = { patch: "26.19", dataDate: "2026-09-22", rows: [{ augmentId: "A", winRate: 61, pickRate: 10, availability: "live" }] };
    expect(buildAugmentStats(today, prev, "2026-09-22T18:00:00Z").byId.get("A")).toMatchObject({ wrDay: null, prDay: null });
    // both after the release: drawn
    const later = { ...today, dataDate: "2026-09-25" };
    const before = { ...prev, dataDate: "2026-09-24" };
    expect(buildAugmentStats(later, before, "2026-09-22T18:00:00Z").byId.get("A")?.wrDay).toBe(-6);
    // no release date on record: whether the days straddle it is unknown, so none is drawn
    expect(buildAugmentStats(later, before).byId.get("A")?.wrDay).toBeNull();
  });

  it("draws no 24H change between two providers: their gap is not a day's move", () => {
    const rows = (wr: number) => [{ augmentId: "A", winRate: wr, pickRate: 10, availability: "live" }];
    const today = { patch: "26.19", dataDate: "2026-09-25", provenance: { provider: "aramgg" }, rows: rows(55) };
    const prev = { patch: "26.19", dataDate: "2026-09-24", provenance: { provider: "arammayhem.com" }, rows: rows(50) };
    expect(buildAugmentStats(today, prev, "2026-09-22T18:00:00Z").byId.get("A")).toMatchObject({ wrDay: null, prDay: null });
    const samePrev = { ...prev, provenance: { provider: "aramgg" } };
    expect(buildAugmentStats(today, samePrev, "2026-09-22T18:00:00Z").byId.get("A")?.wrDay).toBe(5);
  });

  it("draws no 24H change across a patch boundary, and shows no rate for a row the source retired", () => {
    const today = { patch: "26.19", rows: [{ augmentId: "A", winRate: 55, pickRate: 10, availability: "live" }, { augmentId: "R", winRate: 60, pickRate: 5, availability: "retired" }, { augmentId: "U", winRate: 52, pickRate: 3 }] };
    const prev = { patch: "26.18", rows: [{ augmentId: "A", winRate: 50, pickRate: 20, availability: "live" }] };
    const s = buildAugmentStats(today, prev);
    expect(s.byId.get("A")).toMatchObject({ wrDay: null, prDay: null });
    expect(s.byId.has("R")).toBe(false);
    // no availability verdict: not shown either
    expect(s.byId.has("U")).toBe(false);
  });

  it("is gone entirely with the kill switch off", () => {
    vi.stubEnv("WASFUN_AUGMENT_STATS", "off");
    expect(loadAugmentStats()).toBeNull();
    expect(loadSynergy("ARAM_TankEngine")).toEqual({ available: false, reason: "kill-switch" });
  });

  it("reads the real feed with the switch on", () => {
    const s = loadAugmentStats();
    expect(s).not.toBeNull();
    expect(s!.byId.size).toBeGreaterThan(100);
  });
});

// pair and all-champion WRs measured on one population and patch, the latter with its own game count
// (aramgg-synergy-provenance.test.ts covers the rows that are not comparable)
const MEASURED_ON = { winRatePopulation: "aramgg-client-upload/WORLD", winRatePatch: "26.19" };
const BASE = { wr: 50, wrOutcome: { population: "aramgg-client-upload/WORLD", patch: "26.19", date: "2026-09-30", games: 400_000 } };

describe("synergy", () => {
  const feed = (status: string | undefined, games: number | null) => ({
    semantics: status ? { "augments[].winRate": { status } } : undefined,
    champions: {
      yasuo: { augments: [{ augmentId: "A", winRate: 60, wins: games && Math.round(games * 0.6), games, ...MEASURED_ON }] },
      teemo: { augments: [{ augmentId: "A", winRate: 51, wins: games && Math.round(games * 0.51), games, ...MEASURED_ON }] },
    },
  });

  it("is unavailable while champion rows copy the global rate", () => {
    expect(computeSynergy(feed("global-copy", 5000), "A", BASE)).toEqual({ available: false, reason: "no-champion-rates" });
  });

  it("is unavailable unless the feed establishes champion-specific rates (mixed, unknown, missing)", () => {
    for (const status of ["mixed", "unknown", "champion-own", undefined]) {
      expect(computeSynergy(feed(status, 5000), "A", BASE)).toEqual({ available: false, reason: "no-champion-rates" });
    }
  });

  it("is unavailable without game counts: nothing can be tested", () => {
    expect(computeSynergy(feed("champion-specific", null), "A", BASE)).toEqual({ available: false, reason: "no-champion-rates" });
  });

  it("is unavailable when no champion has a measured WR on the augment: no claim from no test", () => {
    expect(computeSynergy(feed("champion-specific", 5000), "B", BASE)).toEqual({ available: false, reason: "no-champion-rates" });
  });

  it("lists champions at least 2 points above and significant after correcting for every champion tested", () => {
    const r = computeSynergy(feed("champion-specific", 5000), "A", BASE);
    expect(r).toEqual({ available: true, rows: [{
      slug: "yasuo", wr: 60, lift: 10, wins: 3000, games: 5000, population: "aramgg-client-upload/WORLD", patch: "26.19",
      date: null, generatedAt: null, minimumGames: null,
    }] });
    // too few games: a 10-point gap on 20 games is noise
    expect(computeSynergy(feed("champion-specific", 20), "A", BASE)).toEqual({ available: true, rows: [] });
  });

  it("says so for the live feed today (the provider's champion rows are global copies)", () => {
    expect(loadSynergy("ARAM_TankEngine")).toEqual({ available: false, reason: "no-champion-rates" });
  });
});

describe("synergy statistics", () => {
  it("does not turn noise into synergy when many champions are tested", () => {
    // 170 champions whose true WR equals the global rate, each 1500 games, with sampling noise ≈ ±1.3pp
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const champions: Record<string, { augments: { augmentId: string; winRate: number; wins: number; games: number }[] }> = {};
    for (let i = 0; i < 170; i++) {
      const noise = (rand() + rand() + rand() - 1.5) * 2.6;
      const wins = Math.round(15 * (50 + noise));
      champions[`c${i}`] = { augments: [{ augmentId: "A", winRate: wins / 15, wins, games: 1500, ...MEASURED_ON }] };
    }
    const r = computeSynergy({ semantics: { "augments[].winRate": { status: "champion-specific" } }, champions }, "A", BASE);
    expect(r).toEqual({ available: true, rows: [] });
  });
});

describe("synergy API", () => {
  const champions = ["yasuo", "teemo", "ahri", "lux"].map((slug) => ({ slug, name: slug, icon: `/${slug}.png` }));
  const ROW = {
    slug: "yasuo", wr: 60, lift: 10, wins: 3000, games: 5000, population: "aramgg-client-upload/WORLD", patch: "26.19",
    date: "2026-09-30", generatedAt: "2026-09-30T16:48:05.608Z", minimumGames: 255,
  };
  const deps = (member: boolean, over: Partial<SynergyDeps> = {}): SynergyDeps => ({
    statsEnabled: () => true,
    synergy: () => ({ available: true, rows: [ROW] }),
    globalWr: () => 50,
    isMember: async () => member,
    champions: () => champions,
    salt: () => "fixed",
    ...over,
  });
  const get = (d: SynergyDeps, id = "ARAM_X") => handleSynergy(new Request(`http://x/api/augments/synergy?id=${id}`), d);

  it("answers 503 with the kill switch off", async () => {
    expect((await get(deps(true, { statsEnabled: () => false }))).status).toBe(503);
  });

  it("rejects malformed ids", async () => {
    expect((await get(deps(true), "..%2Fetc")).status).toBe(400);
  });

  it("gives members the champions", async () => {
    const body = await (await get(deps(true))).json();
    expect(body).toMatchObject({ available: true, member: true, count: 1, rows: [{ slug: "yasuo", lift: 10 }] });
  });

  it("gives members each WR with the evidence behind it (frozen replay r1, Q16)", async () => {
    const body = await (await get(deps(true))).json();
    expect(body.rows).toEqual([{ ...ROW, name: "yasuo", icon: "/yasuo.png" }]);
  });

  it("gives everyone else only the count and a teaser that names no qualifying champion", async () => {
    const res = await get(deps(false));
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.member).toBe(false);
    expect(body.count).toBe(1);
    expect(body.rows).toBeUndefined();
    expect(body.teaser).toHaveLength(1);
    // placeholder rows: numbers only, no champion names or icons at all
    expect(Object.keys(body.teaser[0]).sort()).toEqual(["games", "lift", "wr"]);
    expect(JSON.stringify(body)).not.toMatch(/yasuo|teemo|ahri|lux|\.png/);
  });

  it("reports the full count even when more champions qualify than are shown", async () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ ...ROW, slug: `c${i}`, lift: 10 - i }));
    const champs = many.map((r) => ({ slug: r.slug, name: r.slug, icon: "" })).concat(champions);
    const d = deps(true, { synergy: () => ({ available: true, rows: many }), champions: () => champs });
    const body = await (await get(d)).json();
    expect(body.count).toBe(8);
    expect(body.rows).toHaveLength(5);
  });

  it("varies the teaser numbers between requests, so they carry no signal", async () => {
    const d = (salt: string) => deps(false, { salt: () => salt });
    const lifts = new Set<number>();
    for (const s of ["a", "b", "c", "d", "e", "f"]) lifts.add((await (await get(d(s))).json()).teaser[0].lift);
    expect(lifts.size).toBeGreaterThan(1);
  });
});

describe("patch changes", () => {
  it("names the kind from the notes' evidence", () => {
    expect(changeKind(["patch-notes:bugfix"])).toBe("bugfix");
    expect(changeKind(["patch-notes:balance", "patch-notes:hotfix"])).toBe("hotfix");
    expect(changeKind(["cdragon:diff"])).toBe("update");
  });

  it("splits before ⇒ after lines and keeps the field on both sides", () => {
    expect(splitChangeLine("Damage per Nail: 20 - 30 ⇒ 20 - 60")).toEqual({ before: "Damage per Nail: 20 - 30", after: "Damage per Nail: 20 - 60" });
    expect(splitChangeLine("Added restrictions.")).toEqual({ before: null, after: "Added restrictions." });
  });

  it("says 'update', not 'balance', when Riot's notes give no kind", () => {
    const out = buildChanges({ patches: {} }, [{ augmentId: "B", recentChanges: { patch: "26.13", changes: ["Added restrictions."] } }]);
    expect(out.get("B")?.[0].kind).toBe("update");
  });

  it("merges this patch's kind with the catalog's before/after lines", () => {
    const changed = { patches: { "26.19": { sources: { patchNotes: "u", patchNotesPublishedAt: "2026-09-22T18:00:00Z" }, changed: [{ augmentId: "A", evidence: ["patch-notes:balance"] }] } } };
    const out = buildChanges(changed, [{ augmentId: "A", recentChanges: { patch: "26.19", changes: ["X: 1 ⇒ 2"] } }]);
    expect(out.get("A")).toEqual([{ patch: "26.19", kind: "balance", date: "2026-09-22", url: "u", lines: [{ before: "X: 1", after: "X: 2" }] }]);
  });
});
