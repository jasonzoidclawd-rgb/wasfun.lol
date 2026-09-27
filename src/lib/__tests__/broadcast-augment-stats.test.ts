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
    const today = { rows: [{ augmentId: "A", winRate: 55.2, pickRate: 10 }, { augmentId: "B", winRate: 50, pickRate: 5 }] };
    const prev = { rows: [{ augmentId: "A", winRate: 54.0, pickRate: 10.4 }] };
    const s = buildAugmentStats(today, prev);
    expect(s.byId.get("A")).toEqual({ wr: 55.2, pr: 10, wrDay: 1.2, prDay: -0.4 });
    expect(s.byId.get("B")).toEqual({ wr: 50, pr: 5, wrDay: null, prDay: null });
    expect(buildAugmentStats(today, null).byId.get("A")?.wrDay).toBeNull();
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

  it("is unavailable without game counts: nothing can be tested", () => {
    expect(computeSynergy(feed("champion-own", null), "A", 50)).toEqual({ available: false, reason: "no-champion-rates" });
  });

  it("lists champions at least 2 points above and significant at 95%", () => {
    const r = computeSynergy(feed("champion-own", 5000), "A", 50);
    expect(r).toEqual({ available: true, rows: [{ slug: "yasuo", wr: 60, lift: 10, games: 5000 }] });
    // too few games: a 10-point gap on 20 games is noise
    expect(computeSynergy(feed("champion-own", 20), "A", 50)).toEqual({ available: true, rows: [] });
  });

  it("says so for the live feed today (the provider's champion rows are global copies)", () => {
    expect(loadSynergy("ARAM_TankEngine")).toEqual({ available: false, reason: "no-champion-rates" });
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
    expect(body).toMatchObject({ available: true, member: true, rows: [{ slug: "yasuo", lift: 10 }] });
  });

  it("gives everyone else only the count and a teaser that names no qualifying champion", async () => {
    const res = await get(deps(false));
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.member).toBe(false);
    expect(body.count).toBe(1);
    expect(body.rows).toBeUndefined();
    expect(body.teaser).toHaveLength(1);
    expect(body.teaser[0].name).not.toBe("yasuo");
    expect(JSON.stringify(body)).not.toContain("yasuo");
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

  it("merges this patch's kind with the catalog's before/after lines", () => {
    const changed = { patches: { "26.19": { sources: { patchNotes: "u", patchNotesPublishedAt: "2026-09-22T18:00:00Z" }, changed: [{ augmentId: "A", evidence: ["patch-notes:balance"] }] } } };
    const out = buildChanges(changed, [{ augmentId: "A", recentChanges: { patch: "26.19", changes: ["X: 1 ⇒ 2"] } }]);
    expect(out.get("A")).toEqual([{ patch: "26.19", kind: "balance", date: "2026-09-22", url: "u", lines: [{ before: "X: 1", after: "X: 2" }] }]);
  });
});
