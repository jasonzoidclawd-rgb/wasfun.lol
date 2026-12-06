import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (k: string, v?: Record<string, unknown>) => (v ? `${k}:${Object.values(v).join("/")}` : k),
}));
vi.mock("@/components/auth/GoogleSignInButton", () => ({
  GoogleSignInButton: ({ label }: { label: string }) => createElement("span", { "data-signin": "" }, label),
}));
vi.mock("@/components/auth/EmailOtpSignIn", () => ({
  EmailOtpSignIn: () => createElement("span", { "data-email-otp": "" }),
}));

import { MembershipPricing } from "@/components/membership/MembershipPricing";

type Viewer = "anon" | "free" | "trial" | "member" | "unknown";
const render = (checkout: boolean, viewer: Viewer, month: number | null = 3, year: number | null = 20, trialEligible = true) =>
  renderToStaticMarkup(
    createElement(MembershipPricing, { prices: { currency: "USD", month, year }, checkout, viewer, trialDays: 7, trialEligible, freePlans: 3, signedInPlans: 5 }),
  );

describe("membership pricing", () => {
  test("with checkout off nothing can be bought: no price, no trial, no code", () => {
    const html = render(false, "free");
    expect(html).toContain("soonTitle");
    expect(html).toContain("freeCurrent");
    expect(html).not.toMatch(/haveCode|#code/);
    expect(html).not.toMatch(/startTrial|\$3|\$20|trialChip/);
  });

  test("with checkout on, anonymous visitors sign in first and signed-in visitors start the trial", () => {
    expect(render(true, "anon")).toContain("data-signin");
    expect(render(true, "anon")).toContain("data-email-otp");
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
