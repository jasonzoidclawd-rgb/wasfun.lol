import { afterEach, describe, expect, it, vi } from "vitest";
import { loadRevenue } from "./revenue";

// The shapes follow AdSense Management API v2 reports:generate; no real
// report has been read yet (the OAuth secret is not set), so this is unverified.
function report(cells: Record<string, string>) {
  const names = Object.keys(cells);
  return { headers: names.map((name) => ({ name })), totals: { cells: names.map((name) => ({ value: cells[name] })) } };
}

function stubAdsense(body: unknown, sites?: (url: URL) => Response) {
  vi.stubEnv("NEXT_PUBLIC_ADSENSE_CLIENT", "ca-pub-1234567890123456");
  vi.stubEnv("WASFUN_ADSENSE_OAUTH_JSON", JSON.stringify({ client_id: "c", client_secret: "s", refresh_token: "r" }));
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(String(url));
    if (String(url).startsWith("https://oauth2.googleapis.com/")) return Response.json({ access_token: "t" });
    if (sites && new URL(url).pathname.endsWith("/sites")) return sites(new URL(url));
    return Response.json(body);
  }));
  return calls;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("AdSense reading", () => {
  it.each(["REQUIRES_REVIEW", "GETTING_READY", "READY", "NEEDS_ATTENTION"])("reports only the exact domain's %s state even without earnings", async (state) => {
    const calls = stubAdsense({}, (url) => url.searchParams.get("pageToken") === "next&more"
      ? Response.json({ sites: [{ domain: "wasfun.lol", state }] })
      : Response.json({ sites: [{ domain: "test.wasfun.lol", state: "READY" }], nextPageToken: "next&more" }));
    const result = await loadRevenue();
    expect(result.adsenseSite).toEqual({ status: "ok", state, checkedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) });
    expect(result.adsense.status).toBe("unavailable");
    expect(calls.filter((url) => url.includes("oauth2.googleapis.com"))).toHaveLength(1);
    expect(calls.filter((url) => url.startsWith("https://adsense.googleapis.com/v2/accounts/pub-1234567890123456/sites"))).toHaveLength(2);
    expect(JSON.stringify(result)).not.toContain("test.wasfun.lol");
  });

  it("keeps the report when the site is missing, unknown, forbidden, unreachable or never finishes paging", async () => {
    for (const sites of [
      () => Response.json({ sites: [{ domain: "www.wasfun.lol", state: "READY" }] }),
      () => Response.json({ sites: [{ domain: "wasfun.lol", state: "STATE_UNSPECIFIED" }] }),
      () => new Response(null, { status: 403 }),
      () => { throw new Error("unreachable"); },
      () => Response.json({ nextPageToken: "another-page" }),
    ]) {
      const calls = stubAdsense(report({ ESTIMATED_EARNINGS: "0" }), sites);
      const result = await loadRevenue(7);
      expect(result.adsenseSite).toEqual({ status: "unavailable" });
      expect(result.adsense).toMatchObject({ status: "ok", usd: 0 });
      expect(calls.length).toBeLessThan(10);
    }
  });

  it("keeps both readings unavailable on invalid reporting credentials", async () => {
    vi.stubEnv("NEXT_PUBLIC_ADSENSE_CLIENT", "ca-pub-1234567890123456");
    vi.stubEnv("WASFUN_ADSENSE_OAUTH_JSON", "{");
    expect(await loadRevenue(7)).toMatchObject({ adsenseSite: { status: "unavailable" }, adsense: { status: "unavailable" } });
  });

  it("asks for requests, matched requests and impressions with the earnings, so zero earnings can be told apart from no ads asked for", async () => {
    const calls = stubAdsense(report({ ESTIMATED_EARNINGS: "1.23", AD_REQUESTS: "400", MATCHED_AD_REQUESTS: "0", IMPRESSIONS: "0" }));
    const { adsense } = await loadRevenue(30);
    const query = new URL(calls.find((url) => url.includes("reports:generate"))!).searchParams;
    expect(query.getAll("metrics")).toEqual(["ESTIMATED_EARNINGS", "AD_REQUESTS", "MATCHED_AD_REQUESTS", "IMPRESSIONS"]);
    expect(adsense).toEqual({ status: "ok", value: "USD\u00a01.23", usd: 1.23, adRequests: 400, matchedAdRequests: 0, impressions: 0 });
  });

  it("reads the cells by header name and leaves out a count the report did not carry, never writing it as 0", async () => {
    stubAdsense(report({ IMPRESSIONS: "12", ESTIMATED_EARNINGS: "0.5" }));
    const { adsense } = await loadRevenue(7);
    expect(adsense).toEqual({ status: "ok", value: "USD\u00a00.50", usd: 0.5, impressions: 12 });
  });

  it("is unavailable when the earnings cell is missing", async () => {
    stubAdsense(report({ AD_REQUESTS: "3" }));
    expect((await loadRevenue(7)).adsense).toEqual({ status: "unavailable" });
  });

  it("is not connected without the OAuth secret", async () => {
    vi.stubEnv("NEXT_PUBLIC_ADSENSE_CLIENT", "ca-pub-1234567890123456");
    vi.stubEnv("WASFUN_ADSENSE_OAUTH_JSON", "");
    expect((await loadRevenue(7)).adsense).toEqual({ status: "not-connected" });
    expect((await loadRevenue(7)).adsenseSite).toEqual({ status: "not-connected" });
  });
});
