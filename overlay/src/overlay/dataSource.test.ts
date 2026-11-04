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
