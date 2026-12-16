/**
 * Phase 4 acceptance: the Pick screen stays ad-free, members see no ads
 * anywhere, and every money feature is off unless its flag is on. Prices are
 * configuration, never code.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";

const plan = vi.hoisted(() => ({ current: "free" as "free" | "member" | "vip" | null }));
const route = vi.hoisted(() => ({ pathname: "/augments" }));
vi.mock("@/lib/plans/usePlan", () => ({ usePlan: () => plan.current, useCountry: () => null, useSignedIn: () => null, refreshPlan: () => {} }));
vi.mock("@/components/i18n/ClientMessages", () => ({ ClientMessages: ({ children }: { children: unknown }) => children }));
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => route.pathname,
  Link: ({ href, children }: { href: string; children: unknown }) => createElement("a", { href }, children as never),
}));
vi.mock("next-intl", () => ({ useTranslations: () => (k: string) => k, useLocale: () => "en" }));
vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getTranslations: async () => Object.assign((k: string, v?: Record<string, string>) => (v ? `${k}:${Object.values(v).join("/")}` : k), {}),
}));
vi.mock("@/lib/entitlements/server", () => ({ requireActiveEntitlement: vi.fn() }));

import { AdSlot } from "@/components/ads/AdSlot";
import { requireActiveEntitlement } from "@/lib/entitlements/server";
import { planCatalog, parsePrice } from "@/lib/plans/config";
import { memberPickEnabled, overlayDownloadEnabled, plansEnabled } from "@/lib/plans/flags";
import { planFromEntitlement } from "@/lib/plans/plan";
import { GET as planApi } from "@/app/api/me/plan/route";
import PlansPage from "@/app/[locale]/plans/page";
import OverlayPage from "@/app/[locale]/overlay/page";

const FLAGS = ["NEXT_PUBLIC_WASFUN_PLANS", "NEXT_PUBLIC_WASFUN_OVERLAY_DOWNLOAD", "NEXT_PUBLIC_WASFUN_MEMBER_PICK"];
const params = Promise.resolve({ locale: "en" });

afterEach(() => {
  vi.unstubAllEnvs();
  plan.current = "free";
  route.pathname = "/augments";
});

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

describe("flags: off unless exactly \"on\"", () => {
  test("every money flag is off when unset, and only \"on\" turns it on", () => {
    for (const f of FLAGS) vi.stubEnv(f, undefined as unknown as string);
    expect([plansEnabled(), overlayDownloadEnabled(), memberPickEnabled()]).toEqual([false, false, false]);
    for (const f of FLAGS) vi.stubEnv(f, "true");
    expect([plansEnabled(), overlayDownloadEnabled(), memberPickEnabled()]).toEqual([false, false, false]);
    for (const f of FLAGS) vi.stubEnv(f, "on");
    expect([plansEnabled(), overlayDownloadEnabled(), memberPickEnabled()]).toEqual([true, true, true]);
  });
});

describe("prices are configuration", () => {
  test("no catalog without both paid tiers priced; yearly prices are optional", () => {
    expect(planCatalog({})).toBeNull();
    expect(planCatalog({ WASFUN_PRICE_MEMBER_MONTHLY: "3" })).toBeNull();
    const c = planCatalog({ WASFUN_PRICE_MEMBER_MONTHLY: "3", WASFUN_PRICE_VIP_MONTHLY: "5", WASFUN_PRICE_VIP_YEARLY: "40" })!;
    expect(c.tiers.map((t) => [t.id, t.monthly, t.yearly])).toEqual([["free", null, null], ["member", 3, null], ["vip", 5, 40]]);
    expect(c.currency).toBe("USD");
    expect([parsePrice(""), parsePrice("abc"), parsePrice("-1"), parsePrice("2.5")]).toEqual([null, null, null, 2.5]);
  });

  test("no price is written into the source", () => {
    const hits = files(path.join(process.cwd(), "src"))
      .filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes("__tests__"))
      .filter((f) => /\$\s?\d+\.\d\d|\b[1-9]\d*\.99\b/.test(readFileSync(f, "utf-8")));
    expect(hits).toEqual([]);
  });
});

describe("ads", () => {
  // AdSlot reads the ads build flag, client id and unit id at import, so each
  // build shape gets a fresh module.
  async function slots(env: Record<string, string>) {
    vi.resetModules();
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    return {
      Slot: (await import("@/components/ads/AdSlot")).AdSlot,
      V3Slot: (await import("@/components/ads/V3AdSlot")).V3AdSlot,
      Frame: (await import("@/components/ads/AdRailFrame")).AdRailFrame,
    };
  }
  const LIVE = {
    NEXT_PUBLIC_ADS_ENABLED: "true",
    NEXT_PUBLIC_ADSENSE_CLIENT: "ca-pub-1234567890123456",
    NEXT_PUBLIC_ADSENSE_SLOT: "1234567890",
  };

  test("members see no ad slot at all; free visitors keep the reserved space", async () => {
    const { Slot } = await slots(LIVE);
    plan.current = "member";
    expect(renderToStaticMarkup(createElement(Slot, { placement: "x" }))).toBe("");
    plan.current = "vip";
    expect(renderToStaticMarkup(createElement(Slot, { placement: "x" }))).toBe("");
    plan.current = "free";
    expect(renderToStaticMarkup(createElement(Slot, { placement: "x" }))).toContain("min-h-[250px]");
  });

  test("a build with ads switched off leaves no empty box", () => {
    expect(renderToStaticMarkup(createElement(AdSlot, { placement: "x" }))).toBe("");
  });

  test("ads need all three: the switch, a publisher id and a numeric ad unit", async () => {
    for (const missing of Object.keys(LIVE)) {
      const { Slot } = await slots({ ...LIVE, [missing]: "" });
      expect(renderToStaticMarkup(createElement(Slot, { placement: "x" })), missing).toBe("");
    }
    // a placement name is not an ad unit
    const { Slot } = await slots({ ...LIVE, NEXT_PUBLIC_ADSENSE_SLOT: "v3-home" });
    expect(renderToStaticMarkup(createElement(Slot, { placement: "x" }))).toBe("");
  });

  test("the unit carries the AdSense unit id, not the placement name", async () => {
    const { Slot } = await slots(LIVE);
    plan.current = "free";
    const inline = renderToStaticMarkup(createElement(Slot, { placement: "v3-home" }));
    expect(inline).toContain('data-ad-slot="1234567890"');
    expect(inline).not.toContain('data-ad-slot="v3-home"');
    const rail = renderToStaticMarkup(createElement(Slot, { placement: "rail", variant: "rail" }));
    expect(rail).toContain("width:300px;height:600px");
    expect(rail).not.toContain("data-ad-format");
  });

  test("in-flow placements render with the switch on, and never on the Pick screen", async () => {
    const { V3Slot } = await slots(LIVE);
    expect(renderToStaticMarkup(createElement(V3Slot, { slot: "v3-home" }))).toContain("min-h-[250px]");
    route.pathname = "/pick/yasuo";
    expect(renderToStaticMarkup(createElement(V3Slot, { slot: "v3-home" }))).toBe("");
  });

  test("the side rail: public pages for free visitors only, nothing while ads are off", async () => {
    const page = createElement("p", null, "page");
    let { Frame } = await slots({});
    expect(renderToStaticMarkup(createElement(Frame, null, page))).not.toMatch(/1760px|width:300px/);
    ({ Frame } = await slots(LIVE));
    plan.current = "free";
    route.pathname = "/augments";
    expect(renderToStaticMarkup(createElement(Frame, null, page))).toContain("width:300px");
    for (const p of ["/pick/yasuo", "/plan", "/advisor", "/account", "/membership", "/overlay", "/admin", "/feedback"]) {
      route.pathname = p;
      expect(renderToStaticMarkup(createElement(Frame, null, page)), p).not.toMatch(/1760px|width:300px/);
    }
    route.pathname = "/champions/yasuo";
    plan.current = "member";
    expect(renderToStaticMarkup(createElement(Frame, { detailPath: "/champions/yasuo" }, page))).not.toMatch(/1760px|width:300px/);
  });

  test("nothing on the Pick route or in the Pick components imports an ad or a plan prompt", () => {
    const pick = [...files(path.join(process.cwd(), "src/app/[locale]/pick")), ...files(path.join(process.cwd(), "src/components/pick"))];
    for (const f of pick) expect(readFileSync(f, "utf-8"), f).not.toMatch(/AdSlot|components\/ads|PlanLine|["'`]\/plans/);
  });
});

describe("pages behind flags", () => {
  test("/plans is a 404 while off, and while the paid tiers are unpriced", async () => {
    await expect(PlansPage({ params })).rejects.toThrow();
    vi.stubEnv("NEXT_PUBLIC_WASFUN_PLANS", "on");
    await expect(PlansPage({ params })).rejects.toThrow();
    vi.stubEnv("WASFUN_PRICE_MEMBER_MONTHLY", "3");
    vi.stubEnv("WASFUN_PRICE_VIP_MONTHLY", "5");
    const html = renderToStaticMarkup(await PlansPage({ params }));
    expect(html.match(/data-plan="/g)).toHaveLength(3);
    // nothing can be bought while checkout is off; a prepaid code can still be redeemed
    expect(html).toContain("notOnSale");
    expect(html).not.toMatch(/checkout|stripe|data-plan-buy/i);
    expect(html).toContain("data-redeem");
  });

  test("/overlay has no download link while its flag is off", async () => {
    expect(renderToStaticMarkup(await OverlayPage({ params }))).not.toContain("/api/downloads/overlay");
    vi.stubEnv("NEXT_PUBLIC_WASFUN_OVERLAY_DOWNLOAD", "on");
    vi.stubEnv("MAYHEM_OVERLAY_WINDOWS_URL", "https://example.test/setup.exe");
    // No session store here, so the viewer is unknown: the page offers the link and the route still gates it.
    expect(renderToStaticMarkup(await OverlayPage({ params }))).toContain("/api/downloads/overlay?platform=windows");
  });
});

describe("the visitor's plan", () => {
  test("active membership entitlements map to Member; vip maps to VIP", () => {
    expect(planFromEntitlement("vip")).toBe("vip");
    expect(planFromEntitlement("member")).toBe("member");
    expect(planFromEntitlement("trial")).toBe("member");
    expect(planFromEntitlement(null)).toBe("free");
  });

  test("/api/me/plan: free when signed out or not a member, unknown when the lookup fails, never cached", async () => {
    const guard = vi.mocked(requireActiveEntitlement);
    guard.mockResolvedValueOnce({ ok: true, user: { id: "u" }, entitlement: { kind: "member" } });
    const res = await planApi();
    expect(await res.json()).toEqual({ plan: "member", signedIn: true, country: null });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    guard.mockResolvedValueOnce({ ok: false, status: 401, reason: "unauthenticated" });
    expect(await (await planApi()).json()).toEqual({ plan: "free", signedIn: false, country: null });
    guard.mockResolvedValueOnce({ ok: false, status: 403, reason: "none" });
    expect(await (await planApi()).json()).toEqual({ plan: "free", signedIn: true, country: null });
    // a failed lookup must not read as free: a member would then see ads
    guard.mockResolvedValueOnce({ ok: false, status: 403, reason: "lookup-failed" });
    expect(await (await planApi()).json()).toEqual({ plan: null, signedIn: true, country: null });
    guard.mockRejectedValueOnce(new Error("no supabase"));
    expect(await (await planApi()).json()).toEqual({ plan: null, signedIn: false, country: null });
  });
});
