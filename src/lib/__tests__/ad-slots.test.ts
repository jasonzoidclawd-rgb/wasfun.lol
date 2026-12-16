/**
 * Ad slots laid down ahead of AdSense approval: every position is built, and
 * a build with ads off renders none of it. One ad unit serves all of them.
 */
import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";

const plan = vi.hoisted(() => ({ current: "free" as "free" | "member" | "vip" | null }));
const route = vi.hoisted(() => ({ pathname: "/", country: "US" }));
vi.mock("@/lib/plans/usePlan", () => ({ usePlan: () => plan.current, useCountry: () => route.country }));
vi.mock("@/i18n/navigation", () => ({ usePathname: () => route.pathname, Link: "a" }));
vi.mock("next-intl", () => ({ useTranslations: () => (k: string) => k }));

import { AD_PLACEMENTS, adPreviewOn, augmentPageCarriesAds } from "../ads/adsense";

const LIVE = {
  NEXT_PUBLIC_ADS_ENABLED: "true",
  NEXT_PUBLIC_ADSENSE_CLIENT: "ca-pub-1234567890123456",
  NEXT_PUBLIC_ADSENSE_SLOT: "1234567890",
};
const PREVIEW = { NEXT_PUBLIC_WASFUN_AD_PREVIEW: "1" };

// The ad components read the build's settings at import, so each build shape gets fresh modules.
async function build(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return {
    ...(await import("@/components/ads/AdSlot")),
    ...(await import("@/components/ads/V3AdSlot")),
    ...(await import("@/components/ads/AdLayouts")),
    ...(await import("@/components/ads/AdRailFrame")),
  };
}
const element = (type: unknown, props: Record<string, unknown> = {}, ...children: unknown[]) =>
  createElement(type as never, props as never, ...(children as never[]));
const html = (...args: Parameters<typeof element>) => renderToStaticMarkup(element(...args));
const page = createElement("p", null, "page");

afterEach(() => {
  vi.unstubAllEnvs();
  plan.current = "free";
  route.pathname = "/";
  route.country = "US";
});

describe("a build with ads off (today's production)", () => {
  test("every slot renders nothing, and the layout wrappers add no element", async () => {
    const b = await build({ NEXT_PUBLIC_ADSENSE_CLIENT: LIVE.NEXT_PUBLIC_ADSENSE_CLIENT });
    for (const variant of ["inline", "rail", "gutter", "box", "side"]) {
      expect(html(b.V3AdSlot, { slot: "x", variant, className: "pt-9", as: "li" }), variant).toBe("");
    }
    expect(html(b.AdBeside, { slot: "x" }, page)).toBe("<p>page</p>");
    expect(html(b.AdStack, { slot: "x" }, page)).toBe("<p>page</p>");
    expect(html(b.AdGutterRail, { slot: "x" })).toBe("");
  });

  test("a production build ignores the preview switch", async () => {
    expect(adPreviewOn("production", "1")).toBe(false);
    expect(adPreviewOn("development", "1")).toBe(true);
    expect(adPreviewOn("development", undefined)).toBe(false);
    expect(adPreviewOn("development", "true")).toBe(false);
    const b = await build({ ...PREVIEW, NODE_ENV: "production" });
    expect(b.adSlotsOn).toBe(false);
    expect(html(b.V3AdSlot, { slot: "x" })).toBe("");
    expect(html(b.AdBeside, { slot: "x" }, page)).toBe("<p>page</p>");
    expect(html(b.AdRailFrame, {}, page)).not.toMatch(/data-ad-placement|1760px/);
  });
});

describe("the preview (development only)", () => {
  test("shows each slot as a named box and never loads an ad", async () => {
    const b = await build({ ...PREVIEW, NODE_ENV: "development" });
    plan.current = null; // a dev server has no membership lookup
    const slot = html(b.V3AdSlot, { slot: "v3-champion-stats" });
    expect(slot).toContain('data-ad-placement="v3-champion-stats"');
    expect(slot).toContain("data-ad-preview");
    expect(slot).not.toMatch(/adsbygoogle|data-ad-client|data-ad-slot/);
    expect(html(b.AdRailFrame, {}, page)).toContain('data-ad-placement="rail"');
  });
});

describe("a build with ads on", () => {
  test("the same content decision governs both rails, inline slots and direct units", async () => {
    const b = await build(LIVE);
    const detailPaths = ["/augments/with-guide", "/champions/yasuo", "/guides/sample", "/patch-notes/26.24"];
    const frame = (detailPath: string | null = detailPaths.includes(route.pathname) ? route.pathname : null) => {
      const slots = [
        createElement(b.V3AdSlot, { key: "mid", slot: "v3-augment-mid" }),
        createElement(b.V3AdSlot, { key: "end", slot: "v3-augment" }),
        element(b.AdBeside, { key: "side", slot: "rail-augment" }, page),
        createElement(b.AdSlot, { key: "raw", placement: "rail" }),
      ];
      const child = /^\/(augments|items|champions|guides|patch-notes)\//.test(route.pathname)
        ? element(b.AdRailFrame, { detailPath }, ...slots) : slots;
      const result = html(b.AdRailFrame, {}, child);
      expect(result.match(/<main\b/g)).toHaveLength(1);
      return result;
    };
    for (const path of ["/augments/with-guide", "/champions/yasuo", "/guides/sample", "/patch-notes/26.24", "/augments", "/guides"]) {
      route.pathname = path;
      expect(frame(), path).toContain('data-ad-slot="1234567890"');
    }
    for (const path of [
      "/augments/without-guide", "/items", "/items/exclusive", "/items/standard", "/headliners",
      "/tier-list/missing", "/champions/missing", "/guides/missing", "/patch-notes/99.99",
      "/champions/yasuo/plan", "/champions/yasuo/pool", "/pick/yasuo", "/missing-page",
    ]) {
      route.pathname = path;
      expect(frame(), path).toContain("<p>page</p>");
      expect(frame(), path).not.toMatch(/data-ad-|<aside|adsbygoogle|<ins|grid-cols/);
    }
    route.pathname = "/augments/without-guide";
    expect(frame("/augments/with-guide")).not.toContain("data-ad-slot");
    route.country = "CN";
    expect(frame()).toContain('data-house-promo="v3-augment-mid"');
    expect(frame()).not.toMatch(/data-ad-client|data-ad-slot|adsbygoogle|<ins|<aside/);
    for (plan.current of [null, "member", "vip"] as const) expect(frame()).not.toMatch(/data-house-promo|data-ad-slot/);
  });

  test("only verified detail pages enable detail placements, keeping 404s and items ad-free", () => {
    const read = (file: string) => readFileSync(`src/app/[locale]/${file}.tsx`, "utf8");
    expect(read("layout")).not.toMatch(/adDetailPaths|riotAugmentRecord|lib\/seo\/indexing/);
    expect(read("augments/[slug]/page")).toContain("detailPath={live && guide?.length ? route : null}");
    expect(read("items/[identifier]/page")).toContain("detailPath={null}");
    expect(read("champions/[slug]/champion-detail")).toContain("detailPath={session ? null : championRoute}");
    expect(read("guides/[slug]/page")).toContain("detailPath={route}");
    expect(read("patch-notes/[patch]/page")).toContain('detailPath={patchChangeState(found) !== "unavailable" ? route : null}');
  });

  test("each slot reserves its size before the ad arrives and carries the one ad unit", async () => {
    const b = await build(LIVE);
    const inline = html(b.V3AdSlot, { slot: "v3-home" });
    expect(inline).toMatch(/min-h-\[250px\]/);
    expect(inline).toMatch(/@\[728px\]:min-h-\[90px\]/);
    const box = html(b.V3AdSlot, { slot: "home-plans", variant: "box" });
    expect(box).toMatch(/h-\[250px\] w-\[300px\]/);
    const gutter = html(b.AdGutterRail, { slot: "rail-tier-list" });
    expect(gutter).toMatch(/h-\[600px\] w-\[160px\]/);
    for (const markup of [inline, box, gutter]) {
      expect(markup).toContain('data-ad-slot="1234567890"');
      expect(markup).not.toContain("data-ad-format");
      expect(markup).toContain("adLabel");
    }
  });

  // adsbygoogle.push({}) fills the first unprocessed ins.adsbygoogle in the
  // document, not the one that pushed. On 2026-12-01 at 390 and 1024px wide the
  // hidden rail-augment unit (in an aside shown from 1200px) took the push of
  // the visible v3-augment unit, which then never asked for an ad (live
  // /augments/weapon-of-destiny, data-adsbygoogle-status read in the browser).
  test("a slot becomes an AdSense unit only once it has width, so a hidden slot never takes a visible slot's request", async () => {
    const b = await build(LIVE);
    const markups = [
      html(b.V3AdSlot, { slot: "v3-home" }),
      html(b.V3AdSlot, { slot: "home-plans", variant: "box" }),
      html(b.AdGutterRail, { slot: "rail-tier-list" }),
      html(b.AdSlot, { placement: "rail", variant: "rail" }),
    ];
    for (const markup of markups) {
      expect(markup).toContain('data-ad-slot="1234567890"');
      expect(markup).not.toMatch(/class="[^"]*\badsbygoogle\b/);
    }
    const src = readFileSync("src/components/ads/AdSlot.tsx", "utf8");
    expect(src).toMatch(/offsetWidth\) return;\s*setSized\(true\)/);
  });

  test("an unfilled slot collapses", () => {
    const css = readFileSync("src/styles/globals.css", "utf8");
    expect(css).toMatch(/\.ad-slot:has\(ins\.adsbygoogle\[data-ad-status="unfilled"\]\)\s*\{\s*display:\s*none/);
  });

  test("members get the page without the slot or its column", async () => {
    const b = await build(LIVE);
    plan.current = "member";
    expect(html(b.V3AdSlot, { slot: "x" })).toBe("");
    expect(html(b.AdGutterRail, { slot: "x" })).toBe("");
    expect(html(b.AdBeside, { slot: "x" }, page)).not.toMatch(/data-ad-placement|<aside/);
    expect(html(b.AdStack, { slot: "x" }, page)).not.toContain("data-ad-placement");
  });

  test("no slot outside the public reference pages", async () => {
    const b = await build(LIVE);
    for (const p of ["/pick/yasuo", "/plan", "/advisor", "/account", "/membership", "/plans", "/overlay", "/admin", "/feedback", "/privacy"]) {
      route.pathname = p;
      expect(html(b.V3AdSlot, { slot: "x" }), p).toBe("");
      expect(html(b.AdGutterRail, { slot: "x" }), p).toBe("");
      expect(html(b.AdBeside, { slot: "x" }, page), p).toBe("<p>page</p>");
      expect(html(b.AdStack, { slot: "x" }, page), p).toBe("<p>page</p>");
    }
  });

  test("AdRailFrame loads adsbygoogle.js eagerly only for eligible free non-CN views", async () => {
    const b = await build(LIVE);
    expect(typeof b.ensureAdSenseScript).toBe("function");
    expect(b.shouldLoadAdSenseScript({ live: true, eligible: true, plan: "free", country: "DE" })).toBe(true);
    expect(b.shouldLoadAdSenseScript({ live: true, eligible: true, plan: "free", country: null })).toBe(true);
    expect(b.shouldLoadAdSenseScript({ live: true, eligible: true, plan: "free", country: "CN" })).toBe(false);
    expect(b.shouldLoadAdSenseScript({ live: true, eligible: true, plan: "member", country: "US" })).toBe(false);
    expect(b.shouldLoadAdSenseScript({ live: true, eligible: true, plan: "vip", country: "US" })).toBe(false);
    expect(b.shouldLoadAdSenseScript({ live: true, eligible: true, plan: null, country: "US" })).toBe(false);
    expect(b.shouldLoadAdSenseScript({ live: true, eligible: false, plan: "free", country: "US" })).toBe(false);
    expect(b.shouldLoadAdSenseScript({ live: false, eligible: true, plan: "free", country: "US" })).toBe(false);
    const frameSrc = readFileSync("src/components/ads/AdRailFrame.tsx", "utf8");
    expect(frameSrc).toContain("ensureAdSenseScript()");
  });
});

describe("placements", () => {
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.tsx$/.test(e.name) ? [`${dir}/${e.name}`] : [],
    );
  const used = [...sources("src/app"), ...sources("src/components")]
    .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/<(?:V3AdSlot|AdSlot|AdBeside|AdStack|AdGutterRail)\b[^>]*?\b(?:slot|placement)="([^"]+)"/g)])
    .map((m) => m[1]);

  test("every position has its own name, and the list of names is complete", () => {
    expect(new Set(used).size).toBe(used.length);
    expect([...used].sort()).toEqual(Object.keys(AD_PLACEMENTS).sort());
  });

  // Owner decision 2026-12-06: a placement may carry its own unit (NEXT_PUBLIC_ADSENSE_SLOTS)
  // for per-position earnings; there is still one switch and one default unit.
  test("one switch, one default unit, and the optional per-placement units", () => {
    const ads = sources("src/components/ads").map((f) => readFileSync(f, "utf8")).join("\n") + readFileSync("src/lib/ads/adsense.ts", "utf8");
    const names = new Set([...ads.matchAll(/process\.env\.([A-Z0-9_]+)/g)].map((m) => m[1]));
    expect([...names].sort()).toEqual(["NEXT_PUBLIC_ADSENSE_CLIENT", "NEXT_PUBLIC_ADSENSE_SLOT", "NEXT_PUBLIC_ADSENSE_SLOTS", "NEXT_PUBLIC_ADS_ENABLED", "NEXT_PUBLIC_WASFUN_AD_PREVIEW", "NODE_ENV"]);
  });

  test("no sticky or fixed ad at the bottom of the screen", () => {
    for (const f of sources("src/components/ads")) {
      const classes = readFileSync(f, "utf8").split("\n").filter((line) => /className|: "/.test(line)).join("\n");
      expect(classes, f).not.toMatch(/(^|["'`\s])(fixed|bottom-\S+)(?=["'`\s])/m);
    }
  });

  test("the label exists in every language", () => {
    for (const f of readdirSync("messages")) {
      expect(JSON.parse(readFileSync(`messages/${f}`, "utf8")).bc.adLabel, f).toBeTruthy();
    }
  });
});

describe("retired augments", () => {
  // A removed or legacy augment's page is a short note (about 120 words, no
  // grade, no stats): an ad there would sit on a screen with little content.
  test("a removed or legacy page cannot offer even the first-party promo", () => {
    expect(augmentPageCarriesAds("confirmed_live")).toBe(true);
    expect(augmentPageCarriesAds("disabled")).toBe(true);
    expect(augmentPageCarriesAds(undefined)).toBe(true);
    expect(augmentPageCarriesAds("removed")).toBe(false);
    expect(augmentPageCarriesAds("unverified_legacy")).toBe(false);
  });

  test("the augment page asks before placing its slot", () => {
    const src = readFileSync("src/app/[locale]/augments/[slug]/page.tsx", "utf8");
    expect(src).toMatch(/augmentPageCarriesAds\(augment\.availability\?\.status\)\s*&&\s*\(\s*<div className="mt-10 empty:hidden">\s*<V3AdSlot slot="v3-augment"/);
  });
});
