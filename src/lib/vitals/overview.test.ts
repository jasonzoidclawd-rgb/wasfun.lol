import { describe, expect, it, vi } from "vitest";
import {
  buildExecutiveOverview,
  groupTail,
  summarizeFunnelTotals,
  summarizeMarkets,
  summarizeSearch,
  summarizeSeries,
  summarizeTemplates,
  ttlCache,
} from "./overview";

describe("ttlCache", () => {
  it("deduplicates concurrent calls, caches only passing values, and supports bypass", async () => {
    let clock = 1_000;
    let calls = 0;
    const loader = vi.fn(async (key: string) => {
      calls += 1;
      return `${key}:${calls}`;
    });
    const cache = ttlCache<string, string>(60_000, loader, (v) => !v.includes("skip"), () => clock);

    const [a, b] = await Promise.all([cache.get("30"), cache.get("30")]);
    expect(a).toBe("30:1");
    expect(b).toBe("30:1");
    expect(calls).toBe(1);

    clock += 30_000;
    expect(await cache.get("30")).toBe("30:1");
    expect(calls).toBe(1);

    // Bypass forces fresh read and updates cache
    expect(await cache.get("30", true)).toBe("30:2");
    expect(calls).toBe(2);
    expect(await cache.get("30")).toBe("30:2");

    // Expired triggers reload
    clock += 61_000;
    expect(await cache.get("30")).toBe("30:3");
    expect(calls).toBe(3);

    // Rejections and shouldCache=false values are never cached
    const failing = ttlCache<string, { ok: boolean }>(
      60_000,
      async (k) => {
        if (k === "fail") throw new Error("boom");
        return { ok: false };
      },
      (v) => v.ok,
    );
    await expect(failing.get("fail")).rejects.toThrow("boom");
    await expect(failing.get("fail")).rejects.toThrow("boom");
    const r1 = await failing.get("bad");
    const r2 = await failing.get("bad");
    expect(r1).not.toBe(r2);
  });
});

describe("summarizeSeries", () => {
  it("summarizes flow metrics with total, avg, min/max, trend and skips trailing capped-0 points", () => {
    const points = Array.from({ length: 14 }, (_, i) => ({
      day: `2026-12-${String(i + 1).padStart(2, "0")}`,
      value: i < 7 ? 10 : 20,
    }));
    points.push({ day: "2026-12-15", value: 0, capped: true } as { day: string; value: number; capped?: boolean });

    const s = summarizeSeries(points, "flow");
    expect(s.count).toBe(14);
    expect(s.latest).toEqual({ day: "2026-12-14", value: 20 });
    expect(s.total).toBe(7 * 10 + 7 * 20);
    expect(s.avg).toBe(15);
    expect(s.min).toBe(10);
    expect(s.max).toBe(20);
    expect(s.periodGain).toBeNull();
    expect(s.trend).toEqual({ recentSum: 140, priorSum: 70, deltaPct: 100, windowSize: 7 });
  });

  it("summarizes cumulative metrics with period gain instead of summing snapshots", () => {
    const points = [
      { day: "2026-12-01", value: 100 },
      { day: "2026-12-02", value: 120 },
      { day: "2026-12-03", value: 145 },
    ];
    const s = summarizeSeries(points, "cumulative");
    expect(s.total).toBe(145);
    expect(s.avg).toBeNull();
    expect(s.periodGain).toBe(45);
    expect(s.trend).toBeNull();
  });

  it("returns null rollups for empty or all-capped-zero series", () => {
    const s = summarizeSeries([{ day: "2026-12-01", value: 0, capped: true }], "flow");
    expect(s.count).toBe(0);
    expect(s.latest).toBeNull();
    expect(s.total).toBeNull();
    expect(s.avg).toBeNull();
  });
});

describe("summarizeMarkets", () => {
  it("computes shares, engaged rates, remainder row and overall total cleanly", () => {
    const res = summarizeMarkets(
      [
        { code: "CN", name: "China", sessions: 400, engaged: 240 },
        { code: "KR", name: "South Korea", sessions: 300, engaged: 210 },
      ],
      1000,
      600,
    );
    expect(res.rows[0].share).toBeCloseTo(0.4);
    expect(res.rows[0].engagedRate).toBeCloseTo(0.6);
    expect(res.other).toEqual({
      label: "Other countries",
      sessions: 300,
      engaged: 150,
      share: 0.3,
      engagedRate: 0.5,
    });
    expect(res.totals).toEqual({ sessions: 1000, engaged: 600, engagedRate: 0.6 });
  });
});

describe("summarizeSearch", () => {
  it("sums clicks and impressions first on same dates, computes CTR, lag and trend", () => {
    const res = summarizeSearch({
      daily: Array.from({ length: 14 }, (_, i) => ({
        day: `2026-12-${String(i + 1).padStart(2, "0")}`,
        clicks: i < 7 ? 10 : 20,
        impressions: 1000,
      })),
      clicksSeries: [],
      impressionsSeries: [],
      bing: { day: "2026-12-10", clicks: 50, impressions: 2500 },
      days: 30,
      nowIso: "2026-12-16T00:00:00Z",
    });
    expect(res.clicks).toBe(210);
    expect(res.impressions).toBe(14000);
    expect(res.ctr).toBeCloseTo(210 / 14000);
    expect(res.lagDays).toBe(2);
    expect(res.stale).toBe(false);
    expect(res.clickTrendPct).toBeCloseTo(100);
    expect(res.bing).toEqual({ day: "2026-12-10", clicks: 50, impressions: 2500, ctr: 0.02 });
  });

  it("marks Search Console stale when latest day is more than 5 days behind and intersects series when daily absent", () => {
    const res = summarizeSearch({
      clicksSeries: [{ day: "2026-11-27", value: 12 }, { day: "2026-11-28", value: 18 }],
      impressionsSeries: [{ day: "2026-11-27", value: 600 }], // 11-28 missing -> intersect on 11-27 only
      bing: null,
      days: 30,
      nowIso: "2026-12-06T00:00:00Z",
    });
    expect(res.clicks).toBe(12);
    expect(res.impressions).toBe(600);
    expect(res.ctr).toBeCloseTo(0.02);
    expect(res.latestDay).toBe("2026-11-28");
    expect(res.lagDays).toBe(8);
    expect(res.stale).toBe(true);
  });
});

describe("summarizeTemplates", () => {
  it("splits primary vs low-volume templates and computes weighted engaged time and site totals", () => {
    const res = summarizeTemplates([
      { template: "augment", views: 100, engagedSeconds: 20, events: { internal_link: 25, click: 3 } },
      { template: "home", views: 10, engagedSeconds: 50, events: { internal_link: 5, locale_switch: 2 } },
    ]);
    expect(res.primary).toHaveLength(1);
    expect(res.lowVolume).toHaveLength(1);
    expect(res.totals.views).toBe(110);
    expect(res.totals.engagedSeconds).toBeCloseTo((100 * 20 + 10 * 50) / 110);
    expect(res.totals.internalLinks).toBe(30);
    expect(res.totals.internalLinksPer100).toBeCloseTo((30 / 110) * 100);
    expect(res.totals.languageSwitches).toBe(2);
    expect(res.shareByTemplate.augment).toBeCloseTo(100 / 110);
  });
});

describe("summarizeFunnelTotals", () => {
  it("sums additive columns, keeps null columns null, and never adds non-additive clickUsers", () => {
    const totals = summarizeFunnelTotals([
      { code: "CN", clickEvents: 32, clickUsers: 23, siteInstallers: null, siteUpdates: null, siteChecks: null, devices: 10 },
      { code: "KR", clickEvents: 8, clickUsers: 7, siteInstallers: null, siteUpdates: null, siteChecks: null, devices: 5 },
    ]);
    expect(totals).toEqual({
      clickEvents: 40,
      clickUsers: null,
      siteInstallers: null,
      siteUpdates: null,
      siteChecks: null,
      devices: 15,
      edgeServed: null,
      edgeStopped: null,
    });
  });
});

describe("groupTail", () => {
  it("keeps leading rows down to minShare within min/max bounds and sums tail cleanly", () => {
    const items = [
      { key: "26.23", games: 900 },
      { key: "26.22", games: 80 },
      { key: "26.21", games: 15 },
      { key: "26.20", games: 3 },
      { key: "26.19", games: 2 },
    ];
    const g = groupTail(items, (x) => x.games, { minVisible: 2, maxVisible: 4, minShare: 0.005, total: 1000 });
    expect(g.visible.map((x) => x.key)).toEqual(["26.23", "26.22", "26.21"]);
    expect(g.rest.map((x) => x.key)).toEqual(["26.20", "26.19"]);
    expect(g.restTotal).toBe(5);
  });
});

describe("buildExecutiveOverview", () => {
  it("produces 5 KPI cards and marks stale search, AdSense review warning, and pipeline drift alerts", () => {
    const search = summarizeSearch({
      daily: [{ day: "2026-11-27", clicks: 10, impressions: 500 }],
      clicksSeries: [],
      impressionsSeries: [],
      bing: null,
      days: 30,
      nowIso: "2026-12-06T00:00:00Z",
    });
    const overview = buildExecutiveOverview({
      days: 30,
      nowIso: "2026-12-06T00:00:00Z",
      googleAnalytics: {
        status: "ok",
        activeUsers: 3,
        sessionTotal: 1000,
        engagedTotal: 600,
        sessions: [{ day: "2026-12-05", value: 120 }],
        markets: [{ code: "CN", name: "China", sessions: 400, engaged: 240 }],
      },
      demographics: {
        status: "ok",
        start: "2026-11-21",
        end: "2026-12-05",
        source: "GA4",
        items: [{ dimension: "newVsReturning", label: "New", status: "ok", total: 1500, unknown: 0, rows: [] }],
      },
      search,
      bingStatus: "error",
      historyLatest: null,
      activity: {
        at: "2026-12-06T00:00:00Z",
        heavyAt: "2026-12-06T00:00:00Z",
        heavySource: "bigquery",
        accounts: 25,
        newAccounts: 2,
        signedIn: 5,
        anonymous: 112,
        linked: 3,
        newAnonymous: 8,
        newLinked: 1,
        games24h: 9500,
        games7d: 50300,
        uploaders: 63,
        uploaders24h: 32,
        gradedGames: 725,
        gradedDevices: 50,
        repeatDevices: 43,
      },
      installerTotal: 331,
      updatesTotal: 1508,
      overlayData: {
        status: "ok",
        at: "2026-12-06T00:00:00Z",
        source: "bigquery",
        games: 96755,
        bySource: { ownedHistory: 3707, snowball: 93048 },
        screenGames: 1640,
        byPatch: [],
        days: [],
        participants: 967560,
        fields: [],
        rounds: { total: 6625, selected: 5651, graded: 5869 },
        batches: { processed: 17040, stored: 0, quarantined: 0 },
        uploaders: 105,
        versions: [],
      },
      revenue: {
        adsense: { status: "ok", value: "USD 1.50", usd: 1.5 },
        adsenseSite: { status: "ok", state: "NEEDS_ATTENTION", checkedAt: "2026-12-06T00:00:00Z" },
        stripe: { status: "not-connected" },
        paddle: { status: "not-connected" },
      },
      yieldNow: { filled: 80, unfilled: 20, fillRate: 0.8, viewable: 60, houseClicks: 2, views: 1000, pageRpm: 1.5 },
      pipeline: { overall: "degraded", generated_at: "2026-12-06T00:00:00Z", structural: { patch: "26.24" }, statistics: { patch: "26.23" }, degraded_lanes: ["aramkit"] },
      contentDrift: { driftedCount: 2, items: [] },
      hiddenGuides: ["a"],
      deployment: ["abcdef1234567890", "20261206", "mac-mini"],
      adsConfigured: true,
      checkout: false,
    });
    expect(overview.cards.map((c) => c.id)).toEqual(["visitors", "search", "overlay", "monetization", "health"]);
    expect(overview.sectionAlerts.search).toBe("warn");
    expect(overview.sectionAlerts.revenue).toBe("error");
    expect(overview.sectionAlerts.health).toBe("error");
    expect(overview.cards.find((c) => c.id === "visitors")?.progress?.pct).toBe(30);
  });
});
