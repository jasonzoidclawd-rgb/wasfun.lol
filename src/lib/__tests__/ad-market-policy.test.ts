/**
 * Monetization phase M2 (docs/plans/2026-12-06-monetization-and-tiered-plans.md):
 * ads by market. Mainland China never loads AdSense (blocked there) and gets
 * our own promo in primary slots; PPP and sanctioned markets keep primary
 * slots only; every other market, and an unknown country, gets every slot.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";

const visitor = vi.hoisted(() => ({ plan: "free" as "free" | "member" | "vip" | null, country: null as string | null }));
vi.mock("@/lib/plans/usePlan", () => ({ usePlan: () => visitor.plan, useCountry: () => visitor.country }));
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/",
  Link: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never),
}));
vi.mock("next-intl", () => ({ useTranslations: () => (k: string) => k }));

import { adPolicyForMarket, slotModeFor, PRIMARY_PLACEMENTS, HOUSE_PLACEMENTS } from "@/lib/ads/market-policy";
import { AD_PLACEMENTS, resolveAdUnitSlot } from "@/lib/ads/adsense";
import { adYield } from "@/lib/vitals/ad-yield";

const LIVE = {
  NEXT_PUBLIC_ADS_ENABLED: "true",
  NEXT_PUBLIC_ADSENSE_CLIENT: "ca-pub-1234567890123456",
  NEXT_PUBLIC_ADSENSE_SLOT: "1234567890",
};
async function build(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return import("@/components/ads/AdSlot");
}
const html = (type: unknown, props: Record<string, unknown>) => renderToStaticMarkup(createElement(type as never, props as never));

afterEach(() => {
  vi.unstubAllEnvs();
  visitor.plan = "free";
  visitor.country = null;
});

describe("market policy", () => {
  test("Mainland China is house-only; PPP and sanctioned markets primary-only; the rest full", () => {
    expect(adPolicyForMarket("CN")).toBe("house-only");
    for (const c of ["TR", "VN", "BR", "MX", "AR", "CO", "CL", "PE", "PH", "ID", "TH", "RU", "BY"]) {
      expect(adPolicyForMarket(c), c).toBe("primary-only");
    }
    for (const c of ["US", "CA", "TW", "HK", "JP", "KR", "DE", "FR", "GB", "PL"]) {
      expect(adPolicyForMarket(c), c).toBe("full");
    }
    // unknown country: no guessed market, the full set (the plan gate still waits for "free")
    expect(adPolicyForMarket(null)).toBe("full");
  });

  test("every placement is classed, and the primary and house lists only name real placements", () => {
    for (const p of [...PRIMARY_PLACEMENTS, ...HOUSE_PLACEMENTS]) expect(Object.keys(AD_PLACEMENTS)).toContain(p);
    expect(slotModeFor("primary-only", "v3-augment-mid")).toBe("ad");
    expect(slotModeFor("primary-only", "v3-guide")).toBe("ad");
    expect(slotModeFor("primary-only", "v3-augments-mid")).toBe("none");
    expect(slotModeFor("primary-only", "v3-augment")).toBe("none");
    expect(slotModeFor("house-only", "v3-augment-mid")).toBe("house");
    expect(slotModeFor("house-only", "v3-champion")).toBe("house");
    expect(slotModeFor("house-only", "v3-home")).toBe("house");
    expect(slotModeFor("house-only", "rail")).toBe("none");
    expect(slotModeFor("full", "v3-augments-mid")).toBe("ad");
  });
});

describe("per-placement ad units", () => {
  test("NEXT_PUBLIC_ADSENSE_SLOTS overrides one placement, the default unit serves the rest", () => {
    const env = { NEXT_PUBLIC_ADSENSE_SLOT: "1111111111", NEXT_PUBLIC_ADSENSE_SLOTS: "v3-augment-mid:2222222222, rail:3333333333,bad:x" };
    expect(resolveAdUnitSlot("v3-augment-mid", env)).toBe("2222222222");
    expect(resolveAdUnitSlot("rail", env)).toBe("3333333333");
    expect(resolveAdUnitSlot("v3-home", env)).toBe("1111111111");
    expect(resolveAdUnitSlot("bad", env)).toBe("1111111111");
    expect(resolveAdUnitSlot("v3-home", {})).toBeNull();
  });
});

describe("AdSlot by market", () => {
  test("a Mainland China visitor never gets the AdSense tag, and primary slots show our own promo", async () => {
    const b = await build(LIVE);
    visitor.country = "CN";
    const primary = html(b.AdSlot, { placement: "v3-augment-mid" });
    expect(primary).toContain("data-house-promo");
    expect(primary).toContain('data-track="house_promo_click"');
    expect(primary).not.toMatch(/data-ad-client|adsbygoogle|googlesyndication/);
    expect(html(b.AdSlot, { placement: "v3-augments-mid" })).toBe("");
    expect(html(b.AdSlot, { placement: "rail", variant: "rail" })).toBe("");
    expect(readFileSync("src/components/ads/HousePromoSlot.tsx", "utf8")).not.toContain("googlesyndication");
  });

  test("a Turkish visitor gets primary slots and not the deep-list ones", async () => {
    const b = await build(LIVE);
    visitor.country = "TR";
    expect(html(b.AdSlot, { placement: "v3-augment-mid" })).toContain('data-ad-slot="1234567890"');
    expect(html(b.AdSlot, { placement: "v3-augments-mid" })).toBe("");
  });

  test("a per-placement unit reaches data-ad-slot", async () => {
    const b = await build({ ...LIVE, NEXT_PUBLIC_ADSENSE_SLOTS: "v3-augment-mid:9876543210" });
    visitor.country = "KR";
    expect(html(b.AdSlot, { placement: "v3-augment-mid" })).toContain('data-ad-slot="9876543210"');
    expect(html(b.AdSlot, { placement: "v3-home" })).toContain('data-ad-slot="1234567890"');
  });

  test("members see no promo either", async () => {
    const b = await build(LIVE);
    visitor.country = "CN";
    visitor.plan = "member";
    expect(html(b.AdSlot, { placement: "v3-augment-mid" })).toBe("");
  });

  test("below-fold slots ask AdSense only within 400px of the screen, and report filled or unfilled", () => {
    const src = readFileSync("src/components/ads/AdSlot.tsx", "utf8");
    expect(src).toContain('rootMargin: "400px 0px"');
    expect(src).toMatch(/track\("ad_slot_(filled|unfilled)"|track\(status === "filled" \? "ad_slot_filled" : "ad_slot_unfilled"/);
    expect(src).toContain("data-ad-status");
  });

  test("the augment page has an in-answer slot under 1200px, where the side rail is hidden", () => {
    const src = readFileSync("src/app/[locale]/augments/[slug]/page.tsx", "utf8");
    expect(src).toMatch(/min-\[1200px\]:hidden[^>]*>\s*<V3AdSlot slot="v3-augment-mid"/);
    expect(src.indexOf('slot="v3-augment-mid"')).toBeLessThan(src.indexOf('data-track-section="champions"'));
  });
});

describe("ad yield in /admin/vitals", () => {
  test("fill rate, viewable count and page RPM from GA4 events and AdSense earnings", () => {
    const y = adYield(
      [
        { views: 3000, events: { ad_slot_filled: 80, ad_slot_unfilled: 20, ad_slot_viewable: 60, house_promo_click: 4 } },
        { views: 1000, events: { ad_slot_filled: 20 } },
      ],
      12,
    );
    expect(y).toEqual({ filled: 100, unfilled: 20, fillRate: 100 / 120, viewable: 60, houseClicks: 4, views: 4000, pageRpm: 3 });
  });

  test("no answers means no rate, and no earnings means no RPM (never a 0 filled in)", () => {
    const y = adYield([{ views: 0, events: {} }], null);
    expect(y.fillRate).toBeNull();
    expect(y.pageRpm).toBeNull();
  });
});
