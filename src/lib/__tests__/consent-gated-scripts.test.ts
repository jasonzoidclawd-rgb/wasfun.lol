import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

/**
 * Third-party scripts added for page speed must not widen what loads without
 * consent or delay a page's main action: Speed Insights renders only behind
 * the analytics consent decision, and the Google sign-in script is deferred
 * only where signing in is secondary.
 */
const consent = vi.hoisted(() => ({ value: null as "granted" | "denied" | null }));

vi.mock("@/lib/ads/useAdConsent", () => ({ useAdConsent: () => consent.value }));
vi.mock("@vercel/speed-insights/next", () => ({
  SpeedInsights: () => createElement("i", { "data-speed-insights": "" }),
}));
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

describe("Speed Insights consent gate", () => {
  beforeEach(() => {
    consent.value = null;
  });

  test.each([null, "denied"] as const)("does not load with consent %s", (value) => {
    consent.value = value;
    expect(renderToStaticMarkup(createElement(AnalyticsRuntime, { vercelInsights: true }))).not.toContain("data-speed-insights");
  });

  test("loads after granted consent", () => {
    consent.value = "granted";
    expect(renderToStaticMarkup(createElement(AnalyticsRuntime, { vercelInsights: true }))).toContain("data-speed-insights");
  });

  test("does not load off Vercel, where its endpoint does not exist", () => {
    consent.value = "granted";
    expect(renderToStaticMarkup(createElement(AnalyticsRuntime, { vercelInsights: false }))).not.toContain("data-speed-insights");
  });

  test("is mounted nowhere else", () => {
    const importers = execFileSync("git", ["grep", "-l", "@vercel/speed-insights", "--", "src"], { encoding: "utf8" })
      .trim()
      .split("\n")
      .filter((f) => !f.includes("__tests__"));
    expect(importers).toEqual(["src/components/analytics/AnalyticsRuntime.tsx"]);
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

describe("Vercel Web Analytics", () => {
  // Cookieless visitor counting (owner decision 2026-10-09) is the one script
  // that runs without consent; it must stay that one package, mounted once.
  test("is mounted once, in the locale layout", () => {
    const importers = execFileSync("git", ["grep", "-l", "@vercel/analytics", "--", "src"], { encoding: "utf8" })
      .trim()
      .split("\n")
      .filter((f) => !f.includes("__tests__"));
    expect(importers).toEqual(["src/app/[locale]/layout.tsx"]);
  });

  test("mounts only in a Vercel build (self-hosted servers have no /_vercel endpoint)", () => {
    const layout = readFileSync("src/app/[locale]/layout.tsx", "utf8");
    expect(layout).toMatch(/\{onVercel \? <Analytics \/> : null\}/);
    expect(layout).toContain("<AnalyticsRuntime vercelInsights={onVercel} />");
    expect(layout).toMatch(/const onVercel = process\.env\.VERCEL === "1"/);
  });
});

describe("Microsoft Clarity", () => {
  // Session recordings load only through the analytics wrapper, which keeps
  // them off until NEXT_PUBLIC_CLARITY_PROJECT_ID is set and honours "denied".
  test("is loaded only by src/lib/analytics.ts", () => {
    const importers = execFileSync("git", ["grep", "-l", "clarity.ms", "--", "src"], { encoding: "utf8" })
      .trim()
      .split("\n")
      .filter((f) => !f.includes("__tests__"));
    expect(importers).toEqual(["src/lib/analytics.ts"]);
  });
});

describe("Google Analytics 4", () => {
  // The Google Tag Manager container (which holds the GA4 tag) loads only
  // through the analytics wrapper: off until NEXT_PUBLIC_GTM_CONTAINER_ID is
  // set, honouring a stored "denied".
  test("is loaded only by src/lib/analytics.ts", () => {
    const importers = execFileSync("git", ["grep", "-l", "googletagmanager.com", "--", "src"], { encoding: "utf8" })
      .trim()
      .split("\n")
      .filter((f) => !f.includes("__tests__"));
    expect(importers).toEqual(["src/lib/analytics.ts"]);
  });

  test("the wrapper no longer uses direct gtag.js or the GA measurement id", () => {
    const source = readFileSync("src/lib/analytics.ts", "utf8");
    expect(source).not.toContain("gtag/js");
    expect(source).not.toContain("NEXT_PUBLIC_GA_MEASUREMENT_ID");
  });

  test("is started from the analytics runtime", () => {
    expect(readFileSync("src/components/analytics/AnalyticsRuntime.tsx", "utf8")).toContain("enableGoogleAnalytics()");
  });
});
