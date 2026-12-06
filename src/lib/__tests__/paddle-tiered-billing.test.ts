/**
 * Monetization phase M4 (docs/plans/2026-12-06-monetization-and-tiered-plans.md):
 * Paddle sells Member and VIP, monthly, yearly and a one-time 30-day pass,
 * and upgrades Member to VIP in place. Stripe stays as it is.
 *
 * NOT exercised: a real Paddle sandbox (checkout overlay, proration amounts,
 * webhook delivery order for an upgrade) and the Supabase writes.
 */
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { paddleConfig, paddleTierAndInterval, upgradePaddleSubscription, type PaddleSubscription } from "@/lib/billing/paddle";
import { handlePaddleCheckout, handlePaddleUpgrade, handlePaddleWebhook, type PaddleDeps } from "@/lib/billing/paddle-handlers";
import { checkoutEnabled } from "@/lib/billing/config";
import { memoryStore } from "./fixtures/billing-memory-store";

const ENV: Record<string, string | undefined> = {
  NEXT_PUBLIC_WASFUN_CHECKOUT: "on",
  NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  WASFUN_BILLING_PROVIDER: "paddle",
  PADDLE_API_KEY: "pdl_sdbx_apikey_test",
  PADDLE_WEBHOOK_SECRET: "pdl_ntfset_test_secret",
  PADDLE_PRICE_MEMBER_MONTHLY: "pri_m_month",
  PADDLE_PRICE_MEMBER_YEARLY: "pri_m_year",
  PADDLE_PRICE_VIP_MONTHLY: "pri_v_month",
  PADDLE_PRICE_VIP_YEARLY: "pri_v_year",
  PADDLE_PRICE_MEMBER_PASS_30D: "pri_m_pass",
  PADDLE_PRICE_VIP_PASS_30D: "pri_v_pass",
  NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: "test_clienttoken",
  WASFUN_PRICE_MEMBER_MONTHLY: "3.99",
  WASFUN_PRICE_MEMBER_YEARLY: "29.99",
};
const cfg = paddleConfig(ENV)!;
const SECRET = ENV.PADDLE_WEBHOOK_SECRET!;
const now = new Date("2026-12-06T00:00:00Z");
const nowS = now.getTime() / 1000;
const sign = (body: string) => `ts=${nowS};h1=${createHmac("sha256", SECRET).update(`${nowS}:${body}`).digest("hex")}`;
const event = (type: string, data: unknown, at = "2026-12-06T00:00:00Z") =>
  JSON.stringify({ event_id: `evt_${type}_${at}`, event_type: type, occurred_at: at, data });

function sub(price: string, over: Partial<PaddleSubscription> = {}): PaddleSubscription {
  return {
    id: "sub_1",
    status: "active",
    customer_id: "ctm_1",
    custom_data: { user_id: "u1" },
    current_billing_period: { starts_at: "2026-12-06T00:00:00Z", ends_at: "2027-01-06T00:00:00Z" },
    scheduled_change: null,
    items: [{ price: { id: price }, trial_dates: null }],
    ...over,
  };
}

function deps(over: Partial<PaddleDeps> = {}, mem = memoryStore(), current = () => sub("pri_m_month")) {
  const upgrade = vi.fn(async () => {});
  const d: PaddleDeps = {
    enabled: () => checkoutEnabled(ENV),
    config: () => cfg,
    paddle: () => ({ subscription: async () => current(), portalUrl: async () => null, upgrade }),
    store: () => mem.store,
    currentUser: async () => ({ id: "u1", email: "a@b.c" }),
    memberCheck: async () => "not-member",
    tierCheck: async () => "not-member",
    url: (p, l) => `https://wasfun.lol/${l}${p}`,
    now: () => now,
    log: () => {},
    ...over,
  };
  return { d, mem, upgrade };
}
const hook = (body: string) => new Request("https://wasfun.lol/api/billing/paddle-webhook", { method: "POST", body, headers: { "paddle-signature": sign(body) } });
const post = (body: unknown) => new Request("https://wasfun.lol/api/billing/checkout", { method: "POST", body: JSON.stringify(body) });

describe("prices by tier", () => {
  it("maps every configured price to its tier and interval", () => {
    expect(paddleTierAndInterval("pri_m_month", cfg)).toEqual({ tier: "member", interval: "month" });
    expect(paddleTierAndInterval("pri_m_year", cfg)).toEqual({ tier: "member", interval: "year" });
    expect(paddleTierAndInterval("pri_v_month", cfg)).toEqual({ tier: "vip", interval: "month" });
    expect(paddleTierAndInterval("pri_v_year", cfg)).toEqual({ tier: "vip", interval: "year" });
    expect(paddleTierAndInterval("pri_m_pass", cfg)).toEqual({ tier: "member", interval: "pass30d" });
    expect(paddleTierAndInterval("pri_v_pass", cfg)).toEqual({ tier: "vip", interval: "pass30d" });
    expect(paddleTierAndInterval("pri_other", cfg)).toBeNull();
    expect(paddleTierAndInterval(null, cfg)).toBeNull();
    // the member-only config stays readable the old way
    expect(cfg.prices).toEqual({ month: "pri_m_month", year: "pri_m_year" });
  });
});

describe("webhooks grant the tier that was bought", () => {
  it("a VIP subscription's paid transaction grants vip; a Member one grants member", async () => {
    for (const [price, kind] of [["pri_m_month", "member"], ["pri_m_year", "member"], ["pri_v_month", "vip"], ["pri_v_year", "vip"]] as const) {
      const { d, mem } = deps({}, memoryStore(), () => sub(price));
      const res = await handlePaddleWebhook(hook(event("transaction.completed", {
        id: "txn_1", status: "completed", subscription_id: "sub_1", custom_data: { user_id: "u1" },
        billing_period: { starts_at: "2026-12-06T00:00:00Z", ends_at: "2027-01-06T00:00:00Z" },
      })), d);
      expect((await res.json()).result, price).toBe("applied");
      expect(mem.s.ents.get("sub_1")?.kind, price).toBe(kind);
      expect(mem.s.ents.get("sub_1")?.status).toBe("active");
    }
  });

  it("Member → VIP upgrades the same row in place, and an older event cannot undo it", async () => {
    let price = "pri_m_month";
    const { d, mem } = deps({}, memoryStore(), () => sub(price));
    const txn = (id: string) => ({ id, status: "completed", subscription_id: "sub_1", custom_data: { user_id: "u1" },
      billing_period: { starts_at: "2026-12-06T00:00:00Z", ends_at: "2027-01-06T00:00:00Z" } });
    await handlePaddleWebhook(hook(event("transaction.completed", txn("txn_1"), "2026-12-06T00:00:00Z")), d);
    price = "pri_v_month";
    await handlePaddleWebhook(hook(event("subscription.updated", sub(price), "2026-12-06T00:00:10Z")), d);
    await handlePaddleWebhook(hook(event("transaction.completed", txn("txn_2"), "2026-12-06T00:00:11Z")), d);
    expect(mem.s.ents.size).toBe(1);
    expect(mem.s.ents.get("sub_1")?.kind).toBe("vip");
    // the first transaction redelivered late is stale
    price = "pri_m_month";
    const late = await handlePaddleWebhook(hook(event("transaction.completed", txn("txn_1"), "2026-12-06T00:00:00Z")), d);
    expect((await late.json()).result).toBe("stale");
    expect(mem.s.ents.get("sub_1")?.kind).toBe("vip");
  });

  it("a one-time 30-day pass grants exactly 30 days plus 48 h grace, once", async () => {
    const { d, mem } = deps();
    const body = event("transaction.completed", {
      id: "txn_pass", status: "completed", subscription_id: null, custom_data: { user_id: "u1" },
      items: [{ price: { id: "pri_v_pass" } }],
    });
    const first = await handlePaddleWebhook(hook(body), d);
    expect((await first.json()).result).toBe("applied");
    const ent = mem.s.ents.get("txn_pass")!;
    expect(ent.kind).toBe("vip");
    expect(ent.expiresAt).toBe(new Date(now.getTime() + (30 * 24 + 48) * 3600_000).toISOString());
    const retry = await handlePaddleWebhook(hook(body), d);
    expect((await retry.json()).result).toBe("stale");
    expect(mem.s.ents.size).toBe(1);
  });

  it("a one-time transaction for a price we don't sell, or with no user, grants nothing", async () => {
    const { d, mem } = deps();
    await handlePaddleWebhook(hook(event("transaction.completed", { id: "txn_x", status: "completed", subscription_id: null, custom_data: { user_id: "u1" }, items: [{ price: { id: "pri_other" } }] })), d);
    await handlePaddleWebhook(hook(event("transaction.completed", { id: "txn_y", status: "completed", subscription_id: null, custom_data: null, items: [{ price: { id: "pri_m_pass" } }] })), d);
    expect(mem.s.ents.size).toBe(0);
  });
});

describe("checkout by tier", () => {
  it("opens Paddle with the price for the tier and interval asked for", async () => {
    for (const [tier, interval, price] of [["member", "month", "pri_m_month"], ["vip", "year", "pri_v_year"], ["vip", "pass30d", "pri_v_pass"]] as const) {
      const res = await handlePaddleCheckout(post({ tier, interval, locale: "ko" }), deps().d);
      expect(res.status, `${tier}/${interval}`).toBe(200);
      expect((await res.json()).paddle.priceId).toBe(price);
    }
    // no tier: Member, as before
    expect((await (await handlePaddleCheckout(post({ interval: "month" }), deps().d)).json()).paddle.priceId).toBe("pri_m_month");
  });

  it("refuses a price that is not configured, and VIP for someone who already has it", async () => {
    const noPass = paddleConfig({ ...ENV, PADDLE_PRICE_VIP_PASS_30D: "" })!;
    expect((await handlePaddleCheckout(post({ tier: "vip", interval: "pass30d" }), deps({ config: () => noPass }).d)).status).toBe(400);
    expect((await handlePaddleCheckout(post({ tier: "gold", interval: "month" }), deps().d)).status).toBe(400);
    const vip = deps({ tierCheck: async () => "vip", memberCheck: async () => "member" }).d;
    const res = await handlePaddleCheckout(post({ tier: "vip", interval: "month" }), vip);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("already-vip");
  });

  it("a subscribed member asking for VIP is sent to the upgrade, not a second subscription", async () => {
    const mem = memoryStore();
    mem.s.subs.set("sub_1", { status: "active", eventAt: "2026-12-01T00:00:00Z" });
    const { d } = deps({ tierCheck: async () => "member", memberCheck: async () => "member" }, mem);
    const res = await handlePaddleCheckout(post({ tier: "vip", interval: "month" }), d);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("upgrade-available");
  });
});

describe("Member → VIP upgrade", () => {
  const upgradeReq = (body: unknown) => new Request("https://wasfun.lol/api/billing/upgrade", { method: "POST", body: JSON.stringify(body) });

  it("moves the open Member subscription to the VIP price, prorated now", async () => {
    const mem = memoryStore();
    mem.s.subs.set("sub_1", { status: "active", eventAt: "2026-12-01T00:00:00Z", priceId: "pri_m_year", userId: "u1" });
    const { d, upgrade } = deps({ tierCheck: async () => "member" }, mem);
    const res = await handlePaddleUpgrade(upgradeReq({}), d);
    expect(res.status).toBe(200);
    // same interval as the plan being upgraded
    expect(upgrade).toHaveBeenCalledWith("sub_1", "pri_v_year");
  });

  it("refuses signed-out visitors, VIPs, and members without a Member subscription", async () => {
    expect((await handlePaddleUpgrade(upgradeReq({}), deps({ currentUser: async () => null }).d)).status).toBe(401);
    const vip = await handlePaddleUpgrade(upgradeReq({}), deps({ tierCheck: async () => "vip" }).d);
    expect(vip.status).toBe(409);
    expect((await vip.json()).error).toBe("already-vip");
    const none = await handlePaddleUpgrade(upgradeReq({}), deps({ tierCheck: async () => "member" }).d);
    expect(none.status).toBe(409);
    expect((await none.json()).error).toBe("no-member-subscription");
  });

  it("calls Paddle's PATCH /subscriptions with prorated_immediately", async () => {
    const fetchMock = vi.fn(async () => Response.json({ data: {} }));
    vi.stubGlobal("fetch", fetchMock);
    await upgradePaddleSubscription(cfg, "sub_1", "pri_v_month");
    vi.unstubAllGlobals();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://sandbox-api.paddle.com/subscriptions/sub_1");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ items: [{ price_id: "pri_v_month", quantity: 1 }], proration_billing_mode: "prorated_immediately" });
  });
});
