import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildAugmentStats,
  buildChanges,
  changeKind,
  computeSynergy,
  loadAugmentStats,
  loadSynergy,
  previousSnapshotDays,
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
    expect(s.byId.get("A")).toEqual({ wr: 55.2, pr: 10, wrDay: 1.2, prDay: -0.4, thin: false, tier: null });
    expect(s.byId.get("B")).toEqual({ wr: 50, pr: 5, wrDay: null, prDay: null, thin: false, tier: null });
    expect(buildAugmentStats(today, null).byId.get("A")?.wrDay).toBeNull();
  });

  it("measures against an earlier release when the day before has no snapshot, and says which one", () => {
    const today = { patch: "26.21", dataDate: "2026-10-27", provenance: { provider: "aramkit" }, rows: [{ augmentId: "A", winRate: 57.6, pickRate: 1.4, availability: "live" }] };
    const prev = { patch: "26.21", dataDate: "2026-10-25", provenance: { provider: "aramkit" }, rows: [{ augmentId: "A", winRate: 57.1, pickRate: 1.5, availability: "live" }] };
    const s = buildAugmentStats(today, prev, "2026-10-21T18:00:00Z");
    expect(s.byId.get("A")).toMatchObject({ wrDay: 0.5, prDay: -0.1 });
    expect(s.previousDate).toBe("2026-10-25");
    // not comparable (another provider, or the previous patch): no change and no date
    const other = buildAugmentStats(today, { ...prev, provenance: { provider: "aramgg" } }, "2026-10-21T18:00:00Z");
    expect(other.byId.get("A")?.wrDay).toBeNull();
    expect(other.previousDate).toBeNull();
    expect(buildAugmentStats(today, { ...prev, patch: "26.20" }, "2026-10-21T18:00:00Z").previousDate).toBeNull();
    expect(buildAugmentStats(today, null).previousDate).toBeNull();
  });

  it("picks the newest earlier snapshot day within a week, newest first", () => {
    const days = ["2026-10-07", "2026-10-20", "2026-10-24", "2026-10-25", "2026-10-27", "2026-10-28", "latest", "2026-10-19"];
    expect(previousSnapshotDays(days, "2026-10-27")).toEqual(["2026-10-25", "2026-10-24", "2026-10-20"]);
    // the feed's own day and later days are never a comparison
    expect(previousSnapshotDays(days, "2026-10-25")).toEqual(["2026-10-24", "2026-10-20", "2026-10-19"]);
    expect(previousSnapshotDays(["2026-10-07"], "2026-10-27")).toEqual([]);
  });

  it("carries the provider's tier 1 to 5 as the champion pages' S+ to C, and no letter for a tier it does not know", () => {
    const row = (augmentId: string, sourceTier?: number | null) => ({ augmentId, winRate: 50, pickRate: 1, availability: "live", sourceTier });
    const rows = [row("T1", 1), row("T2", 2), row("T3", 3), row("T4", 4), row("T5", 5), row("T0", 0), row("T6", 6), row("TN", null), row("TU")];
    const s = buildAugmentStats({ patch: "26.21", rows }, null);
    expect(["T1", "T2", "T3", "T4", "T5"].map((id) => s.byId.get(id)?.tier)).toEqual(["S+", "S", "A", "B", "C"]);
    for (const id of ["T0", "T6", "TN", "TU"]) expect(s.byId.get(id)?.tier, id).toBeNull();
  });

  it("marks a rate measured on fewer than 400 games as thin, and never guesses when the games are unknown", () => {
    const row = (augmentId: string, games?: number | null) => ({ augmentId, winRate: 50, pickRate: 1, availability: "live", games });
    const s = buildAugmentStats({ patch: "26.21", rows: [row("T", 112), row("E", 400), row("N", null), row("U")] }, null);
    expect(s.byId.get("T")?.thin).toBe(true);
    expect(s.byId.get("E")?.thin).toBe(false);
    expect(s.byId.get("N")?.thin).toBe(false);
    expect(s.byId.get("U")?.thin).toBe(false);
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

describe("synergy", () => {
  const feed = (status: string | undefined, games: number | null) => ({
    semantics: status ? { "augments[].winRate": { status } } : undefined,
    champions: {
      yasuo: { augments: [{ augmentId: "A", winRate: 60, games }] },
      teemo: { augments: [{ augmentId: "A", winRate: 51, games }] },
    },
  });

  it("is unavailable while champion rows copy the global rate", () => {
    expect(computeSynergy(feed("global-copy", 5000), "A", 50)).toEqual({ available: false, reason: "no-champion-rates" });
  });

  it("is unavailable unless the feed establishes champion-specific rates (mixed, unknown, missing)", () => {
    for (const status of ["mixed", "unknown", "champion-own", undefined]) {
      expect(computeSynergy(feed(status, 5000), "A", 50)).toEqual({ available: false, reason: "no-champion-rates" });
    }
  });

  it("is unavailable without game counts: nothing can be tested", () => {
    expect(computeSynergy(feed("champion-specific", null), "A", 50)).toEqual({ available: false, reason: "no-champion-rates" });
  });

  it("lists champions at least 2 points above and significant after correcting for every champion tested", () => {
    const r = computeSynergy(feed("champion-specific", 5000), "A", 50);
    expect(r).toEqual({ available: true, rows: [{ slug: "yasuo", wr: 60, lift: 10, games: 5000 }] });
    // too few games: a 10-point gap on 20 games is noise
    expect(computeSynergy(feed("champion-specific", 20), "A", 50)).toEqual({ available: true, rows: [] });
  });

  it("follows the live feed: available only when its champion rows are the champion's own", () => {
    const status = JSON.parse(readFileSync(path.join(process.cwd(), "data/internal/champion-build-feed.json"), "utf8"))
      .semantics?.["augments[].winRate"]?.status;
    const synergy = loadSynergy("ARAM_TankEngine");
    if (status === "champion-specific") expect(synergy.available).toBe(true);
    else expect(synergy).toEqual({ available: false, reason: "no-champion-rates" });
  });
});

describe("synergy statistics", () => {
  it("does not turn noise into synergy when many champions are tested", () => {
    // 170 champions whose true WR equals the global rate, each 1500 games, with sampling noise ≈ ±1.3pp
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const champions: Record<string, { augments: { augmentId: string; winRate: number; games: number }[] }> = {};
    for (let i = 0; i < 170; i++) {
      const noise = (rand() + rand() + rand() - 1.5) * 2.6;
      champions[`c${i}`] = { augments: [{ augmentId: "A", winRate: 50 + noise, games: 1500 }] };
    }
    const r = computeSynergy({ semantics: { "augments[].winRate": { status: "champion-specific" } }, champions }, "A", 50);
    expect(r).toEqual({ available: true, rows: [] });
  });
});

describe("synergy API", () => {
  const champions = ["yasuo", "teemo", "ahri", "lux"].map((slug) => ({ slug, name: slug, icon: `/${slug}.png` }));
  const deps = (member: boolean, over: Partial<SynergyDeps> = {}): SynergyDeps => ({
    statsEnabled: () => true,
    synergy: () => ({ available: true, rows: [{ slug: "yasuo", wr: 60, lift: 10, games: 5000 }] }),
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
    const many = Array.from({ length: 8 }, (_, i) => ({ slug: `c${i}`, wr: 60, lift: 10 - i, games: 5000 }));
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

  it("shows Riot's own bullets for a patch whose notes were parsed, instead of saying the notes gave no values", () => {
    const changed = {
      patches: {
        "26.22": { changed: [{ augmentId: "A", evidence: ["patch-notes:balance"] }] },
        "26.23": {
          sources: { patchNotes: "u", patchNotesPublishedAt: "2026-11-17T18:00:00Z" },
          changed: [{ augmentId: "A", evidence: ["patch-notes:bugfix"] }, { augmentId: "B", evidence: ["patch-notes:balance"] }],
          riotLines: { A: ["Fixed a bug where A did not apply."], B: ["Cooldown: 90s ⇒ 70s"] },
        },
      },
    };
    const out = buildChanges(changed, []);
    expect(out.get("B")).toEqual([{ patch: "26.23", kind: "balance", date: "2026-11-17", url: "u", lines: [{ before: "Cooldown: 90s", after: "Cooldown: 70s" }], riotText: true }]);
    const [a23, a22] = out.get("A")!;
    expect(a23).toMatchObject({ patch: "26.23", lines: [{ before: null, after: "Fixed a bug where A did not apply." }], riotText: true });
    // a patch parsed before Riot's bullets were kept: no lines, and no claim about what the notes said
    expect(a22.lines).toEqual([]);
    expect(a22.riotText).toBeUndefined();
    // the catalog's own lines replace Riot's English bullets
    const merged = buildChanges(changed, [{ augmentId: "B", recentChanges: { patch: "26.23", changes: ["X: 1 ⇒ 2"] } }]);
    expect(merged.get("B")?.[0]).toEqual({ patch: "26.23", kind: "balance", date: "2026-11-17", url: "u", lines: [{ before: "X: 1", after: "X: 2" }] });
  });
});
