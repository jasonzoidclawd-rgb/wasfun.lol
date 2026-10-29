import { readFileSync } from "node:fs";
import path from "node:path";
import Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { checkoutEnabled, displayPrices, stripeConfig, TRIAL_DAYS } from "@/lib/billing/config";
import { entitlementFor, MissingUserError, syncSubscription, type SubscriptionSnapshot } from "@/lib/billing/sync";
import { handleCheckout, handlePortal, handleWebhook, type BillingDeps } from "@/lib/billing/handlers";

const ENV: Record<string, string | undefined> = {
  NEXT_PUBLIC_WASFUN_CHECKOUT: "on",
  NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service",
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
    currentPeriodEnd: t("2026-11-01T00:00:00Z"), cancelAtPeriodEnd: false, userId: "u1", paid: true, ...over };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * In-memory store with the same guarantees the SQL gives (unique link per
 * subscription, updates guarded by event time, admin revokes sticky), and an
 * await between steps so concurrent calls genuinely interleave.
 */
function memoryStore() {
  type Ent = { status: string; expiresAt: string | null; userId: string; eventAt: string; revokedBy: string | null };
  const s = {
    customers: new Map<string, string>(),
    subs: new Map<string, { status: string; eventAt: string }>(),
    ents: new Map<string, Ent>(), // key: subscription id
    users: new Set(["u1"]),
  };
  const store: ReturnType<BillingDeps["store"]> = {
    async userForCustomer(c) { await tick(); return [...s.customers].find(([, v]) => v === c)?.[0] ?? null; },
    async customerFor(u) { await tick(); return s.customers.get(u) ?? null; },
    async linkCustomer(u, c) { await tick(); if (!s.users.has(u)) throw new MissingUserError(u); s.customers.set(u, c); },
    async hasSubscriptionHistory(u) { await tick(); return [...s.subs.values()].length > 0 && s.customers.has(u); },
    async hasOpenSubscription() { await tick(); return [...s.subs.values()].some((x) => ["trialing", "active", "past_due", "incomplete"].includes(x.status)); },
    async recordSubscription(r) {
      await tick();
      const cur = s.subs.get(r.id);
      const terminal = ["canceled", "unpaid", "incomplete_expired"].includes(r.status);
      if (!cur || cur.eventAt < r.eventAt || (terminal && cur.eventAt === r.eventAt)) s.subs.set(r.id, { status: r.status, eventAt: r.eventAt });
    },
    async applyEntitlement(userId, subId, target, at) {
      if (target.action === "hold") return "applied";
      await tick();
      const cur = s.ents.get(subId);
      if (target.action === "grant") {
        if (!cur) { s.ents.set(subId, { status: "active", expiresAt: target.expiresAt, userId, eventAt: at, revokedBy: null }); return "applied"; }
        await tick();
        if (cur.eventAt < at && cur.revokedBy !== "admin") { Object.assign(cur, { status: "active", expiresAt: target.expiresAt, eventAt: at, revokedBy: null }); return "applied"; }
        return "stale";
      }
      // no row yet: leave a revoked one so an older grant arriving later is stale
      if (!cur) { s.ents.set(subId, { status: "revoked", expiresAt: target.at, userId, eventAt: at, revokedBy: "billing" }); return "applied"; }
      if (cur.eventAt <= at && cur.revokedBy !== "admin") { Object.assign(cur, { status: "revoked", expiresAt: target.at, eventAt: at, revokedBy: "billing" }); return "applied"; }
      return "stale";
    },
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
    // a purchase must be able to END in a membership: webhook secret and service key are required
    expect(checkoutEnabled({ ...ENV, STRIPE_WEBHOOK_SECRET: undefined })).toBe(false);
    expect(checkoutEnabled({ ...ENV, SUPABASE_SERVICE_ROLE_KEY: undefined })).toBe(false);
  });

  it("keeps the webhook and portal configured when checkout is switched off by removing a price", () => {
    const cfg2 = stripeConfig({ ...ENV, STRIPE_PRICE_MEMBER_YEARLY: undefined });
    expect(cfg2).not.toBeNull();
    expect(cfg2!.webhookSecret).toBe("whsec_test");
    expect(checkoutEnabled({ ...ENV, STRIPE_PRICE_MEMBER_YEARLY: undefined })).toBe(false);
    expect(displayPrices(ENV)).toEqual({ currency: "USD", month: 3, year: 20 });
  });
});

describe("subscription → entitlement", () => {
  it("grants through the trial and the paid period, with grace", () => {
    expect(entitlementFor(sub({ status: "trialing", trialEnd: t("2026-10-08T00:00:00Z") }), now)).toEqual({ action: "grant", expiresAt: "2026-10-10T00:00:00.000Z" });
    expect(entitlementFor(sub(), now)).toEqual({ action: "grant", expiresAt: "2026-11-03T00:00:00.000Z" });
  });

  it("extends an active subscription only when the event proves payment", () => {
    // renewal: Stripe sends `active` with the new period end before it charges the invoice
    expect(entitlementFor(sub({ paid: false, currentPeriodEnd: t("2026-12-01T00:00:00Z") }), now)).toEqual({ action: "hold" });
    expect(entitlementFor(sub({ paid: undefined }), now)).toEqual({ action: "hold" });
    // a trial needs no payment
    expect(entitlementFor(sub({ status: "trialing", paid: false, trialEnd: t("2026-10-08T00:00:00Z") }), now).action).toBe("grant");
  });

  it("holds on past_due: never extends into the period that was not paid", () => {
    expect(entitlementFor(sub({ status: "past_due", currentPeriodEnd: t("2027-10-01T00:00:00Z") }), now)).toEqual({ action: "hold" });
    expect(entitlementFor(sub({ status: "incomplete" }), now)).toEqual({ action: "hold" });
  });

  it("revokes on cancel, unpaid, expired checkout and pause", () => {
    for (const status of ["canceled", "unpaid", "incomplete_expired", "paused"]) expect(entitlementFor(sub({ status }), now).action).toBe("revoke");
  });

  it("creates at most one entitlement per subscription, even under concurrent webhooks", async () => {
    const { s, store } = memoryStore();
    const trialing = sub({ status: "trialing", trialEnd: t("2026-10-08T00:00:00Z") });
    await Promise.all([
      syncSubscription(store, trialing, new Date("2026-10-01T00:00:00Z"), now),
      syncSubscription(store, trialing, new Date("2026-10-01T00:00:01Z"), now),
    ]);
    expect(s.ents.size).toBe(1);
    await syncSubscription(store, sub({ status: "canceled" }), new Date("2026-10-05T00:00:00Z"), now);
    expect([...s.ents.values()].every((e) => e.status === "revoked")).toBe(true);
  });

  it("applies events in order: older events are stale, and a cancel wins a same-second tie", async () => {
    const { s, store } = memoryStore();
    expect(await syncSubscription(store, sub(), new Date("2026-10-08T00:00:00Z"), now)).toBe("applied");
    expect(await syncSubscription(store, sub({ status: "trialing" }), new Date("2026-10-02T00:00:00Z"), now)).toBe("stale");
    expect(await syncSubscription(store, sub({ status: "canceled" }), new Date("2026-10-20T00:00:00Z"), now)).toBe("applied");
    // an "active" event stamped in the same second as the cancel does not revive access
    expect(await syncSubscription(store, sub(), new Date("2026-10-20T00:00:00Z"), now)).toBe("stale");
    expect(s.ents.get("sub_1")?.status).toBe("revoked");
  });

  it("keeps a cancellation that arrives before the grant it follows", async () => {
    const { s, store } = memoryStore();
    expect(await syncSubscription(store, sub({ status: "canceled" }), new Date("2026-10-05T00:00:00Z"), now)).toBe("applied");
    expect(await syncSubscription(store, sub(), new Date("2026-10-01T00:00:00Z"), now)).toBe("stale");
    expect(s.ents.get("sub_1")?.status).toBe("revoked");
  });

  it("records a terminal status that ties with an earlier one in the same second", async () => {
    const { s, store } = memoryStore();
    await syncSubscription(store, sub({ status: "past_due" }), new Date("2026-10-05T00:00:00Z"), now);
    await syncSubscription(store, sub({ status: "canceled" }), new Date("2026-10-05T00:00:00Z"), now);
    expect(s.subs.get("sub_1")?.status).toBe("canceled");
  });

  it("never re-activates a row an admin revoked", async () => {
    const { s, store } = memoryStore();
    await syncSubscription(store, sub(), new Date("2026-10-01T00:00:00Z"), now);
    s.ents.get("sub_1")!.revokedBy = "admin";
    s.ents.get("sub_1")!.status = "revoked";
    expect(await syncSubscription(store, sub(), new Date("2026-11-01T00:00:00Z"), now)).toBe("stale");
    expect(s.ents.get("sub_1")?.status).toBe("revoked");
  });

  it("finds the user through the customer when metadata is missing, drops unknown customers, and acks deleted users", async () => {
    const { s, store } = memoryStore();
    expect(await syncSubscription(store, sub({ userId: null }), now, now)).toBe("no-user");
    await store.linkCustomer("u1", "cus_1");
    expect(await syncSubscription(store, sub({ userId: null }), now, now)).toBe("applied");
    s.users.delete("u1");
    expect(await syncSubscription(store, sub(), new Date("2026-10-02T00:00:00Z"), now)).toBe("no-user");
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
    memberCheck: async () => "not-member",
    url: (p, l) => `https://wasfun.lol${l === "en" ? "" : `/${l}`}${p}`,
    now: () => now,
    log: () => {},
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
    expect((await handleCheckout(post({ interval: "year" }), deps({ memberCheck: async () => "member" }).d)).status).toBe(409);
    // fail closed when the membership lookup fails
    expect((await handleCheckout(post({ interval: "year" }), deps({ memberCheck: async () => "unknown" }).d)).status).toBe(503);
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
      success_url: "https://wasfun.lol/zh-CN/account?checkout=success",
    });
    expect(mem.s.customers.get("u1")).toBe("cus_new");
  });

  it("gives no second trial to an account that has subscribed before", async () => {
    const mem = memoryStore();
    await mem.store.linkCustomer("u1", "cus_1");
    await syncSubscription(mem.store, sub({ status: "canceled" }), now, now);
    const { d, created } = deps({}, mem);
    expect(await (await handleCheckout(post({ interval: "month" }), d)).json()).toMatchObject({ trial: false });
    expect((created[0].subscription_data as Record<string, unknown>).trial_period_days).toBeUndefined();
  });

  it("refuses a second subscription while one is open, and ignores unknown locales", async () => {
    const mem = memoryStore();
    await syncSubscription(mem.store, sub({ status: "trialing", trialEnd: t("2026-10-08T00:00:00Z") }), now, now);
    expect(await (await handleCheckout(post({ interval: "month" }), deps({}, mem).d)).json()).toEqual({ error: "already-subscribed" });
    const { d, created } = deps();
    await handleCheckout(post({ interval: "month", locale: "constructor" }), d);
    expect(created[0].locale).toBe("en");
  });

  it("uses an idempotency key per user when creating the Stripe customer", async () => {
    const { d, stripe } = deps();
    await handleCheckout(post({ interval: "month" }), d);
    expect((vi.mocked(stripe.customers.create).mock.calls[0] as unknown[])[1]).toEqual({ idempotencyKey: "customer:u1" });
  });

  it("gives two checkouts from the same account the same session key", async () => {
    const { d, stripe } = deps();
    await handleCheckout(post({ interval: "month" }), d);
    await handleCheckout(post({ interval: "month" }), d);
    const keys = vi.mocked(stripe.checkout.sessions.create).mock.calls.map((call) => (call as unknown[])[1] as { idempotencyKey: string });
    expect(keys[0].idempotencyKey).toMatch(/^checkout:u1:month:/);
    expect(keys[1]).toEqual(keys[0]);
  });

  it("answers 502 instead of crashing when Stripe fails", async () => {
    const { d, stripe } = deps();
    vi.mocked(stripe.checkout.sessions.create).mockRejectedValueOnce(new Error("stripe down"));
    expect((await handleCheckout(post({ interval: "month" }), d)).status).toBe(502);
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

  it("grants paid time on invoice.paid (not on the `active` update before it), then revokes", async () => {
    const { d, stripe, mem } = deps();
    vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue(stripeSub("active") as never);
    const ev = (status: string, at: string) => ({ id: `evt_${status}`, type: "customer.subscription.updated", created: t(at), data: { object: stripeSub(status) } });
    await handleWebhook(signed(ev("active", "2026-10-01T00:00:00Z"), stripe), d);
    expect(mem.s.ents.size).toBe(0);
    const invoice = (parent: unknown, end: string) => ({
      id: "evt_inv", type: "invoice.paid", created: t("2026-10-01T00:00:05Z"),
      data: { object: { id: "in_1", object: "invoice", ...(parent as object), lines: { data: [{ period: { end: t(end) } }] } } },
    });
    const paid = invoice({ parent: { subscription_details: { subscription: "sub_1" } } }, "2026-11-01T00:00:00Z");
    expect(await (await handleWebhook(signed(paid, stripe), d)).json()).toEqual({ received: true, result: "applied" });
    expect(mem.s.ents.get("sub_1")).toMatchObject({ status: "active", userId: "u1", expiresAt: "2026-11-03T00:00:00.000Z" });
    await handleWebhook(signed({ ...ev("canceled", "2026-10-05T00:00:00Z"), type: "customer.subscription.deleted" }, stripe), d);
    expect(mem.s.ents.get("sub_1")?.status).toBe("revoked");
  });

  it("extends only through the period the invoice paid for, and reads the legacy subscription field", async () => {
    const { d, stripe, mem } = deps();
    // the subscription has already moved on to a later period than this invoice covers
    vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue({ ...stripeSub("active"), items: { data: [{ price: { id: "price_m" }, current_period_end: t("2026-12-01T00:00:00Z") }] } } as never);
    const legacy = { id: "evt_inv", type: "invoice.paid", created: t("2026-10-01T00:00:00Z"),
      data: { object: { id: "in_1", object: "invoice", subscription: "sub_1", lines: { data: [{ period: { end: t("2026-11-01T00:00:00Z") } }] } } } };
    await handleWebhook(signed(legacy, stripe), d);
    expect(mem.s.ents.get("sub_1")?.expiresAt).toBe("2026-11-03T00:00:00.000Z");
  });

  it("grants on a paid checkout, and holds on an unpaid one", async () => {
    const run = async (payment_status: string) => {
      const { d, stripe, mem } = deps();
      vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue(stripeSub("active") as never);
      const ev = { id: "evt_cs", type: "checkout.session.completed", created: t("2026-10-01T00:00:00Z"),
        data: { object: { id: "cs_1", object: "checkout.session", mode: "subscription", subscription: "sub_1", client_reference_id: "u1", payment_status } } };
      await handleWebhook(signed(ev, stripe), d);
      return mem.s.ents.get("sub_1")?.status ?? null;
    };
    expect(await run("paid")).toBe("active");
    expect(await run("unpaid")).toBeNull();
  });

  it("answers 500 when storage fails, so Stripe retries", async () => {
    const mem = memoryStore();
    mem.store.recordSubscription = async () => { throw new Error("db down"); };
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
