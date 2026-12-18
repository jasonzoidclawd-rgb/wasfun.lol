import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartCard } from "./ChartCard";
import { MarketsTable } from "./MarketsTable";
import { SearchLoopSection } from "./SearchLoopSection";
import { VitalsNav } from "./VitalsNav";
import { ChannelsSection, OperationsPanels } from "./ChannelsSection";
import type { ChannelsReading } from "@/lib/vitals/channels";

describe("ChartCard", () => {
  it("renders flow totals, average, and trend pill, and avoids averaging cumulative series", () => {
    const flowPoints = Array.from({ length: 14 }, (_, i) => ({
      day: `2026-12-${String(i + 1).padStart(2, "0")}`,
      value: i < 7 ? 10 : 20,
    }));
    const flowHtml = renderToStaticMarkup(
      createElement(ChartCard, { title: "GA4 daily sessions", note: "Note", points: flowPoints, accent: "jade" }),
    );
    expect(flowHtml).toContain("Total 210");
    expect(flowHtml).toContain("Avg/d 15");
    expect(flowHtml).toContain("+100% vs prior 7d");
    expect(flowHtml).toContain("14 snapshots (newest first)");

    const cumHtml = renderToStaticMarkup(
      createElement(ChartCard, {
        title: "Installer downloads",
        note: "Cumulative",
        points: [
          { day: "2026-12-01", value: 100 },
          { day: "2026-12-02", value: 145 },
        ],
        accent: "jade",
        mode: "cumulative",
      }),
    );
    expect(cumHtml).toContain("+45 in 2d");
    expect(cumHtml).not.toContain("Avg/d");
  });
});

describe("MarketsTable", () => {
  it("renders market rows, engaged %, Other countries remainder, and Total row", () => {
    const html = renderToStaticMarkup(
      createElement(MarketsTable, {
        markets: [
          { code: "CN", name: "China", sessions: 400, engaged: 240 },
          { code: "KR", name: "South Korea", sessions: 300, engaged: 210 },
        ],
        sessionTotal: 1000,
        engagedTotal: 600,
        selectedCountry: "KR",
        days: "30",
        basePath: "/admin/vitals",
        labels: {
          title: "GA4 sessions by country or territory",
          note: "Top 30 countries",
          country: "Country or territory",
          sessions: "Sessions",
          share: "Share of sessions",
          engaged: "Engaged sessions",
        },
      }),
    );
    expect(html).toContain("China");
    expect(html).toContain("40.0%");
    expect(html).toContain("60.0%");
    expect(html).toContain("Other countries");
    expect(html).toContain("Total (2 top + remainder)");
    expect(html).toContain("1,000");
    expect(html).toContain('aria-current="true"');
  });
});

describe("SearchLoopSection & VitalsNav", () => {
  it("renders interactive gap filters and search check badges", () => {
    const html = renderToStaticMarkup(
      createElement(SearchLoopSection, {
        reading: {
          status: "ok",
          throughDay: "2026-12-10",
          opportunities: [
            {
              slug: "jeweled-gauntlet",
              locale: "en",
              path: "/augments/jeweled-gauntlet",
              impressions: 743,
              clicks: 2,
              ctrPct: 0.3,
              position: 9,
              hasKeyPoints: true,
              hasInteractions: false,
              gaps: ["missing-interactions", "rank-5-12-low-ctr"],
              topQueries: [{ query: "jeweled gauntlet", impressions: 200, clicks: 1, position: 8.5 }],
            },
          ],
          searchChanges: [
            {
              changeKey: "en augment build title",
              shipped: "2026-12-04",
              live: "2026-12-05",
              what: "Lead with build",
              window: null,
              before: "1% (10/1000)",
              after: "2% (20/1000)",
              verdict: "up",
            },
          ],
        },
      }),
    );
    expect(html).toContain("All (1)");
    expect(html).toContain("Missing interactions (1)");
    expect(html).toContain("Pos 5–12 low CTR (1)");
    expect(html).toContain("Higher CTR, beyond chance (95%)");
  });

  it("renders sticky navigation alert indicators and quick range pills", () => {
    const html = renderToStaticMarkup(
      createElement(VitalsNav, {
        groups: [
          {
            label: "Website",
            items: [
              { id: "traffic", label: "Traffic" },
              { id: "search", label: "Search", alert: "warn" },
            ],
          },
          {
            label: "Business",
            items: [{ id: "health", label: "Data health", alert: "error" }],
          },
        ],
        days: "30",
        country: "CN",
        label: "Dashboard sections",
        rangeLabel: "Date range",
        dayLabels: { "7": "7 days", "30": "30 days", "90": "90 days" },
      }),
    );
    expect(html).toContain('data-alert="warn"');
    expect(html).toContain('data-alert="error"');
    expect(html).toContain("?range=7&amp;country=CN");
    expect(html).toContain('aria-current="page"');
  });
});

describe("ChannelsSection & OperationsPanels separation", () => {
  const reading: ChannelsReading = {
    file: {
      generated_at: "2026-12-06T12:00:00Z",
      sources: {
        discord: { at: "2026-12-06T12:00:00Z", guild: "WASFUN", members: 12, online: 2 },
        lead: {
          at: "2026-12-06T12:00:00Z",
          issue: 471,
          runs: [{ run: "20261206T0950Z", at: "2026-12-06T09:50:00Z", url: "https://example.com/1", cost_usd: 1.39, billed: true, auth: "api", exit: 0, turns: 8, minutes: 3, reported: true }],
        },
        "youtube-en": {
          at: "2026-12-06T12:00:00Z",
          handle: "@wasfunlol_en",
          channel_id: "UC1",
          videos: 2,
          subscribers: 1,
          entries: [{ id: "v1", title: "Short 1", published: "2026-12-03T10:00:00Z", views: 500, likes: 12 }],
        },
      },
      errors: {},
      history: [],
    },
    traffic: { status: "ok", start: "2026-11-21", end: "2026-12-06", clicks: { donate: 8 }, arrivals: {} },
    donate: { on: true, host: "ko-fi.com" },
  };

  it("keeps Project lead & Donate button out of Channels and inside OperationsPanels", () => {
    const chHtml = renderToStaticMarkup(createElement(ChannelsSection, { reading, days: 30 }));
    expect(chHtml).toContain("Shorts and videos (paused) · 1 videos · 500 views · 12 likes");
    expect(chHtml).not.toContain("Project lead (Mac mini)");
    expect(chHtml).not.toContain("Donate button");

    const opHtml = renderToStaticMarkup(createElement(OperationsPanels, { reading, days: 30 }));
    expect(opHtml).toContain("Project lead (Mac mini)");
    expect(opHtml).toContain("Donate button");
    expect(opHtml).toContain("Monthly AI budget spend");
  });
});
