import { describe, expect, it } from "vitest";
import { summarize } from "./summary";
import type { Demographic } from "./demographics";

const visitors = (users: number): Demographic => ({ dimension: "newVsReturning", label: "New or returning", status: "ok", total: users, unknown: 0, rows: [{ key: "new", users: users - 10 }, { key: "returning", users: 10 }] });

describe("vitals summary (the five lines on top, for Jason and for Claude)", () => {
  const lines = summarize({
    demographics: { status: "ok", start: "2026-10-28", end: "2026-11-26", source: "GA4 Data API, activeUsers", items: [visitors(180)] },
    googleClicks: [{ day: "2026-11-24", value: 5 }, { day: "2026-11-25", value: 8 }],
    behavior: {
      status: "ok", start: "2026-10-28", end: "2026-11-26", detailAvailable: true, augmentSections: [], augmentLinks: { to: [], section: [] },
      templates: [{ template: "augment", views: 72, engagedSeconds: 720, events: { internal_link: 6 } }],
      changes: [{ id: "augment next step", shipped: "2026-11-26", live: "2026-11-27", what: "x", template: "augment", window: null,
        metrics: [{ metric: "next_page", before: "—", after: "—", verdict: "too-early" }], days: [] }],
    },
  });

  it("puts visitors against the 10,000-a-month goal, counting only days GA4 has data for", () => {
    const line = lines.find((l) => l.topic === "visitors")!;
    // 2026-11-21 to 2026-11-26 = 6 days of data: 30/day, 900 per 30 days, 9% of the goal
    expect(line.text).toContain("180");
    expect(line.text).toContain("900");
    expect(line.text).toContain("9%");
    expect(line.source).toMatch(/GA4/);
  });

  it("gives the latest search day, the augment funnel and the latest change, each with its source", () => {
    expect(lines.find((l) => l.topic === "search")!.text).toContain("2026-11-25");
    expect(lines.find((l) => l.topic === "augment")!.text).toContain("8.3");
    expect(lines.find((l) => l.topic === "change")!.text).toContain("augment next step");
    for (const line of lines) expect(line.source.length).toBeGreaterThan(0);
  });

  it("says a reading is missing rather than showing a zero", () => {
    const empty = summarize({ demographics: { status: "unavailable" }, googleClicks: [], behavior: { status: "unavailable" } });
    expect(empty.map((l) => l.text).join(" ")).not.toMatch(/\b0\b/);
    expect(empty.find((l) => l.topic === "visitors")!.text).toContain("讀不到");
  });

  it("flags structural vs stats patch lag in alerts", () => {
    const lagged = summarize({
      demographics: { status: "unavailable" },
      googleClicks: [{ day: "2026-12-03", value: 10 }],
      behavior: { status: "unavailable" },
      health: { now: "2026-12-05T00:00:00Z", livePatch: "26.24", statsPatch: "26.23" },
    });
    expect(lagged.find((l) => l.topic === "alerts")?.text).toContain("26.24");
    expect(lagged.find((l) => l.topic === "alerts")?.text).toContain("26.23");
  });
});
