import { describe, expect, it } from "vitest";
import {
  checkChange,
  cohortsFrom,
  compareProportions,
  compareRates,
  dayReturn,
  detectableDifference,
  lastCompleteDay,
  proportion,
  templatesFrom,
  weeksBetween,
} from "./behavior";

const row = (dims: string[], ...metrics: number[]) => ({
  dimensionValues: dims.map((value) => ({ value })),
  metricValues: metrics.map((value) => ({ value: String(value) })),
});

describe("rates and comparisons", () => {
  it("gives the textbook Wilson interval and no rate for an empty denominator", () => {
    // 5 of 10: Wilson 95% = 0.2366 to 0.7634 (Wilson 1927, the usual worked example)
    const half = proportion(5, 10);
    expect(half.rate).toBe(0.5);
    expect(half.low).toBeCloseTo(0.2366, 3);
    expect(half.high).toBeCloseTo(0.7634, 3);
    expect(proportion(0, 0)).toEqual({ count: 0, total: 0, rate: null, low: null, high: null });
  });

  it("calls a difference only past the 95% line, and refuses thin samples", () => {
    expect(compareProportions(proportion(50, 100), proportion(70, 100)).verdict).toBe("up");
    expect(compareProportions(proportion(50, 100), proportion(55, 100)).verdict).toBe("flat");
    expect(compareProportions(proportion(70, 100), proportion(50, 100)).verdict).toBe("down");
    expect(compareProportions(proportion(5, 29), proportion(25, 29)).verdict).toBe("thin");
    expect(compareRates({ count: 10, total: 100 }, { count: 40, total: 100 }).verdict).toBe("up");
    expect(compareRates({ count: 10, total: 100 }, { count: 12, total: 100 }).verdict).toBe("flat");
  });

  it("says how big a difference the volume can show", () => {
    expect(detectableDifference(29)).toBeNull();
    // 2.8 × sqrt(0.5 / 150) ≈ 16.2 points for two weeks of ~150 augment views
    expect(detectableDifference(150)).toBeCloseTo(16.2, 1);
  });
});

describe("GA4 rows to page templates", () => {
  it("groups every language of a page into one template", () => {
    const templates = templatesFrom(
      [
        row(["/augments/bees", "scroll_50"], 3),
        row(["/zh-TW/augments/bees", "scroll_50"], 2),
        row(["/zh-TW/augments/bees", "internal_link"], 4),
        row(["/ko", "scroll"], 1),
        row(["/augments/bees", "not_ours"], 9),
      ],
      [row(["/augments/bees"], 6, 120), row(["/zh-TW/augments/bees"], 4, 80), row(["/ko"], 2, 10)],
    );
    expect(templates.map((t) => t.template)).toEqual(["augment", "home"]);
    expect(templates[0]).toEqual({ template: "augment", views: 10, engagedSeconds: 20, events: { scroll_50: 5, internal_link: 4 } });
  });
});

describe("retention cohorts", () => {
  const rows = [
    row(["c2026-11-21", "0000"], 20, 20), row(["c2026-11-21", "0001"], 4, 20), row(["c2026-11-21", "0007"], 1, 20),
    row(["c2026-11-22", "0000"], 10, 10), row(["c2026-11-22", "0001"], 1, 10),
    row(["c2026-11-23", "0000"], 30, 30),
  ];

  it("pools day-N returns only over cohorts that have reached day N", () => {
    const cohorts = cohortsFrom(rows);
    expect(cohorts.map((c) => [c.start, c.size])).toEqual([["2026-11-21", 20], ["2026-11-22", 10], ["2026-11-23", 30]]);
    // last full day 11-23: the 11-23 cohort has no day 1 yet, so 5 of 30
    expect(dayReturn(cohorts, 1, "2026-11-23")).toMatchObject({ count: 5, total: 30, cohorts: 2 });
    expect(dayReturn(cohorts, 7, "2026-11-23")).toMatchObject({ count: 0, total: 0, rate: null, cohorts: 0 });
    expect(dayReturn(cohorts, 7, "2026-11-28")).toMatchObject({ count: 1, total: 20, cohorts: 1 });
  });

  it("uses whole Sunday-to-Saturday weeks only", () => {
    // 2026-11-21 is a Saturday, 11-22 a Sunday
    expect(weeksBetween("2026-11-21", "2026-11-27", 6)).toEqual([]);
    expect(weeksBetween("2026-11-21", "2026-12-08", 6)).toEqual([["2026-11-22", "2026-11-28"], ["2026-11-29", "2026-12-05"]]);
  });

  it("reads the last complete day in Taipei", () => {
    expect(lastCompleteDay(new Date("2026-11-24T15:59:00Z"))).toBe("2026-11-23");
    expect(lastCompleteDay(new Date("2026-11-24T16:01:00Z"))).toBe("2026-11-24");
  });
});

describe("change ledger check", () => {
  const change = { id: "#1", shipped: "2026-12-10", live: "2026-12-11", what: "test", template: "augment", metrics: ["scroll", "scroll_50", "engaged_seconds"] };
  const windows: [string, string][] = [];
  const request = async <T,>(_method: string, data: object): Promise<T> => {
    const ranges = (data as { requests: { dateRanges: { startDate: string; endDate: string }[] }[] }).requests[0].dateRanges[0];
    windows.push([ranges.startDate, ranges.endDate]);
    const after = ranges.startDate >= "2026-12-11";
    return { reports: [
      { rows: [row(["/augments/bees", "scroll"], after ? 70 : 50), row(["/augments/bees", "scroll_50"], after ? 80 : 60)] },
      { rows: [row(["/augments/bees"], 100, 3000)] },
    ] } as T;
  };

  it("starts the before window no earlier than the metric's first event, and skips the shipped day", async () => {
    // scroll_50 first seen 12-05: the before window is 12-05 to 12-09 for every metric
    const seen = new Map([["scroll", "2026-11-21"], ["page_view", "2026-11-21"], ["scroll_50", "2026-12-05"]]);
    const result = await checkChange(request, change, "2026-12-30", seen);
    expect(result.window).toEqual({ before: ["2026-12-05", "2026-12-09"], after: ["2026-12-11", "2026-12-24"] });
    expect(result.metrics.map((m) => [m.metric, m.verdict])).toEqual([["scroll", "up"], ["scroll_50", "up"], ["engaged_seconds", "flat"]]);
    expect(result.metrics[2].tested).toBe(false);
  });

  it("reports no before data for an event that did not exist yet, and too early before going live", async () => {
    const result = await checkChange(request, change, "2026-12-30", new Map([["scroll", "2026-11-21"], ["page_view", "2026-11-21"]]));
    expect(result.metrics.every((m) => m.verdict === "no-before")).toBe(true);
    const early = await checkChange(request, change, "2026-12-10", new Map());
    expect(early.metrics.every((m) => m.verdict === "too-early")).toBe(true);
  });
});

describe("the dashboard sections render the readings", () => {
  it("shows counts with denominators, the too-few label and the ledger verdicts", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { BehaviorSection, RetentionSection } = await import("@/app/admin/vitals/BehaviorSections");
    const behavior = renderToStaticMarkup(createElement(BehaviorSection, { reading: {
      status: "ok", start: "2026-11-21", end: "2026-11-30", detailAvailable: false,
      templates: [{ template: "augment", views: 200, engagedSeconds: 41.6, events: { scroll_50: 90, internal_link: 12 } },
        { template: "home", views: 12, engagedSeconds: 9, events: { scroll_50: 3 } }],
      augmentSections: [], augmentLinks: { to: [], section: [] },
      changes: [{ id: "#9", shipped: "2026-11-24", live: "2026-11-25", what: "x", template: "augment",
        window: { before: ["2026-11-21", "2026-11-23"], after: ["2026-11-25", "2026-11-30"] },
        metrics: [{ metric: "scroll", before: "40% (40/100)", after: "60% (60/100)", verdict: "up", tested: true }],
        days: [
          { day: "2026-11-25", n: 1, views: 12, thin: true, metrics: [{ metric: "scroll",
            day: { count: 7, total: 12, text: "58.3% · 7/12 · too few", thin: true },
            since: { count: 7, total: 12, text: "58.3% · 7/12 · too few", thin: true, verdict: "thin" } }] },
          { day: "2026-11-26", n: 2, views: 88, thin: false, metrics: [{ metric: "scroll",
            day: { count: 53, total: 88, text: "60.2% · 53/88", thin: false },
            since: { count: 60, total: 100, text: "60% (50–69) · 60/100", thin: false, verdict: "up" } }] },
        ] }],
    } }));
    expect(behavior).toContain("Day by day since 2026-11-25 · 2 of 14 days");
    expect(behavior).toContain("1 · 2026-11-25 · too few to read");
    expect(behavior).toContain("60% (50–69) · 60/100 · Higher, beyond chance (95%)");
    // the real ledger: the augment next step (#482) is live, so its suggestion is on hold, not repeated
    expect(behavior).toContain("Done, measuring.");
    expect(behavior).not.toContain("Add a next step beside");
    expect(behavior).toContain("45% (38–52) · 90/200");
    expect(behavior).toContain("25% · 3/12 · too few");
    expect(behavior).toContain("Needs the GA4 custom dimension");
    expect(behavior).toContain("Higher, beyond chance (95%)");
    expect(behavior).toContain("about 14 percentage points");
    expect(behavior).not.toMatch(/NaN|undefined/);
    const retention = renderToStaticMarkup(createElement(RetentionSection, { reading: {
      status: "ok", start: "2026-11-21", end: "2026-11-23", users: { new: 80, returning: 20 }, sessions: { new: 90, returning: 30 },
      byCountry: [{ country: "Taiwan", new: 10, returning: 5 }], byLanguage: [{ locale: "zh-TW", new: 10, returning: 5 }],
      daily: [{ start: "2026-11-21", size: 20, returned: [20, 4] }], weekly: [],
      d1: { ...proportion(4, 20), cohorts: 1 }, d7: { ...proportion(0, 0), cohorts: 0 },
    } }));
    expect(retention).toContain("No cohort is 7 days old yet");
    expect(retention).toContain("20% · 4/20 · too few");
    // no whole Sunday-to-Saturday week yet is not a failed reading
    expect(retention).toContain("No whole Sunday-to-Saturday week since 2026-11-21 yet");
    expect(retention).not.toContain("Unavailable");
    expect(retention).not.toMatch(/NaN|undefined/);
  });
});

describe("a change read day by day since it went live", () => {
  const change = { id: "#2", shipped: "2026-12-10", live: "2026-12-11", what: "test", template: "augment", metrics: ["scroll", "next_page", "engaged_seconds"] };
  const daily: Record<string, [number, number, number, number]> = {
    // views, scroll (90%), internal_link, engaged seconds
    "20261211": [100, 70, 20, 4000],
    "20261212": [10, 9, 1, 300],
    "20261213": [100, 60, 10, 3000],
  };
  const request = async <T,>(_method: string, data: object): Promise<T> => {
    const first = (data as { requests: { dimensions: { name: string }[] }[] }).requests[0];
    if (first.dimensions[0].name === "date") {
      return { reports: [
        { rows: Object.entries(daily).flatMap(([day, [, scroll, links]]) => [
          row([day, "/ko/augments/bees", "scroll"], scroll), row([day, "/augments/bees", "internal_link"], links)]) },
        { rows: Object.entries(daily).map(([day, [views, , , seconds]]) => row([day, "/augments/bees"], views, seconds)) },
      ] } as T;
    }
    return { reports: [
      { rows: [row(["/augments/bees", "scroll"], 50), row(["/augments/bees", "internal_link"], 10)] },
      { rows: [row(["/augments/bees"], 100, 3000)] },
    ] } as T;
  };
  const seen = new Map([["scroll", "2026-11-21"], ["page_view", "2026-11-21"], ["internal_link", "2026-11-21"]]);

  it("reads installer clicks as events per 100 views, including repeat clicks and localized pages", async () => {
    const read = async <T,>(_method: string, data: object): Promise<T> => {
      const { dimensions, dateRanges } = (data as { requests: { dimensions: { name: string }[]; dateRanges: { startDate: string }[] }[] }).requests[0];
      const prefix = dimensions[0].name === "date" ? ["20261211"] : [];
      return { reports: [
        { rows: [row([...prefix, "/zh-CN/overlay", "overlay_cta_click"], dateRanges[0].startDate === change.live ? 125 : 50)] },
        { rows: [row([...prefix, "/zh-CN/overlay"], 100, 1000)] },
      ] } as T;
    };
    const result = await checkChange(read, { ...change, template: "overlay", metrics: ["overlay_cta_click"] },
      change.live, new Map([["overlay_cta_click", "2026-11-21"]]));
    expect(result.metrics[0]).toMatchObject({ before: "50 per 100 views (50/100)", after: "125 per 100 views (125/100)", verdict: "up" });
    expect(result.days![0].metrics[0].since.text).toContain("125 per 100 views");
    expect(result.days![0].metrics[0].since.text).not.toMatch(/NaN|%/);
  });

  it("gives each day its count and denominator, a running total with its range, and marks thin days", async () => {
    const result = await checkChange(request, change, "2026-12-13", seen);
    expect(result.days?.map((d) => [d.day, d.n, d.views, d.thin])).toEqual([
      ["2026-12-11", 1, 100, false], ["2026-12-12", 2, 10, true], ["2026-12-13", 3, 100, false]]);
    const scroll = result.days!.map((d) => d.metrics.find((m) => m.metric === "scroll")!);
    expect(scroll[0].day).toMatchObject({ count: 70, total: 100 });
    expect(scroll[1].day.text).toContain("too few");
    // running total: 70+9+60 of 210 views, against 50 of 100 before
    expect(scroll[2].since).toMatchObject({ count: 139, total: 210, verdict: "up" });
    expect(scroll[2].since.text).toMatch(/66\.2% \(\d+–\d+\) · 139\/210/);
    const links = result.days!.map((d) => d.metrics.find((m) => m.metric === "next_page")!);
    expect(links[2].since).toMatchObject({ count: 31, total: 210 });
    const engaged = result.days![2].metrics.find((m) => m.metric === "engaged_seconds")!;
    expect(engaged.since.verdict).toBe("shown-only");
    expect(engaged.since.text).toBe("35 s (210)");
  });

  it("has no days before it goes live, and says so when the daily reading fails", async () => {
    expect((await checkChange(request, change, "2026-12-10", seen)).days).toEqual([]);
    const failing = async <T,>(method: string, data: object): Promise<T> => {
      if ((data as { requests: { dimensions: { name: string }[] }[] }).requests[0].dimensions[0].name === "date") throw new Error("quota");
      return request<T>(method, data);
    };
    const result = await checkChange(failing, change, "2026-12-13", seen);
    expect(result.days).toBeNull();
    expect(result.metrics.map((m) => m.verdict)).toEqual(["flat", "flat", "flat"]);
  });
});

describe("what to try next knows what the ledger already changed", () => {
  const reading = {
    status: "ok" as const, start: "2026-11-21", end: "2026-11-26", detailAvailable: true,
    templates: [{ template: "augment", views: 200, engagedSeconds: 40, events: { scroll_50: 40, internal_link: 12 } }],
    augmentSections: [{ key: "key-points", count: 44 }, { key: "who", count: 120 }, { key: "builds", count: 100 }, { key: "champions", count: 90 }],
    augmentLinks: { to: [], section: [] }, changes: [],
  };
  const ledger = [
    { id: "#A", shipped: "2026-11-24", live: "2026-11-25", what: "answers up", template: "augment", metrics: ["scroll"],
      addresses: ["section:key-points", "section:builds", "scroll_50"] },
    { id: "#B", shipped: "2026-11-26", live: "2026-11-27", what: "next step", template: "augment", metrics: ["next_page"], addresses: ["next_page"] },
    { id: "#C", shipped: "2026-11-26", live: "2026-11-27", what: "home", template: "home", metrics: ["next_page"], addresses: ["next_page"] },
  ];

  it("labels each suggestion done and measuring, waiting to go live, or open, and drops the advice while it is measured", async () => {
    const { nextSteps } = await import("@/app/admin/vitals/BehaviorSections");
    const steps = nextSteps(reading, ledger);
    expect(steps.map((s) => [s.key, s.status.kind])).toEqual([
      ["section:key-points", "measuring"], ["next_page", "pending"], ["scroll_50", "measuring"]]);
    expect(steps[0].status.text).toContain("#A");
    expect(steps[0].status.text).toContain("2026-11-24");
    expect(steps[0].status.text).toContain("2026-12-08");
    expect(steps[1].status.text).toContain("2026-11-27");
    expect(steps.every((s) => s.status.kind === "open" || s.action === null)).toBe(true);
    const later = nextSteps({ ...reading, end: "2026-12-20" }, ledger);
    expect(later[0].status.kind).toBe("measured");
    expect(later[0].status.text).toContain("2026-12-08");
    expect(later[0].action).not.toBeNull();
    const none = nextSteps(reading, []);
    expect(none.every((s) => s.status.kind === "open" && s.action)).toBe(true);
  });
});
