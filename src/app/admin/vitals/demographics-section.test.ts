import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { DemographicsSection } from "./DemographicsSection";
import { demographicsFrom, DEMOGRAPHIC_DIMENSIONS } from "@/lib/vitals/demographics";

const report = (rows: [string, number][]) => ({ rows: rows.map(([value, users]) => ({ dimensionValues: [{ value }], metricValues: [{ value: String(users) }] })) });

describe("Demographics section", () => {
  it("shows what GA4 placed, with sample labels, and names every gap instead of a zero", () => {
    const items = demographicsFrom(DEMOGRAPHIC_DIMENSIONS.map((d) =>
      d.dimension === "deviceCategory" ? report([["desktop", 120], ["mobile", 23]])
        : d.dimension === "language" ? report([["Korean", 12], ["(not set)", 3]])
          : d.dimension === "userAgeBracket" ? report([["unknown", 140]]) : report([])));
    const html = renderToStaticMarkup(createElement(DemographicsSection, {
      reading: { status: "ok", start: "2026-10-28", end: "2026-11-26", source: "GA4 Data API, activeUsers", items },
    }));
    expect(html).toContain("desktop");
    expect(html).toContain("84% (77–89)");
    expect(html).toContain("too few");
    expect(html).toContain("Not placed by GA4");
    expect(html).toMatch(/Age, Gender, Interests: GA4 places nobody here: age, gender and interests need Google signals/);
    expect(html).toContain("YouTube Analytics API");
    expect(html).not.toMatch(/>0%</);
  });
});
