import { readFileSync } from "node:fs";
import path from "node:path";
import Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { checkoutEnabled, displayPrices, stripeConfig, TRIAL_DAYS } from "@/lib/billing/config";
import { entitlementFor, syncSubscription, type BillingStore, type SubscriptionSnapshot } from "@/lib/billing/sync";
import { handleCheckout, handlePortal, handleWebhook, type BillingDeps } from "@/lib/billing/handlers";

const ENV = {
  NEXT_PUBLIC_WASFUN_CHECKOUT: "on",
  STRIPE_SECRET_KEY: "sk_test_x",
  STRIPE_WEBHOOK_SECRET: "whsec_test",
  STRIPE_PRICE_MEMBER_MONTHLY: "price_m",
  STRIPE_PRICE_MEMBER_YEARLY: "price_y",
  WASFUN_PRICE_MEMBER_MONTHLY: "3",
  WASFUN_PRICE_MEMBER_YEARLY: "20",
};
const cfg = stripeConfig(ENV)!;
const now = new Date("2026-10-01T00:00:00Z");
const t = (iso: string) => Date.parse(iso) / 1000;

function sub(over: Partial<SubscriptionSnapshot> = {}): SubscriptionSnapshot {
  return { id: "sub_1", customer: "cus_1", status: "active", priceId: "price_m", interval: "month", trialEnd: null,
    currentPeriodEnd: t("2026-11-01T00:00:00Z"), cancelAtPeriodEnd: false, userId: "u1", ...over };
}

function memoryStore() {
  const s = {
    customers: new Map<string, string>(),
    subs: new Map<string, { entitlementId: string | null; lastEventAt: string | null; status?: string }>(),
    ents: new Map<string, { status: string; expiresAt: string | null; userId: string }>(),
  };
  const store: BillingStore & { customerFor(u: string): Promise<string | null>; hasSubscriptionHistory(u: string): Promise<boolean> } = {
    async userForCustomer(c) { return [...s.customers].find(([, v]) => v === c)?.[0] ?? null; },
    async customerFor(u) { return s.customers.get(u) ?? null; },
    async linkCustomer(u, c) { s.customers.set(u, c); },
    async hasSubscriptionHistory() { return s.subs.size > 0; },
    async getSubscription(id) { return s.subs.get(id) ?? null; },
    async upsertSubscription(r) { s.subs.set(r.id, { entitlementId: r.entitlementId, lastEventAt: r.lastEventAt, status: r.status }); },
    async insertEntitlement(userId, target) { const id = `e${s.ents.size + 1}`; s.ents.set(id, { ...target, userId }); return id; },
    async updateEntitlement(id, target) { s.ents.set(id, { ...s.ents.get(id)!, ...target }); },
  };
  return { s, store };
}

describe("configuration", () => {
  it("is off unless the flag is exactly on and Stripe and prices are all set", () => {
    expect(checkoutEnabled(ENV)).toBe(true);
    expect(checkoutEnabled({ ...ENV, NEXT_PUBLIC_WASFUN_CHECKOUT: "true" })).toBe(false);
    expect(checkoutEnabled({ ...ENV, STRIPE_SECRET_KEY: "" })).toBe(false);
    expect(checkoutEnabled({ ...ENV, STRIPE_PRICE_MEMBER_YEARLY: undefined })).toBe(false);
    expect(checkoutEnabled({ ...ENV, WASFUN_PRICE_MEMBER_YEARLY: undefined })).toBe(false);
    expect(checkoutEnabled({})).toBe(false);
    expect(displayPrices(ENV)).toEqual({ currency: "USD", month: 3, year: 20 });
  });
});

describe("subscription → entitlement", () => {
  it("keeps access through the trial and the paid period, with grace", () => {
    expect(entitlementFor(sub({ status: "trialing", trialEnd: t("2026-10-08T00:00:00Z") }), now)).toEqual({ status: "active", expiresAt: "2026-10-10T00:00:00.000Z" });
    expect(entitlementFor(sub(), now)).toEqual({ status: "active", expiresAt: "2026-11-03T00:00:00.000Z" });
    expect(entitlementFor(sub({ status: "past_due" }), now)?.status).toBe("active");
  });

  it("revokes on cancel, unpaid and expired checkout; grants nothing before payment", () => {
    for (const status of ["canceled", "unpaid", "incomplete_expired"]) expect(entitlementFor(sub({ status }), now)?.status).toBe("revoked");
    expect(entitlementFor(sub({ status: "incomplete" }), now)).toBeNull();
  });

  it("creates one entitlement per subscription and moves it, ignoring out-of-order events", async () => {
    const { s, store } = memoryStore();
    expect(await syncSubscription(store, sub({ status: "trialing", trialEnd: t("2026-10-08T00:00:00Z") }), new Date("2026-10-01T00:00:00Z"), now)).toBe("applied");
    expect(await syncSubscription(store, sub(), new Date("2026-10-08T00:00:00Z"), now)).toBe("applied");
    expect(s.ents.size).toBe(1);
    expect(s.ents.get("e1")).toMatchObject({ status: "active", expiresAt: "2026-11-03T00:00:00.000Z", userId: "u1" });
    // a late, older "trialing" event must not roll the member back
    expect(await syncSubscription(store, sub({ status: "trialing" }), new Date("2026-10-02T00:00:00Z"), now)).toBe("stale");
    expect(await syncSubscription(store, sub({ status: "canceled" }), new Date("2026-10-20T00:00:00Z"), now)).toBe("applied");
    expect(s.ents.get("e1")?.status).toBe("revoked");
    expect(s.ents.size).toBe(1);
  });

  it("finds the user through the customer when metadata is missing, and drops unknown customers", async () => {
    const { store } = memoryStore();
    expect(await syncSubscription(store, sub({ userId: null }), now, now)).toBe("no-user");
    await store.linkCustomer("u1", "cus_1");
    expect(await syncSubscription(store, sub({ userId: null }), now, now)).toBe("applied");
  });
});

function deps(over: Partial<BillingDeps> = {}, mem = memoryStore()) {
  const stripe = new Stripe("sk_test_x");
  const created: Record<string, unknown>[] = [];
  vi.spyOn(stripe.customers, "create").mockResolvedValue({ id: "cus_new" } as never);
  vi.spyOn(stripe.checkout.sessions, "create").mockImplementation(async (p: unknown) => {
    created.push(p as Record<string, unknown>);
    return { url: "https://checkout.stripe.test/s" } as never;
  });
  vi.spyOn(stripe.billingPortal.sessions, "create").mockResolvedValue({ url: "https://billing.stripe.test/p" } as never);
  const d: BillingDeps = {
    enabled: () => checkoutEnabled(ENV),
    config: () => cfg,
    stripe: () => stripe,
    store: () => mem.store,
    currentUser: async () => ({ id: "u1", email: "a@b.c" }),
    isMember: async () => false,
    url: (p, l) => `https://wasfun.lol${l === "en" ? "" : `/${l}`}${p}`,
    now: () => now,
    ...over,
  };
  return { d, created, mem, stripe };
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://x/api/billing/checkout", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers });

describe("checkout", () => {
  it("404s while checkout is off", async () => {
    expect((await handleCheckout(post({ interval: "year" }), deps({ enabled: () => false }).d)).status).toBe(404);
  });

  it("requires a signed-in non-member and a known interval", async () => {
    expect((await handleCheckout(post({ interval: "week" }), deps().d)).status).toBe(400);
    expect((await handleCheckout(post({ interval: "year" }), deps({ currentUser: async () => null }).d)).status).toBe(401);
    expect((await handleCheckout(post({ interval: "year" }), deps({ isMember: async () => true }).d)).status).toBe(409);
  });

  it("creates a subscription session with the configured price and a first-time trial", async () => {
    const { d, created, mem } = deps();
    const res = await handleCheckout(post({ interval: "year", locale: "zh-CN" }), d);
    expect(await res.json()).toEqual({ url: "https://checkout.stripe.test/s", trial: true });
    expect(created[0]).toMatchObject({
      mode: "subscription",
      customer: "cus_new",
      client_reference_id: "u1",
      line_items: [{ price: "price_y", quantity: 1 }],
      subscription_data: { metadata: { user_id: "u1" }, trial_period_days: TRIAL_DAYS },
      locale: "zh",
      success_url: "https://wasfun.lol/zh-CN/membership?checkout=success",
    });
    expect(mem.s.customers.get("u1")).toBe("cus_new");
  });

  it("gives no second trial to an account that has subscribed before", async () => {
    const mem = memoryStore();
    await syncSubscription(mem.store, sub({ status: "canceled" }), now, now);
    const { d, created } = deps({}, mem);
    expect(await (await handleCheckout(post({ interval: "month" }), d)).json()).toMatchObject({ trial: false });
    expect((created[0].subscription_data as Record<string, unknown>).trial_period_days).toBeUndefined();
  });
});

describe("portal", () => {
  it("opens the customer portal for a known customer only", async () => {
    const mem = memoryStore();
    expect((await handlePortal(post({}), deps({}, mem).d)).status).toBe(404);
    await mem.store.linkCustomer("u1", "cus_1");
    expect(await (await handlePortal(post({}), deps({}, mem).d)).json()).toEqual({ url: "https://billing.stripe.test/p" });
  });
});

describe("webhook", () => {
  const stripeSub = (status: string) => ({
    id: "sub_1", object: "subscription", customer: "cus_1", status, cancel_at_period_end: false, trial_end: null,
    metadata: { user_id: "u1" },
    items: { data: [{ price: { id: "price_m" }, current_period_end: t("2026-11-01T00:00:00Z") }] },
  });
  const signed = (event: unknown, stripe: Stripe, secret = "whsec_test") => {
    const payload = JSON.stringify(event);
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
    return new Request("http://x/api/billing/webhook", { method: "POST", body: payload, headers: { "stripe-signature": header } });
  };

  it("rejects unsigned and wrongly signed events", async () => {
    const { d, stripe } = deps();
    expect((await handleWebhook(new Request("http://x", { method: "POST", body: "{}" }), d)).status).toBe(400);
    const ev = { id: "evt", type: "customer.subscription.updated", created: t("2026-10-01T00:00:00Z"), data: { object: stripeSub("active") } };
    expect((await handleWebhook(signed(ev, stripe, "whsec_wrong"), d)).status).toBe(400);
  });

  it("grants and then revokes membership from signed subscription events", async () => {
    const { d, stripe, mem } = deps();
    const ev = (status: string, at: string) => ({ id: `evt_${status}`, type: "customer.subscription.updated", created: t(at), data: { object: stripeSub(status) } });
    expect(await (await handleWebhook(signed(ev("active", "2026-10-01T00:00:00Z"), stripe), d)).json()).toEqual({ received: true, result: "applied" });
    expect([...mem.s.ents.values()][0]).toMatchObject({ status: "active", userId: "u1" });
    await handleWebhook(signed({ ...ev("canceled", "2026-10-05T00:00:00Z"), type: "customer.subscription.deleted" }, stripe), d);
    expect([...mem.s.ents.values()][0].status).toBe("revoked");
  });

  it("answers 500 when storage fails, so Stripe retries", async () => {
    const mem = memoryStore();
    mem.store.upsertSubscription = async () => { throw new Error("db down"); };
    const { d, stripe } = deps({}, mem);
    const ev = { id: "evt", type: "customer.subscription.created", created: t("2026-10-01T00:00:00Z"), data: { object: stripeSub("trialing") } };
    expect((await handleWebhook(signed(ev, stripe), d)).status).toBe(500);
  });

  it("is off without a webhook secret", async () => {
    const { d } = deps({ config: () => ({ ...cfg, webhookSecret: null }) });
    expect((await handleWebhook(post("{}"), d)).status).toBe(404);
  });
});

describe("schema", () => {
  it("keeps billing tables user-read-only under RLS", () => {
    const sql = readFileSync(path.join(process.cwd(), "supabase/migrations/20260927_stripe_billing.sql"), "utf-8");
    expect(sql.match(/enable row level security/g)).toHaveLength(2);
    expect(sql).not.toMatch(/for (insert|update|delete|all)/i);
  });
});
