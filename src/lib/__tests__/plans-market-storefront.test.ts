/**
 * Monetization phase M5 (docs/plans/2026-12-06-monetization-and-tiered-plans.md):
 * /plans sells Member and VIP by market, takes prepaid codes inline, and
 * /admin/vitals reports Paddle revenue that Neon never sees.
 */
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, test, vi } from "vitest";
import { marketCheckoutProfile } from "@/lib/plans/market-rails";
import { PLAN_FEATURES, planCatalog } from "@/lib/plans/config";
import { paddleRevenue } from "@/lib/vitals/revenue";

const read = (f: string) => readFileSync(f, "utf8");

describe("checkout profile by market", () => {
  test("Mainland China: Alipay, the pass first and the code box up front, email sign-in first", () => {
    const p = marketCheckoutProfile("CN", "zh-CN");
    expect(p.checkoutAvailable).toBe(true);
    expect(p.wallets).toContain("Alipay");
    expect(p.passFirst).toBe(true);
    expect(p.redeemFirst).toBe(true);
    expect(p.emailOtpFirst).toBe(true);
  });

  test("Korea: KRW wallets, cards", () => {
    const p = marketCheckoutProfile("KR", "ko");
    expect(p.wallets).toEqual(expect.arrayContaining(["KakaoPay", "Naver Pay"]));
    expect(p.passFirst).toBe(false);
  });

  test("PPP markets lead with the 30-day pass", () => {
    for (const c of ["TR", "VN", "BR", "MX"]) {
      const p = marketCheckoutProfile(c, "en");
      expect(p.passFirst, c).toBe(true);
      expect(p.checkoutAvailable, c).toBe(true);
    }
  });

  test("sanctioned rails: no checkout button, codes only", () => {
    for (const c of ["RU", "BY"]) {
      const p = marketCheckoutProfile(c, "ru");
      expect(p.checkoutAvailable, c).toBe(false);
      expect(p.redeemFirst, c).toBe(true);
    }
  });

  test("EEA gets local wallets, and an unknown country the default cards and wallets", () => {
    expect(marketCheckoutProfile("PL", "pl").wallets).toContain("BLIK");
    expect(marketCheckoutProfile("NL", "en").wallets).toContain("iDEAL");
    const unknown = marketCheckoutProfile(null, "en");
    expect(unknown.checkoutAvailable).toBe(true);
    expect(unknown.passFirst).toBe(false);
  });
});

describe("the ladder on /plans (owner decision 2026-12-06)", () => {
  test("Member lists the gated depth; the old promise that nothing is locked is gone", () => {
    expect(PLAN_FEATURES.member).toEqual(expect.arrayContaining(["noAds", "highRank", "pickRounds", "allCombos"]));
    expect(PLAN_FEATURES.vip).toEqual(expect.arrayContaining(["everythingMember", "overlayFull"]));
    for (const f of readdirSync("messages")) {
      const plans = JSON.parse(read(`messages/${f}`)).plans;
      for (const key of ["highRank", "pickRounds", "allCombos"]) expect(plans.features[key], `${f} ${key}`).toBeTruthy();
      for (const key of ["intervalMonth", "intervalYear", "intervalPass", "buy", "upgrade", "reviewUpgrade", "confirmUpgrade", "cancelUpgrade", "termConflict", "upgradeChanged", "currentPlan", "redeemTitle", "redeemCta", "redeemOnly"]) {
        expect(plans[key], `${f} ${key}`).toBeTruthy();
      }
    }
    expect(JSON.parse(read("messages/en.json")).plans.freeParity).not.toMatch(/never lock a grade or a number/);
  });

  test("pass prices are configuration, and absent unless set", () => {
    const env = { WASFUN_PRICE_MEMBER_MONTHLY: "3.99", WASFUN_PRICE_VIP_MONTHLY: "6.99" };
    expect(planCatalog(env)!.tiers.find((t) => t.id === "vip")!.pass30d).toBeNull();
    const priced = planCatalog({ ...env, WASFUN_PRICE_VIP_PASS_30D: "7.99" })!;
    expect(priced.tiers.find((t) => t.id === "vip")!.pass30d).toBe(7.99);
  });

  test("the storefront buys through the billing routes and redeems codes inline", () => {
    const src = read("src/components/plans/PlansStorefront.tsx");
    expect(src).toContain("startPurchase(");
    expect(src).toContain("confirmUpgrade(");
    expect(src).toContain("/api/invites/redeem");
    expect(src).toContain("PricePreview");
    expect(read("src/app/[locale]/plans/page.tsx")).toContain("<PlansStorefront");
  });
});

describe("Paddle revenue in /admin/vitals", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  test("not connected without an API key", async () => {
    vi.stubEnv("PADDLE_API_KEY", "");
    expect(await paddleRevenue(30, Date.parse("2026-12-06T00:00:00Z"))).toEqual({ status: "not-connected" });
  });

  test("sums completed transactions per currency from Paddle's minor units", async () => {
    vi.stubEnv("PADDLE_API_KEY", "pdl_live_apikey_x");
    vi.stubEnv("NEXT_PUBLIC_PADDLE_ENV", "production");
    const fetchMock = vi.fn(async () => Response.json({
      data: [
        { currency_code: "USD", details: { totals: { grand_total: "399" } } },
        { currency_code: "USD", details: { totals: { grand_total: "2999" } } },
        { currency_code: "KRW", details: { totals: { grand_total: "5900" } } },
      ],
      meta: { pagination: { has_more: false } },
    }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await paddleRevenue(30, Date.parse("2026-12-06T00:00:00Z"));
    expect(r.status).toBe("ok");
    expect(r.status === "ok" && r.value).toBe("KRW 5,900 + USD 33.98");
    const url = String((fetchMock.mock.calls[0] as unknown as [string])[0]);
    expect(url).toContain("https://api.paddle.com/transactions?");
    expect(url).toContain("status=completed");
  });

  test("Neon's copy leaves out both membership providers and the owner's site review", () => {
    expect(read("src/lib/vitals/readable.ts")).toMatch(/revenue: \["stripe", "paddle", "adsenseSite"\]/);
  });
});
