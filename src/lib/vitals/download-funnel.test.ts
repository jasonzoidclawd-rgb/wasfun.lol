import { describe, expect, it } from "vitest";
import { countDevices, countSiteDownloads, gaClicksByCountry, mergeFunnel } from "./download-funnel";

describe("download funnel by country", () => {
  it("keeps a country a source did not report as a gap (null), never a zero", () => {
    const rows = mergeFunnel({
      clicks: new Map([["CN", { events: 32, users: 23 }], ["US", { events: 10, users: 9 }]]),
      site: new Map([["US", { installer: 4, update: 2, manifest: 50 }]]),
      devices: new Map([["KR", 12], ["US", 7]]),
    });
    const cn = rows.find((row) => row.code === "CN")!;
    expect(cn).toEqual({ code: "CN", clickEvents: 32, clickUsers: 23, siteInstallers: null, siteUpdates: null, siteChecks: null, devices: null });
    const kr = rows.find((row) => row.code === "KR")!;
    expect(kr.clickEvents).toBeNull();
    expect(kr.devices).toBe(12);
    expect(rows.find((row) => row.code === "US")).toMatchObject({ clickEvents: 10, siteInstallers: 4, siteUpdates: 2, siteChecks: 50, devices: 7 });
  });

  it("returns every column null for a source that did not answer", () => {
    const rows = mergeFunnel({ clicks: null, site: null, devices: new Map([["TW", 3]]) });
    expect(rows).toEqual([{ code: "TW", clickEvents: null, clickUsers: null, siteInstallers: null, siteUpdates: null, siteChecks: null, devices: 3 }]);
  });

  it("orders by clicks, then installs, then devices", () => {
    const rows = mergeFunnel({
      clicks: new Map([["DE", { events: 2, users: 2 }], ["CN", { events: 32, users: 23 }]]),
      site: new Map([["JP", { installer: 5, update: 0, manifest: 0 }]]),
      devices: new Map([["KR", 40]]),
    });
    expect(rows.map((row) => row.code)).toEqual(["CN", "DE", "JP", "KR"]);
  });

  it("reads GA4 rows by country id and drops rows without a country", () => {
    const clicks = gaClicksByCountry({ rows: [
      { dimensionValues: [{ value: "CN" }], metricValues: [{ value: "32" }, { value: "23" }] },
      { dimensionValues: [{ value: "(not set)" }], metricValues: [{ value: "4" }, { value: "4" }] },
      { dimensionValues: [{ value: "US" }], metricValues: [{ value: "x" }, { value: "1" }] },
    ] });
    expect([...clicks.entries()]).toEqual([["CN", { events: 32, users: 23 }]]);
  });

  it("adds counter rows per country and kind; XX stays its own row", () => {
    const site = countSiteDownloads([
      { country: "CN", kind: "installer", n: 3 },
      { country: "CN", kind: "installer", n: 2 },
      { country: "CN", kind: "manifest", n: 9 },
      { country: "XX", kind: "update", n: 1 },
    ]);
    expect(site.get("CN")).toEqual({ installer: 5, update: 0, manifest: 9 });
    expect(site.get("XX")).toEqual({ installer: 0, update: 1, manifest: 0 });
  });

  it("counts devices per country and keeps the ones without a country apart", () => {
    const { byCountry, unlocated } = countDevices([{ country: "kr" }, { country: "KR" }, { country: null }, { country: " " }]);
    expect(byCountry.get("KR")).toBe(2);
    expect(unlocated).toBe(2);
  });
});
