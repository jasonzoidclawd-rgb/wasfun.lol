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

import { MembershipPricing } from "@/components/membership/MembershipPricing";

const render = (checkout: boolean, viewer: "anon" | "free" | "member", month: number | null = 3, year: number | null = 20) =>
  renderToStaticMarkup(
    createElement(MembershipPricing, { prices: { currency: "USD", month, year }, checkout, viewer, trialDays: 7, freePlans: 3, signedInPlans: 5 }),
  );

describe("membership pricing", () => {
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

  test("members get no purchase button", () => {
    const html = render(true, "member");
    expect(html).toContain("youreMember");
    expect(html).not.toContain("startTrial");
  });

  test("an unpriced environment never shows checkout, even with the flag on", () => {
    expect(render(true, "free", null, null)).not.toContain("startTrial");
  });
});
