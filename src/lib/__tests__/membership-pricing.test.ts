import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (k: string, v?: Record<string, unknown>) => (v ? `${k}:${Object.values(v).join("/")}` : k),
}));
vi.mock("@/components/auth/GoogleSignInButton", () => ({
  GoogleSignInButton: ({ label }: { label: string }) => createElement("span", { "data-signin": "" }, label),
}));

import { MembershipPricing } from "@/components/membership/MembershipPricing";

type Viewer = "anon" | "free" | "trial" | "member" | "unknown";
const render = (checkout: boolean, viewer: Viewer, month: number | null = 3, year: number | null = 20, trialEligible = true) =>
  renderToStaticMarkup(
    createElement(MembershipPricing, { prices: { currency: "USD", month, year }, checkout, viewer, trialDays: 7, trialEligible, freePlans: 3, signedInPlans: 5 }),
  );

describe("membership pricing", () => {
  afterEach(() => vi.unstubAllEnvs());

  test("the ads rows show only when ads are built in", () => {
    vi.stubEnv("NEXT_PUBLIC_ADS_ENABLED", "");
    expect(render(false, "free")).not.toMatch(/freeAds|memberAds/);
    vi.stubEnv("NEXT_PUBLIC_ADS_ENABLED", "true");
    const html = render(false, "free");
    expect(html).toContain("freeAds");
    expect(html).toContain("memberAds");
  });

  test("the Advisor line names the overlay only while its download is open", () => {
    vi.stubEnv("NEXT_PUBLIC_WASFUN_OVERLAY_DOWNLOAD", "");
    const web = render(false, "free");
    expect(web).toContain("memberAdvisorWeb");
    expect(web).not.toMatch(/memberAdvisor</);
    vi.stubEnv("NEXT_PUBLIC_WASFUN_OVERLAY_DOWNLOAD", "on");
    const both = render(false, "free");
    expect(both).toMatch(/memberAdvisor</);
    expect(both).not.toContain("memberAdvisorWeb");
  });

  test("with checkout off nothing can be bought: no price, no trial, codes instead", () => {
    const html = render(false, "free");
    expect(html).toContain("soonTitle");
    expect(html).toContain("haveCode");
    expect(html).not.toMatch(/startTrial|\$3|\$20|trialChip/);
  });

  test("with checkout on, anonymous visitors sign in first and signed-in visitors start the trial", () => {
    expect(render(true, "anon")).toContain("data-signin");
    const html = render(true, "free");
    expect(html).toContain("startTrial:7");
    expect(html).toContain("$20.00");
    expect(html).toContain("yearlySave:44");
  });

  test("returning subscribers are not promised a trial", () => {
    const html = render(true, "free", 3, 20, false);
    expect(html).toContain("subscribe");
    expect(html).toContain("noTrialFine");
    expect(html).not.toMatch(/startTrial|trialChip|trialFine:/);
  });

  test("an unknown membership state offers nothing to buy", () => {
    const html = render(true, "unknown");
    expect(html).toContain("unknownViewer");
    expect(html).not.toMatch(/startTrial|subscribe|data-signin/);
  });

  test("a comped trial holder may upgrade", () => {
    const html = render(true, "trial");
    expect(html).toContain("startTrial:7");
    expect(html).toContain("trialHolder");
  });

  test("members get no purchase button", () => {
    const html = render(true, "member");
    expect(html).toContain("youreMember");
    expect(html).not.toContain("startTrial");
  });

  test("an unpriced environment never shows checkout, even with the flag on", () => {
    expect(render(true, "free", null, null)).not.toContain("startTrial");
  });
});
