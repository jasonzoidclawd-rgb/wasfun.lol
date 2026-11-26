import { describe, expect, it } from "vitest";
import { demographicsFrom, DEMOGRAPHIC_DIMENSIONS } from "./demographics";

const report = (rows: [string, number][]) => ({ rows: rows.map(([value, users]) => ({ dimensionValues: [{ value }], metricValues: [{ value: String(users) }] })) });

describe("who the visitors are (GA4 demographics)", () => {
  it("asks GA4 for each dimension by users", () => {
    expect(DEMOGRAPHIC_DIMENSIONS.map((d) => d.dimension)).toEqual([
      "language", "deviceCategory", "operatingSystem", "browser", "newVsReturning", "userAgeBracket", "userGender", "brandingInterest",
    ]);
  });

  it("keeps each breakdown with its total and the users GA4 could not place", () => {
    const reading = demographicsFrom(DEMOGRAPHIC_DIMENSIONS.map((d) => d.dimension === "language"
      ? report([["Chinese", 60], ["English", 40], ["(not set)", 2]])
      : report([])));
    const language = reading.find((r) => r.dimension === "language")!;
    expect(language).toMatchObject({ status: "ok", total: 102, unknown: 2 });
    expect(language.status === "ok" && language.rows).toEqual([{ key: "Chinese", users: 60 }, { key: "English", users: 40 }]);
  });

  it("reports a named gap, never a zero, when GA4 places nobody (age, gender, interests without Google signals)", () => {
    const reading = demographicsFrom(DEMOGRAPHIC_DIMENSIONS.map((d) => d.dimension === "userAgeBracket" ? report([["unknown", 150]]) : report([])));
    const age = reading.find((r) => r.dimension === "userAgeBracket")!;
    expect(age.status).toBe("gap");
    expect(age.status === "gap" && age.why).toMatch(/Google signals/);
    expect(reading.find((r) => r.dimension === "browser")!.status).toBe("gap");
  });

  it("marks a report GA4 refused as unavailable", () => {
    const reading = demographicsFrom(DEMOGRAPHIC_DIMENSIONS.map(() => undefined));
    expect(reading.every((r) => r.status === "unavailable")).toBe(true);
  });
});
