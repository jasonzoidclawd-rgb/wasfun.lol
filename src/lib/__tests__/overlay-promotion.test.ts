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
import { changelogFor } from "@/lib/overlay/changelog";
import { OVERLAY_CARDS_SHOT, OVERLAY_REAL_SHOT, OVERLAY_REAL_SHOT_MASKED, overlayShot } from "@/lib/overlay/shots";
import { OverlayPromo } from "@/components/overlay/OverlayPromo";
import OverlayPage from "@/app/[locale]/overlay/page";
import { sitemapEntries as sitemap } from "@/lib/sitemap/entries";
import { localizedUrl } from "@/lib/site";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const pub = (url: string) => path.join(process.cwd(), "public", url);

/** A WebP file's pixel size, read from its header (lossy VP8, lossless VP8L or extended VP8X). */
function webpSize(file: string): { width: number; height: number } {
  const b = readFileSync(file);
  expect(b.toString("ascii", 0, 4) + b.toString("ascii", 8, 12)).toBe("RIFFWEBP");
  const chunk = b.toString("ascii", 12, 16);
  if (chunk === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
  if (chunk === "VP8L") {
    const bits = b.readUInt32LE(21);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
  }
  expect(chunk).toBe("VP8 ");
  return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
}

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

  test("/overlay opens with a real in-game screenshot, labels the rendered badge pictures, and shows the legend, the release notes and what it never does", async () => {
    const html = renderToStaticMarkup(await OverlayPage({ params: Promise.resolve({ locale: "zh-TW" }) }));
    // the top picture is the game itself, not a rendering
    expect(existsSync(pub(OVERLAY_REAL_SHOT))).toBe(true);
    expect(html.indexOf(OVERLAY_REAL_SHOT)).toBeGreaterThan(-1);
    // cut down to the three badged cards, not the whole 1920x1080 screen (the full frame shrank the
    // overlay to a corner), and no wider than the page's 1100px column, where it spans the full
    // width so the badges read at about their in-game size; the page states the file's real size
    const { width, height } = webpSize(pub(OVERLAY_REAL_SHOT));
    expect(width).toBeLessThanOrEqual(1200);
    expect(html).toMatch(new RegExp(`src="${OVERLAY_REAL_SHOT}"[^>]*width="${width}" height="${height}"`));
    expect(html).toMatch(/realShotCaption(?!Masked)/);
    expect(html).not.toContain(OVERLAY_REAL_SHOT_MASKED);
    // the badge pictures further down are renderings, and say so
    expect(html).toContain('src="/overlay/shots/zh-TW/badge.webp"');
    expect(html).toContain("shotCaption");
    expect(html.indexOf("realShotCaption")).toBeLessThan(html.indexOf('src="/overlay/shots/zh-TW/badge.webp"'));
    // release notes: every version in the changelog, newest first
    expect(html).toContain("changelogTitle");
    // (the translator is mocked to return keys, so the version heading is checked through each entry's own lines)
    const entries = changelogFor("zh-TW");
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) for (const line of entry.items) expect(html).toContain(line);
    for (const k of ["letter", "wr", "pr", "change", "reroll", "swap", "collecting"]) expect(html).toContain(`legend_${k}`);
    for (const k of ["automate", "hidden", "inject", "updates", "riot"]) expect(html).toContain(`trust_${k}`);
    // the bullets of the old build are gone
    expect(html).not.toMatch(/topOutlined|closeCall|free_hide/);
  });

  test("with augment statistics off, /overlay shows the screenshot with its badges covered and says so", async () => {
    vi.stubEnv("WASFUN_AUGMENT_STATS", "off");
    // the same frame, so the page's width and height fit both files
    expect(webpSize(pub(OVERLAY_REAL_SHOT_MASKED))).toEqual(webpSize(pub(OVERLAY_REAL_SHOT)));
    const html = renderToStaticMarkup(await OverlayPage({ params: Promise.resolve({ locale: "en" }) }));
    expect(html).toContain(`src="${OVERLAY_REAL_SHOT_MASKED}"`);
    expect(html).not.toContain(`src="${OVERLAY_REAL_SHOT}"`);
    expect(html).toContain("realShotCaptionMasked");
  });

  test("in every language the screenshot's caption names where its numbers come from", () => {
    // its badges show the provider's grades and rates of 2026-11-23 (ARAMKit was the live provider
    // that day, public/data/pipeline-status.json), not our own measurement
    for (const locale of routing.locales) {
      const overlay = JSON.parse(read(`messages/${locale}.json`)).overlay;
      expect(overlay.realShotCaption, locale).toContain("ARAMKit");
      expect(overlay.realShotCaption, locale).toMatch(/2026/);
      expect(overlay.realShotCaptionMasked, locale).toMatch(/2026/);
    }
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
