import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

/**
 * Which third-party scripts load without the consent banner, and when.
 *
 * Owner decision 2026-10-09 ("Yes, cookieless"; the decision card's context
 * named the Speed Insights real-visitor speed numbers as part of what was not
 * counted):
 * cookieless, aggregate visitor counting (Vercel Web Analytics) and page-speed
 * measurement (Vercel Speed Insights) run for every visitor, whatever the
 * ad-consent state, and send page addresses without query string or fragment.
 * Ads and the ad partner's script still load only after granted consent, and
 * the Plausible event tracker stays behind consent too (analytics.test.ts).
 * The Google sign-in script is deferred only where signing in is secondary.
 */
const consent = vi.hoisted(() => ({ value: null as "granted" | "denied" | null }));

// The mocks report what each Vercel component would send for a page address
// carrying a query string and a fragment, so the tests see the redaction.
const sentUrl = vi.hoisted(() => (type: string, beforeSend?: (event: { type: string; url: string }) => unknown) => {
  if (!beforeSend) return "unredacted";
  const out = beforeSend({ type, url: "https://wasfun.lol/zh-TW/membership?checkout=success#plans" });
  return out && typeof out === "object" && "url" in out ? String((out as { url: unknown }).url) : "dropped";
});

vi.mock("@/lib/ads/useAdConsent", () => ({ useAdConsent: () => consent.value }));
vi.mock("@vercel/speed-insights/next", () => ({
  SpeedInsights: ({ beforeSend }: { beforeSend?: (event: { type: string; url: string }) => unknown }) =>
    createElement("i", { "data-speed-insights": "", "data-sent-url": sentUrl("vital", beforeSend) }),
}));
vi.mock("@vercel/analytics/next", () => ({
  Analytics: ({ beforeSend }: { beforeSend?: (event: { type: string; url: string }) => unknown }) =>
    createElement("i", { "data-web-analytics": "", "data-sent-url": sentUrl("pageview", beforeSend) }),
}));
vi.mock("@/lib/plans/usePlan", () => ({ usePlan: () => "free" }));
vi.mock("next/script", () => ({
  default: ({ strategy }: { strategy: string }) => createElement("i", { "data-script-strategy": strategy }),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (k: string) => k,
}));
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import { AnalyticsRuntime } from "@/components/analytics/AnalyticsRuntime";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { routing } from "@/i18n/routing";
import { PRIVACY_LAST_UPDATED } from "@/lib/site";
import { withoutQueryOrFragment } from "@/lib/vercel-insights";

function importersOf(needle: string): string[] {
  return execFileSync("git", ["grep", "-l", needle, "--", "src"], { encoding: "utf8" })
    .trim()
    .split("\n")
    .filter((f) => !f.includes("__tests__"));
}

describe("cookieless visitor counting runs without the consent banner", () => {
  beforeEach(() => {
    consent.value = null;
  });

  test.each([null, "denied", "granted"] as const)("Web Analytics and Speed Insights mount with consent %s", (value) => {
    consent.value = value;
    const html = renderToStaticMarkup(createElement(AnalyticsRuntime));
    expect(html).toContain("data-web-analytics");
    expect(html).toContain("data-speed-insights");
  });

  test("Web Analytics and Speed Insights send the page address without its query string or fragment", () => {
    const html = renderToStaticMarkup(createElement(AnalyticsRuntime));
    expect(html).toContain('data-web-analytics="" data-sent-url="https://wasfun.lol/zh-TW/membership"');
    expect(html).toContain('data-speed-insights="" data-sent-url="https://wasfun.lol/zh-TW/membership"');
  });

  test.each([
    ["https://wasfun.lol/pick/jinx", "https://wasfun.lol/pick/jinx"],
    ["https://wasfun.lol/membership?checkout=success", "https://wasfun.lol/membership"],
    ["https://wasfun.lol/account?error=auth_callback#top", "https://wasfun.lol/account"],
    ["https://wasfun.lol/ko/pick#offer", "https://wasfun.lol/ko/pick"],
  ])("withoutQueryOrFragment(%s) keeps only %s", (url, expected) => {
    expect(withoutQueryOrFragment({ type: "pageview", url })).toEqual({ type: "pageview", url: expected });
  });

  test("Web Analytics is mounted nowhere else", () => {
    expect(importersOf("@vercel/analytics")).toEqual(["src/components/analytics/AnalyticsRuntime.tsx"]);
  });

  test("Speed Insights is mounted nowhere else", () => {
    expect(importersOf("@vercel/speed-insights")).toEqual(["src/components/analytics/AnalyticsRuntime.tsx"]);
  });
});

describe("ad scripts still require granted consent", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    consent.value = null;
  });

  // AdSlot reads its build flags at module load, so import it after stubbing them.
  async function adSlotMarkup(value: "granted" | "denied" | null): Promise<string> {
    vi.stubEnv("NEXT_PUBLIC_ADS_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_ADSENSE_CLIENT", "ca-pub-0000000000000000");
    vi.resetModules();
    const { AdSlot } = await import("@/components/ads/AdSlot");
    consent.value = value;
    return renderToStaticMarkup(createElement(AdSlot, { slot: "test-slot" }));
  }

  test.each([null, "denied"] as const)("with ads on, no ad unit renders with consent %s", async (value) => {
    expect(await adSlotMarkup(value)).not.toMatch(/adsbygoogle|data-ad-client/);
  });

  test("with ads on, the ad unit renders only after granted consent", async () => {
    expect(await adSlotMarkup("granted")).toContain("adsbygoogle");
  });

  test("the ad partner's script is loaded only by the consent-gated AdSlot", () => {
    expect(importersOf("googlesyndication")).toEqual(["src/components/ads/AdSlot.tsx"]);
  });

  test("the visitor-counting runtime never loads an ad script", () => {
    for (const value of [null, "denied", "granted"] as const) {
      consent.value = value;
      expect(renderToStaticMarkup(createElement(AnalyticsRuntime))).not.toMatch(/adsbygoogle|googlesyndication/);
    }
  });
});

describe("the privacy page discloses the cookieless counting", () => {
  const privacy = (locale: string) =>
    (JSON.parse(readFileSync(path.join(process.cwd(), `messages/${locale}.json`), "utf-8")) as {
      privacy: Record<string, string>;
    }).privacy;

  test.each(routing.locales)("%s names Vercel Web Analytics and Speed Insights and lists Vercel as a provider", (locale) => {
    const copy = privacy(locale);
    expect(copy.s1Body).toContain("Vercel Web Analytics");
    expect(copy.s1Body).toContain("Speed Insights");
    expect(copy.s1Body).toContain("IP");
    expect(copy.s6Body).toContain("Vercel");
  });

  // Declining blocks every ad (shouldLoadAds needs "granted"), so the page must
  // not describe the banner as a personalisation toggle.
  const personalised: Record<string, string> = {
    en: "personalized",
    "zh-TW": "個人化",
    "zh-CN": "个性化",
    ja: "パーソナライズ",
    ko: "맞춤",
  };

  test.each(routing.locales)("%s says declining ads shows no ads, not just non-personalised ones", (locale) => {
    const copy = privacy(locale);
    expect(copy.s3Body).not.toContain(personalised[locale]);
    expect(copy.s7Body).not.toContain(personalised[locale]);
  });

  test("the privacy page's last-updated stamp is not older than the cookieless revision", () => {
    expect(PRIVACY_LAST_UPDATED >= "2026-10-09").toBe(true);
    expect(readFileSync(path.join(process.cwd(), "src/app/[locale]/privacy/page.tsx"), "utf-8")).toContain("PRIVACY_LAST_UPDATED");
  });
});

describe("Google sign-in script timing", () => {
  const render = (deferScript?: boolean) =>
    renderToStaticMarkup(createElement(GoogleSignInButton, { next: "/account", label: "Sign in", deferScript }));

  test("loads right after hydration where sign-in is the page's main action", () => {
    expect(render()).toContain('data-script-strategy="afterInteractive"');
  });

  test("waits for browser idle where the caller defers it", () => {
    expect(render(true)).toContain('data-script-strategy="lazyOnload"');
  });
});
