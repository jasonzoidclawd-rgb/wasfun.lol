import { beforeEach, describe, expect, it } from "vitest";
import { aggregateGlobe, loadInstallGlobe, readSiteRow, resetInstallGlobeCache, type GlobeDevice } from "./install-globe";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
const device = (id: string, place: Partial<GlobeDevice> = {}): GlobeDevice =>
  ({ id, country: null, region_code: null, city: null, lat: null, lon: null, ...place });
const taipei = { country: "TW", region_code: "TW-TPE", city: "Banqiao", lat: 25, lon: 121.5 };

describe("aggregateGlobe (the globe artifact's live.sql, computed from rows)", () => {
  it("puts each install in its recency bands, at the boundaries live.sql uses", () => {
    const last = new Map([
      ["now", NOW - 5 * MIN],              // online and uploading now (<= 5 min)
      ["online", NOW - 30 * MIN],          // online (<= 30 min), not now
      ["today", NOW - 31 * MIN],           // last 24 h only
      ["edge-day", NOW - DAY],             // still last 24 h
      ["week", NOW - DAY - 1],             // 24 h to 7 days
      ["edge-week", NOW - 7 * DAY],        // still the week band
      ["old", NOW - 7 * DAY - 1],          // older: counted as an install, no band
    ]);
    const devices = [...last.keys()].map((id) => device(id, taipei)).concat(device("never", taipei));
    const { total, c, unk } = aggregateGlobe(devices, last, NOW);
    expect(total).toBe(8);
    expect(unk).toEqual({ n: 0, never: 0, d1: 0, wk: 0, on: 0, on5: 0 });
    expect(c).toEqual([["TW", "TW-TPE", "Banqiao", 25, 121.5, 8, 4, 2, 2, 1]]);
  });

  it("keeps installs with no country off the map, counted by band, and never-uploaded ones apart", () => {
    const last = new Map([["a", NOW - 2 * MIN], ["b", NOW - 3 * DAY], ["c", NOW - 20 * DAY]]);
    const { unk, c, total } = aggregateGlobe([device("a"), device("b"), device("c"), device("d"), device("e", { country: " " })], last, NOW);
    expect(total).toBe(5);
    expect(c).toEqual([]);
    expect(unk).toEqual({ n: 5, never: 2, d1: 1, wk: 1, on: 1, on5: 1 });
  });

  it("groups by country, region, city and rounded place; numeric strings become numbers; most installs first", () => {
    const last = new Map<string, number>();
    const { c } = aggregateGlobe([
      device("1", { country: "us", region_code: "US-TX", city: "Cedar Park", lat: "30.5", lon: "-97.8" }),
      device("2", { country: "KR", region_code: "KR-11", city: "Seoul", lat: 37.5, lon: 126.9 }),
      device("3", { country: "KR", region_code: "KR-11", city: "Seoul", lat: "37.5", lon: "126.9" }),
      device("4", { country: "JP", lat: 999, lon: 10 }),
    ], last, NOW);
    expect(c).toEqual([
      ["KR", "KR-11", "Seoul", 37.5, 126.9, 2, 0, 0, 0, 0],
      ["JP", null, null, null, 10, 1, 0, 0, 0, 0],
      ["US", "US-TX", "Cedar Park", 30.5, -97.8, 1, 0, 0, 0, 0],
    ]);
  });
});

describe("aggregateGlobe: one place per city", () => {
  it("merges a city whose installs got different 0.1-degree points, at their mean point (Dec 16: Seoul 3 + Seoul 2 + Seoul 1)", () => {
    const seoul = (id: string, lat: number, lon: number) => device(id, { country: "KR", region_code: "KR-11", city: "Seoul", lat, lon });
    const last = new Map([["s1", NOW - 10 * MIN]]);
    const { c } = aggregateGlobe([
      seoul("s1", 37.5, 126.9), seoul("s2", 37.5, 127.0), seoul("s3", 37.5, 127.0),
      seoul("s4", 37.6, 127.0), seoul("s5", 37.6, 127.0), seoul("s6", 37.6, 127.0),
      device("w1", { country: "US", region_code: "US-WA", city: "Seattle", lat: 47.5, lon: -122.3 }),
      device("w2", { country: "US", region_code: "US-WA", city: "Seattle", lat: "47.6", lon: "-122.3" }),
      device("x", { country: "KR", region_code: "KR-11", city: "Seoul", lat: null, lon: null }),
    ], last, NOW);
    expect(c).toEqual([
      ["KR", "KR-11", "Seoul", 37.6, 127, 7, 1, 0, 1, 0],
      ["US", "US-WA", "Seattle", 47.6, -122.3, 2, 0, 0, 0, 0],
    ]);
  });

  it("keeps the same city name in different regions or countries apart", () => {
    const { c } = aggregateGlobe([
      device("a", { country: "US", region_code: "US-OR", city: "Portland", lat: 45.5, lon: -122.7 }),
      device("b", { country: "US", region_code: "US-ME", city: "Portland", lat: 43.7, lon: -70.3 }),
    ], new Map(), NOW);
    expect(c.map((p) => p[1])).toEqual(["US-ME", "US-OR"]);
  });
});

describe("readSiteRow", () => {
  it("reads the site_live row and leaves unanswered parts null", () => {
    expect(readSiteRow({ updated_at: "2026-12-08T11:47:42.75+00:00", active_30m: 5, active_5m: null, countries: [["CN", 2], ["xx", 1], ["KR", -1]], unlocated: 0 }))
      .toEqual({ at: Date.parse("2026-12-08T11:47:42.75Z"), a30: 5, a5: null, c: [["CN", 2]], un: 0 });
  });
  it("gives null, not a zero, for no row or a row without a total", () => {
    expect(readSiteRow(undefined)).toBeNull();
    expect(readSiteRow({ updated_at: "2026-12-08T11:47:42Z", active_30m: null })).toBeNull();
    expect(readSiteRow({ updated_at: "not a time", active_30m: 3 })).toBeNull();
  });
});

describe("loadInstallGlobe", () => {
  beforeEach(() => resetInstallGlobeCache());

  function fakeSupabase(batches: { device_id: string; created_at: string }[]) {
    const calls: string[] = [];
    const request = async (path: string, params: URLSearchParams) => {
      calls.push(`${path}?${params}`);
      const offset = Number(params.get("offset") ?? 0);
      if (path.endsWith("/devices")) return offset ? [] : [device("a", taipei), device("b")];
      if (path.endsWith("/site_live")) return [{ updated_at: "2026-12-08T11:59:00Z", active_30m: 4, active_5m: 1, countries: [["TW", 4]], unlocated: 0 }];
      const since = params.get("created_at")?.replace(/^gte\./, "");
      const rows = batches.filter((row) => !since || row.created_at >= since);
      return rows.slice(offset, offset + 1000);
    };
    return { request, calls };
  }

  it("reads every batch once, then only the new ones, and keeps each device's latest upload", async () => {
    const batches = Array.from({ length: 2500 }, (_, i) => ({ device_id: "b", created_at: new Date(NOW - 10 * DAY + i * MIN).toISOString() }));
    batches.push({ device_id: "a", created_at: new Date(NOW - 2 * HOUR).toISOString() });
    const supabase = fakeSupabase(batches);
    const first = await loadInstallGlobe(NOW, supabase.request);
    expect(first.total).toBe(2);
    expect(first.c).toEqual([["TW", "TW-TPE", "Banqiao", 25, 121.5, 1, 1, 0, 0, 0]]);
    expect(first.unk).toMatchObject({ n: 1, never: 0, d1: 0, wk: 0 });
    expect(first.site).toEqual({ at: Date.parse("2026-12-08T11:59:00Z"), a30: 4, a5: 1, c: [["TW", 4]], un: 0 });
    expect(supabase.calls.filter((call) => call.includes("telemetry_batches"))).toHaveLength(4);

    batches.push({ device_id: "a", created_at: new Date(NOW + 30 * 1000).toISOString() });
    supabase.calls.length = 0;
    const next = await loadInstallGlobe(NOW + MIN, supabase.request);
    const reads = supabase.calls.filter((call) => call.includes("telemetry_batches"));
    expect(reads[0]).toContain(`created_at=gte.${encodeURIComponent(new Date(NOW - 5 * MIN).toISOString())}`);
    expect(reads).toHaveLength(2);
    expect(next.c[0].slice(5)).toEqual([1, 1, 0, 1, 1]);
  });

  it("throws when Supabase is not configured, so the route can say so", async () => {
    await expect(loadInstallGlobe(NOW, null)).rejects.toThrow("not configured");
  });

  it("shows the installs without website numbers when site_live cannot be read", async () => {
    const supabase = fakeSupabase([]);
    const request = async (path: string, params: URLSearchParams) => {
      if (path.endsWith("/site_live")) throw new Error("Supabase /rest/v1/site_live answered 404");
      return supabase.request(path, params);
    };
    const reading = await loadInstallGlobe(NOW, request);
    expect(reading.site).toBeNull();
    expect(reading.unk).toMatchObject({ n: 1, never: 1 });
  });
});
