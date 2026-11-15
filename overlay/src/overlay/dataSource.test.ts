import { describe, expect, it } from "vitest";
import {
  isNewerVersion,
  loadOverlayData,
  parseOverlayUpdate,
  refreshOverlayData,
  type DataSourceDeps,
  type OverlayUpdate,
} from "./dataSource";
import type { OverlayData } from "./data";

const update = (patch: string, scrapedAt: string, slug = "tank-engine"): OverlayUpdate => ({
  version: { patch, scrapedAt },
  augments: [{ slug, name: slug, rarity: "gold", win_rate: null, icon: "x.png" }],
  champions: [{ slug: "garen", name: "Garen", win_rate: 50, tags: ["Fighter"] }],
  tiers: { provider: "aramkit", patch, dataDate: "2026-11-03", champions: { garen: { [slug]: 2 } } },
  withheld: { augmentStats: false, teammateScores: false },
});

const bundled = (patch = "26.21", scrapedAt = "2026-11-03T10:00:00+00:00") => ({
  version: { patch, scrapedAt },
  data: {
    augments: [{ slug: "bundled-aug", name: "Bundled", rarity: "silver", win_rate: null, icon: "b.png" }],
    champions: [],
    combos: [{ champion: "garen", augment: "Bundled", tier: "S" }],
    poolRules: { disabled: [] } as unknown as OverlayData["poolRules"],
    tiers: { provider: null, patch: null, dataDate: null, champions: {} },
  } satisfies OverlayData,
});

function deps(over: Partial<DataSourceDeps> = {}): DataSourceDeps & { written: unknown[] } {
  const written: unknown[] = [];
  return {
    written,
    loadBundled: async () => bundled(),
    readCache: async () => null,
    fetchFresh: async () => {
      throw new Error("offline");
    },
    writeCache: async (value) => {
      written.push(value);
    },
    ...over,
  };
}

describe("isNewerVersion", () => {
  it("compares the patch first, as numbers", () => {
    expect(isNewerVersion({ patch: "26.22", scrapedAt: null }, { patch: "26.21", scrapedAt: "2026-11-03T10:00:00Z" })).toBe(true);
    expect(isNewerVersion({ patch: "26.9", scrapedAt: "2026-11-03T10:00:00Z" }, { patch: "26.10", scrapedAt: null })).toBe(false);
  });

  it("falls to the pipeline time within a patch, and ties are not newer", () => {
    const a = { patch: "26.21", scrapedAt: "2026-11-03T10:00:00Z" };
    expect(isNewerVersion({ ...a, scrapedAt: "2026-11-03T22:00:00Z" }, a)).toBe(true);
    expect(isNewerVersion({ ...a, scrapedAt: "2026-11-03T09:00:00Z" }, a)).toBe(false);
    expect(isNewerVersion(a, a)).toBe(false);
  });

  it("never prefers a version it cannot read over one it can", () => {
    expect(isNewerVersion({ patch: null, scrapedAt: null }, { patch: "26.21", scrapedAt: "2026-11-03T10:00:00Z" })).toBe(false);
    expect(isNewerVersion({ patch: "26.21", scrapedAt: "2026-11-03T10:00:00Z" }, { patch: null, scrapedAt: null })).toBe(true);
  });
});

describe("parseOverlayUpdate", () => {
  it("accepts the shape the site serves", () => {
    expect(parseOverlayUpdate(update("26.22", "2026-11-04T10:00:00Z"))).not.toBeNull();
  });

  it.each([
    ["not an object", "nope"],
    ["null", null],
    ["no version", { ...update("26.22", "2026-11-04T10:00:00Z"), version: undefined }],
    ["unreadable patch", { ...update("26.22", "2026-11-04T10:00:00Z"), version: { patch: "latest", scrapedAt: "2026-11-04T10:00:00Z" } }],
    ["unreadable time", { ...update("26.22", "x"), version: { patch: "26.22", scrapedAt: "yesterday" } }],
    ["no augments", { ...update("26.22", "2026-11-04T10:00:00Z"), augments: [] }],
    ["augment without a slug", { ...update("26.22", "2026-11-04T10:00:00Z"), augments: [{ name: "x", rarity: "gold" }] }],
    ["augment with an unknown rarity", { ...update("26.22", "2026-11-04T10:00:00Z"), augments: [{ slug: "a", name: "a", rarity: "mythic", icon: "i" }] }],
    ["no champions", { ...update("26.22", "2026-11-04T10:00:00Z"), champions: [] }],
    ["champion without tags", { ...update("26.22", "2026-11-04T10:00:00Z"), champions: [{ slug: "g", name: "G" }] }],
    ["tiers out of range", { ...update("26.22", "2026-11-04T10:00:00Z"), tiers: { provider: null, patch: null, dataDate: null, champions: { garen: { a: 9 } } } }],
    ["tiers missing", { ...update("26.22", "2026-11-04T10:00:00Z"), tiers: undefined }],
  ])("rejects %s", (_name, raw) => {
    expect(parseOverlayUpdate(raw)).toBeNull();
  });
});

describe("loadOverlayData (what the app starts with)", () => {
  it("uses the bundled data when nothing is cached", async () => {
    const loaded = await loadOverlayData(deps());
    expect(loaded.source).toBe("bundled");
    expect(loaded.data.augments[0].slug).toBe("bundled-aug");
  });

  it("offline start: uses the cached update, keeping the bundled combos and pool rules", async () => {
    const loaded = await loadOverlayData(deps({ readCache: async () => update("26.22", "2026-11-04T10:00:00Z", "new-card") }));
    expect(loaded.source).toBe("cached");
    expect(loaded.version.patch).toBe("26.22");
    expect(loaded.data.augments[0].slug).toBe("new-card");
    expect(loaded.data.combos).toEqual(bundled().data.combos);
    expect(loaded.data.poolRules).toEqual(bundled().data.poolRules);
  });

  it("ignores a cache older than the bundle (a newer install)", async () => {
    const loaded = await loadOverlayData(deps({ readCache: async () => update("26.20", "2026-10-20T10:00:00Z") }));
    expect(loaded.source).toBe("bundled");
  });

  it("falls back to the bundle when the cache is malformed or unreadable", async () => {
    expect((await loadOverlayData(deps({ readCache: async () => ({ augments: "x" }) }))).source).toBe("bundled");
    expect(
      (await loadOverlayData(deps({ readCache: async () => { throw new Error("read failed"); } }))).source,
    ).toBe("bundled");
  });
});

describe("refreshOverlayData (the download)", () => {
  it("a newer download wins over the cache and the bundle, and is cached", async () => {
    const d = deps();
    const current = await loadOverlayData(d);
    const fresh = update("26.22", "2026-11-04T10:00:00Z", "fresh-card");
    const next = await refreshOverlayData(current, { ...d, fetchFresh: async () => fresh });
    expect(next.status).toBe("updated");
    if (next.status !== "updated") throw new Error("Expected update");
    expect(next.loaded.source).toBe("fresh");
    expect(next.loaded.data.augments[0].slug).toBe("fresh-card");
    expect(d.written).toEqual([fresh]);
  });

  it("an older download is ignored and not cached", async () => {
    const d = deps({ readCache: async () => update("26.22", "2026-11-04T10:00:00Z", "cached-card") });
    const current = await loadOverlayData(d);
    const next = await refreshOverlayData(current, { ...d, fetchFresh: async () => update("26.21", "2026-11-03T10:00:00Z") });
    expect(next).toEqual({ status: "unchanged" });
    expect(d.written).toEqual([]);
  });

  it("a malformed download changes nothing", async () => {
    const d = deps();
    const current = await loadOverlayData(d);
    expect(await refreshOverlayData(current, { ...d, fetchFresh: async () => ({ version: { patch: "26.30" }, augments: [] }) })).toEqual({ status: "failed" });
    expect(d.written).toEqual([]);
  });

  it("offline: the download fails and the app keeps what it has", async () => {
    const d = deps({ readCache: async () => update("26.22", "2026-11-04T10:00:00Z", "cached-card") });
    const current = await loadOverlayData(d);
    expect(await refreshOverlayData(current, d)).toEqual({ status: "failed" });
    expect(current.data.augments[0].slug).toBe("cached-card");
  });

  it("a failed cache write still uses the download", async () => {
    const d = deps();
    const current = await loadOverlayData(d);
    const next = await refreshOverlayData(current, {
      ...d,
      fetchFresh: async () => update("26.22", "2026-11-04T10:00:00Z"),
      writeCache: async () => {
        throw new Error("disk full");
      },
    });
    expect(next.status).toBe("updated");
    if (next.status !== "updated") throw new Error("Expected update");
    expect(next.loaded.source).toBe("fresh");
  });
});

/**
 * The site can withhold statistics from installed apps (a Riot request): with
 * WASFUN_AUGMENT_STATS=off or WASFUN_TEAMMATE_SCORES=off the download says so.
 * Before 2026-11-15 the download's version stayed the same, so every app kept
 * showing its installer's tiers ("unchanged").
 */
describe("statistics the site withholds", () => {
  const withheld = (base: OverlayUpdate, augmentStats: boolean, teammateScores = false): OverlayUpdate => ({
    ...base,
    withheld: { augmentStats, teammateScores },
    tiers: augmentStats ? { ...base.tiers, champions: {} } : base.tiers,
  });
  const bundledWithTiers = () => {
    const b = bundled();
    return { ...b, data: { ...b.data, augments: [{ ...b.data.augments[0], win_rate: 55 }], tiers: { provider: "aramkit", patch: "26.21", dataDate: null, champions: { garen: { "bundled-aug": 1 } } } } };
  };

  it("parses the flags, and an update without them withholds nothing", () => {
    const older: Partial<OverlayUpdate> = update("26.21", "2026-11-03T10:00:00Z");
    delete older.withheld;
    expect(parseOverlayUpdate(older)?.withheld).toEqual({ augmentStats: false, teammateScores: false });
    const parsed = parseOverlayUpdate(withheld(update("26.21", "2026-11-03T10:00:00Z"), true, true));
    expect(parsed?.withheld).toEqual({ augmentStats: true, teammateScores: true });
  });

  it("a same-version download that withholds applies at once and is cached", async () => {
    const d = deps({ loadBundled: async () => bundledWithTiers() });
    const current = await loadOverlayData(d);
    expect(current.data.tiers.champions).not.toEqual({});
    const fresh = withheld(update("26.21", "2026-11-03T10:00:00+00:00"), true, true);
    const next = await refreshOverlayData(current, { ...d, fetchFresh: async () => fresh });
    if (next.status !== "updated") throw new Error(`expected update, got ${next.status}`);
    expect(next.loaded.data.tiers.champions).toEqual({});
    expect(next.loaded.data.augments.every((augment) => augment.win_rate === null)).toBe(true);
    expect(next.loaded.data.withheld).toEqual({ augmentStats: true, teammateScores: true });
    expect(d.written).toEqual([fresh]);
  });

  it("an older cached download that withholds still strips the installer's tiers at start", async () => {
    const cached = withheld(update("26.20", "2026-10-20T10:00:00Z"), true);
    const loaded = await loadOverlayData(deps({ loadBundled: async () => bundledWithTiers(), readCache: async () => cached }));
    expect(loaded.source).toBe("bundled");
    expect(loaded.data.tiers.champions).toEqual({});
    expect(loaded.data.augments[0].win_rate).toBeNull();
    expect(loaded.data.augments[0].slug).toBe("bundled-aug");
    expect(loaded.data.withheld?.augmentStats).toBe(true);
  });

  it("turning the switch back on brings the download's tiers back", async () => {
    const d = deps({ loadBundled: async () => bundledWithTiers() });
    const off = await refreshOverlayData(await loadOverlayData(d), { ...d, fetchFresh: async () => withheld(update("26.21", "2026-11-03T10:00:00+00:00"), true) });
    if (off.status !== "updated") throw new Error("expected update");
    const on = await refreshOverlayData(off.loaded, { ...d, fetchFresh: async () => update("26.21", "2026-11-03T10:00:00+00:00") });
    if (on.status !== "updated") throw new Error(`expected update, got ${on.status}`);
    expect(on.loaded.data.tiers.champions).toEqual({ garen: { "tank-engine": 2 } });
    expect(on.loaded.data.withheld).toEqual({ augmentStats: false, teammateScores: false });
  });

  it("the same flags again change nothing", async () => {
    const d = deps();
    const current = await loadOverlayData(d);
    expect(await refreshOverlayData(current, { ...d, fetchFresh: async () => update("26.21", "2026-11-03T10:00:00+00:00") })).toEqual({ status: "unchanged" });
  });
});
