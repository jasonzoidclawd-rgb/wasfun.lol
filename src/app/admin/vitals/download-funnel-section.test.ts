import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { DownloadFunnelSection } from "./DownloadFunnelSection";

const base = { start: "2026-11-18", end: "2026-12-16", unlocatedDevices: 78 } as const;

describe("Downloads by country section", () => {
  it("shows each source's count per country, gaps as a dash, and names lanes that are not connected", () => {
    const html = renderToStaticMarkup(createElement(DownloadFunnelSection, {
      githubInstallers: 309,
      funnel: { ...base, clicks: "ok", site: "empty", devices: "ok", edge: "not-connected", rows: [
        { code: "CN", clickEvents: 32, clickUsers: 23, siteInstallers: null, siteUpdates: null, siteChecks: null, devices: null },
        { code: "KR", clickEvents: null, clickUsers: null, siteInstallers: null, siteUpdates: null, siteChecks: null, devices: 12 },
      ] },
    }));
    expect(html).toContain("China");
    expect(html).toContain("<td>32</td><td>23</td><td>—</td>");
    expect(html).toContain("South Korea");
    expect(html).toContain("309");
    expect(html).toContain("78");
    expect(html).toContain("Website downloads: no rows yet");
    expect(html).toMatch(/Cloudflare requests by country \(needs a Zone Analytics read token/);
    expect(html).not.toContain("Cloudflare served");
    expect(html).not.toMatch(/<td>0<\/td>/);
  });

  it("adds the Cloudflare columns once that lane answers", () => {
    const html = renderToStaticMarkup(createElement(DownloadFunnelSection, {
      githubInstallers: null,
      funnel: { ...base, clicks: "unavailable", site: "ok", devices: "ok", edge: "ok", rows: [
        { code: "HK", clickEvents: null, clickUsers: null, siteInstallers: 1, siteUpdates: 0, siteChecks: 4, devices: 2, edgeServed: 6000, edgeStopped: 900 },
      ] },
    }));
    expect(html).toContain("Cloudflare stopped");
    expect(html).toContain("<td>6,000</td><td>900</td>");
    expect(html).toContain("Download clicks (GA4): did not answer");
  });
});
