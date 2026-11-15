/**
 * The overlay is shown where visitors already are (home, augment pages,
 * champion plans, Tools) with pictures rendered from its real badges, captioned
 * as such, and every way in is counted as `overlay_promo_click` by source.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never),
}));
vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getTranslations: async () => (k: string) => k,
}));

import { routing } from "@/i18n/routing";
import { OVERLAY_PROMO_SOURCES, isClickEvent, resetAnalyticsSenderForTests, setAnalyticsSenderForTests, track } from "@/lib/analytics";
import { OVERLAY_CARDS_SHOT, overlayShot } from "@/lib/overlay/shots";
import { OverlayPromo } from "@/components/overlay/OverlayPromo";
import OverlayPage from "@/app/[locale]/overlay/page";
import { sitemapEntries as sitemap } from "@/lib/sitemap/entries";
import { localizedUrl } from "@/lib/site";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const pub = (url: string) => path.join(process.cwd(), "public", url);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetAnalyticsSenderForTests();
});

describe("overlay pictures", () => {
  test("every language has its badge stills and reroll clip, and the plain cards exist", () => {
    expect(existsSync(pub(OVERLAY_CARDS_SHOT))).toBe(true);
    for (const locale of routing.locales) {
      expect(existsSync(pub(overlayShot(locale, "badges"))), locale).toBe(true);
      expect(existsSync(pub(overlayShot(locale, "badge"))), locale).toBe(true);
      expect(existsSync(pub(overlayShot(locale, "reroll"))), locale).toBe(true);
    }
    expect(overlayShot("xx", "badges")).toBe("/overlay/shots/en/badges.webp");
  });

  test("/overlay shows the clip, its caption, the badge legend and what it never does", async () => {
    const html = renderToStaticMarkup(await OverlayPage({ params: Promise.resolve({ locale: "zh-TW" }) }));
    expect(html).toContain('src="/overlay/shots/zh-TW/reroll.mp4"');
    expect(html).toContain('poster="/overlay/shots/zh-TW/badges.webp"');
    expect(html).toContain("shotCaption");
    for (const k of ["letter", "wr", "pr", "change", "reroll", "swap", "collecting"]) expect(html).toContain(`legend_${k}`);
    for (const k of ["automate", "hidden", "inject", "updates", "riot"]) expect(html).toContain(`trust_${k}`);
    // the bullets of the old build are gone
    expect(html).not.toMatch(/topOutlined|closeCall|free_hide/);
  });

  test("the home strip says its picture is a rendering", () => {
    const home = read("src/app/[locale]/page.tsx");
    expect(home).toMatch(/overlayDownloadEnabled\(\) && \([\s\S]*data-track-from="home"[\s\S]*to\("shotCaption"\)/);
  });
});

describe("ways in", () => {
  test("the promo line is a link to /overlay, and nothing while the download is off", async () => {
    expect(await OverlayPromo({ from: "augment" })).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_WASFUN_OVERLAY_DOWNLOAD", "on");
    const html = renderToStaticMarkup((await OverlayPromo({ from: "plan" }))!);
    expect(html).toContain('href="/overlay"');
    expect(html).toContain('data-track="overlay_promo_click"');
    expect(html).toContain('data-track-from="plan"');
  });

  test("augment pages, champion plans and the Tools card carry it", () => {
    expect(read("src/app/[locale]/augments/[slug]/page.tsx")).toContain('<OverlayPromo from="augment" />');
    expect(read("src/app/[locale]/champions/[slug]/plan/page.tsx")).toContain('<OverlayPromo from="plan" />');
    expect(read("src/app/[locale]/tools/page.tsx")).toContain('"data-track-from": "tools"');
  });

  test("on augment pages it sits in the header, under the rates, once", () => {
    // ChatGPT-User fetches augment pages most (Cloudflare AI Crawl Control, Nov 8-15 2026);
    // the promo used to sit in the side column, which phones show below the whole effect text.
    const page = read("src/app/[locale]/augments/[slug]/page.tsx");
    const promo = '<OverlayPromo from="augment" />';
    expect(page.split(promo)).toHaveLength(2);
    expect(page.indexOf(promo)).toBeLessThan(page.indexOf('aria-labelledby="augment-effect"'));
  });

  test("a click is counted with its source, and only a known source", () => {
    vi.stubGlobal("window", { localStorage: { getItem: () => null } });
    vi.stubEnv("NEXT_PUBLIC_CLARITY_PROJECT_ID", "abc123xyz0");
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);
    expect(isClickEvent("overlay_promo_click")).toBe(true);
    expect([...OVERLAY_PROMO_SOURCES]).toEqual(["home", "augment", "plan", "tools"]);
    track("overlay_promo_click", { from: "home" });
    track("overlay_promo_click", { from: "https://elsewhere.test" });
    expect(sender.mock.calls).toEqual([["overlay_promo_click", { from: "home" }], ["overlay_promo_click"]]);
  });

  test("/overlay is in the sitemap only while there is something to download", async () => {
    const overlayUrls = routing.locales.map((locale) => localizedUrl("/overlay", locale));
    expect((await sitemap()).map((e) => e.url)).not.toEqual(expect.arrayContaining([overlayUrls[0]]));
    vi.stubEnv("NEXT_PUBLIC_WASFUN_OVERLAY_DOWNLOAD", "on");
    expect((await sitemap()).map((e) => e.url)).toEqual(expect.arrayContaining(overlayUrls));
  });
});
