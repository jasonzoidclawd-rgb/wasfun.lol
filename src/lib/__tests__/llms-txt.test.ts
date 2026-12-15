import { afterEach, describe, expect, test, vi } from "vitest";
import { GET } from "@/app/llms.txt/route";
import { readPatchClocks } from "@/lib/data/clocks";
import { sitemapEntries } from "@/lib/sitemap/entries";
import { buildLlmsTxt, MODE_NAMES } from "@/lib/seo/llms-txt";
import { localizedUrl } from "@/lib/site";

vi.mock("next-intl/server", () => ({ getTranslations: async () => () => "Riot disclaimer." }));
vi.mock("@/lib/data/clocks", () => ({ readPatchClocks: vi.fn(async () => ({})) }));
afterEach(() => { vi.unstubAllEnvs(); });

const input = {
  patch: "26.20",
  refreshedAt: "2026-10-18T13:58:01.081680+00:00",
  statsProvider: "ARAMKit (https://aramkit.com)",
  champions: [
    { slug: "zed", name: "Zed" },
    { slug: "ahri", name: "Ahri", includePlan: true },
  ],
  augments: [{ slug: "tank-engine", name: "Tank Engine" }],
  riotDisclaimer: "wasfun.lol isn't endorsed by Riot Games.",
};

describe("llms.txt", () => {
  const text = buildLlmsTxt(input);

  test("follows the llmstxt.org shape: H1, summary quote, link sections", () => {
    expect(text.startsWith("# wasfun.lol\n\n> ")).toBe(true);
    expect(text).toContain("## Main pages");
    expect(text).toContain("## Optional");
    expect(text).not.toContain("each champion's own augment win rates at each pick");
    expect(text).toContain("League of Legends Wiki");
    expect(text).toContain(`- [Augment tier lists](${localizedUrl("/tier-list")})`);
    expect(text).not.toContain("/method");
  });

  test("lists champions alphabetically and links a Plan only when eligible", () => {
    expect(text.indexOf("[Ahri]")).toBeLessThan(text.indexOf("[Zed]"));
    expect(text).toContain(localizedUrl("/champions/ahri/plan"));
    expect(text).not.toContain(localizedUrl("/champions/zed/plan"));
    expect(text).not.toContain("lists every augment");
    expect(text).toContain(`[Tank Engine](${localizedUrl("/augments/tank-engine")})`);
  });

  test("names the patch, the source, the refresh date and Riot's name for the mode per language", () => {
    expect(text).toContain("Current game patch: 26.20.");
    expect(text).toContain("ARAMKit (https://aramkit.com)");
    expect(text).toContain("Statistics feed retrieved: 2026-10-18.");
    expect(text).not.toContain("Statistics observed:");
    for (const name of Object.values(MODE_NAMES)) expect(text).toContain(name);
    expect(text).toContain("isn't endorsed by Riot Games");
  });

  test("carries no statistics: no percentages or rates", () => {
    expect(text).not.toMatch(/\d+(\.\d+)?\s?%/);
  });

  test("reports the game patch separately from an older statistics patch", async () => {
    vi.mocked(readPatchClocks).mockResolvedValueOnce({
      structuralPatch: "27.02", statisticsPatch: "27.01", statisticsObservedAt: "2027-01-15T09:40:00Z",
      aligned: false, structuralUnproven: false, degraded: false, degradedLanes: [],
    });
    const body = await (await GET()).text();
    expect(body).toContain("Current game patch: 27.02.");
    expect(body).toContain("Statistics patch: 27.01.");
    expect(body).toContain("2027-01-15");
    expect(await (await GET()).text()).not.toContain("Current game patch:");
  });

  test.each(["on", "off"])("directs readers to indexable pages with downloads %s", async (flag) => {
    vi.stubEnv("NEXT_PUBLIC_WASFUN_OVERLAY_DOWNLOAD", flag);
    const body = await (await GET()).text();
    const urls = new Set((await sitemapEntries()).map((entry) => entry.url));
    const links = [...body.matchAll(/https:\/\/wasfun\.lol\/[^\s)]+/g)].map(([url]) => url);
    expect(links).toContain(localizedUrl("/guides"));
    expect(links.some((url) => url.includes("/guides/"))).toBe(true);
    expect(links.includes(localizedUrl("/overlay"))).toBe(flag === "on");
    expect(links.filter((url) => !urls.has(url))).toEqual([]);
    const champions = links.filter((url) => url.includes("/champions/") && !url.endsWith("/plan"));
    expect(champions.length).toBeGreaterThan(100);
    expect(links.filter((url) => url.includes("/augments/")).length).toBeGreaterThan(10);
    expect(body).not.toContain("Every page exists in 13 languages");
    expect(body).toContain("Translation coverage varies by guide");
  });
});
