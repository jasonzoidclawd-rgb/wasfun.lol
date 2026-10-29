import { describe, expect, test } from "vitest";
import { buildLlmsTxt, MODE_NAMES } from "@/lib/seo/llms-txt";
import { localizedUrl } from "@/lib/site";

const input = {
  patch: "26.20",
  refreshedAt: "2026-10-18T13:58:01.081680+00:00",
  statsProvider: "ARAMKit (https://aramkit.com)",
  champions: [
    { slug: "zed", name: "Zed" },
    { slug: "ahri", name: "Ahri" },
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
    expect(text).toContain(`- [Augment tier lists](${localizedUrl("/tier-list")})`);
    expect(text).not.toContain("/method");
  });

  test("lists champions alphabetically with their plan pages, and live augments", () => {
    expect(text.indexOf("[Ahri]")).toBeLessThan(text.indexOf("[Zed]"));
    expect(text).toContain(`plan: ${localizedUrl("/champions/ahri/plan")}`);
    expect(text).toContain(`[Tank Engine](${localizedUrl("/augments/tank-engine")})`);
  });

  test("names the patch, the source, the refresh date and Riot's name for the mode per language", () => {
    expect(text).toContain("Current game patch: 26.20.");
    expect(text).toContain("ARAMKit (https://aramkit.com)");
    expect(text).toContain("Data last refreshed: 2026-10-18.");
    for (const name of Object.values(MODE_NAMES)) expect(text).toContain(name);
    expect(text).toContain("isn't endorsed by Riot Games");
  });

  test("carries no statistics: no percentages or rates", () => {
    expect(text).not.toMatch(/\d+(\.\d+)?\s?%/);
  });
});
