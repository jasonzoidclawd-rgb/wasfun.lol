import { createHmac } from "node:crypto";
import {
  NodeRuntime,
  Webhooks,
  type ISubscriptionNotificationResponse,
  type ITransactionNotificationResponse,
  type SubscriptionCreatedEvent,
} from "@paddle/paddle-node-sdk";
import { describe, expect, it } from "vitest";
import { billingProvider, checkoutEnabled, trialOffered } from "@/lib/billing/config";
import {
  paddleConfig,
  paddleEnvironment,
  paddleSnapshot,
  verifyPaddleSignature,
  type PaddleSubscription,
  type PaddleTransaction,
} from "@/lib/billing/paddle";
import {
  handlePaddleCheckout,
  handlePaddlePortal,
  handlePaddleWebhook,
  paddleLocale,
  type PaddleCheckoutPayload,
  type PaddleDeps,
} from "@/lib/billing/paddle-handlers";
import { memoryStore } from "./fixtures/billing-memory-store";

/*
 * What this suite exercises, and what it does not. The signature check and
 * the field names are compared with Paddle's own Node SDK (a second,
 * independent implementation): the SDK must accept every header we accept
 * and parse every fixture we map. The grant/hold/revoke rules run through the
 * shared syncSubscription against the in-memory store. NOT exercised: a real
 * Paddle sandbox account (checkout overlay, real webhook delivery, portal
 * link, which checkout languages render), and the Supabase writes.
 */

// Compile-time: every field we read exists on Paddle's own raw webhook types
// with a compatible type. A rename on Paddle's side fails `tsc` here.
const _sub: (s: ISubscriptionNotificationResponse) => PaddleSubscription = (s) => s;
const _txn: (t: ITransactionNotificationResponse) => PaddleTransaction = (t) => t;
void _sub;
void _txn;

const ENV: Record<string, string | undefined> = {
  NEXT_PUBLIC_WASFUN_CHECKOUT: "on",
  NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  WASFUN_BILLING_PROVIDER: "paddle",
  PADDLE_API_KEY: "pdl_sdbx_apikey_test",
  PADDLE_WEBHOOK_SECRET: "pdl_ntfset_test_secret",
  PADDLE_PRICE_MEMBER_MONTHLY: "pri_month",
  PADDLE_PRICE_MEMBER_YEARLY: "pri_year",
  NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: "test_clienttoken",
  WASFUN_PRICE_MEMBER_MONTHLY: "3",
  WASFUN_PRICE_MEMBER_YEARLY: "20",
};
const cfg = paddleConfig(ENV)!;
// The SDK picks its crypto at `new Paddle()`; its webhook helper alone needs this.
NodeRuntime.initialize();
const now = new Date("2026-12-01T00:00:00Z");
const nowS = now.getTime() / 1000;
const SECRET = ENV.PADDLE_WEBHOOK_SECRET!;

const header = (body: string, ts: number, secret = SECRET) =>
  `ts=${ts};h1=${createHmac("sha256", secret).update(`${ts}:${body}`).digest("hex")}`;

/** A subscription as Paddle's webhook sends it (fields per the SDK's raw type). */
function paddleSub(over: Partial<ISubscriptionNotificationResponse> = {}): ISubscriptionNotificationResponse {
  return {
    id: "sub_01hv8x29kz0t586xy6zn1a62ny",
    status: "active",
    customer_id: "ctm_01hv6y1jedq4p1n0yqn5ba3ky4",
    address_id: "add_01hv6y1jfhnbd2t4pc0tbqxx8n",
    business_id: null,
    currency_code: "USD",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    started_at: "2026-12-01T00:00:00Z",
    first_billed_at: "2026-12-01T00:00:00Z",
    next_billed_at: "2027-01-01T00:00:00Z",
    paused_at: null,
    canceled_at: null,
    discount: null,
    collection_mode: "automatic",
    billing_details: null,
    current_billing_period: { starts_at: "2026-12-01T00:00:00Z", ends_at: "2027-01-01T00:00:00Z" },
    billing_cycle: { interval: "month", frequency: 1 },
    scheduled_change: null,
    items: [
      {
        status: "active",
        quantity: 1,
        recurring: true,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        previously_billed_at: "2026-12-01T00:00:00Z",
        next_billed_at: "2027-01-01T00:00:00Z",
        trial_dates: null,
        price: { id: "pri_month", product_id: "pro_member" } as never,
      },
    ],
    consent_requirements: null,
    custom_data: { user_id: "u1" },
    import_meta: null,
    ...over,
  };
}

function paddleTxn(over: Partial<ITransactionNotificationResponse> = {}): ITransactionNotificationResponse {
  return {
    id: "txn_01hv8wptq8987qeep44cyrewp9",
    status: "completed",
    customer_id: "ctm_01hv6y1jedq4p1n0yqn5ba3ky4",
    address_id: null,
    business_id: null,
    custom_data: { user_id: "u1" },
    currency_code: "USD",
    origin: "web",
    subscription_id: "sub_01hv8x29kz0t586xy6zn1a62ny",
    invoice_id: null,
    invoice_number: null,
    collection_mode: "automatic",
    discount_id: null,
    billing_details: null,
    billing_period: { starts_at: "2026-12-01T00:00:00Z", ends_at: "2027-01-01T00:00:00Z" },
    items: [],
    details: null,
    payments: [],
    checkout: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    billed_at: "2026-12-01T00:00:00Z",
    revised_at: null,
    ...over,
  };
}

const event = (event_type: string, data: unknown, occurred_at = "2026-12-01T00:00:00Z") =>
  JSON.stringify({ event_id: `evt_${event_type}_${occurred_at}`, notification_id: "ntf_1", event_type, occurred_at, data });

describe("paddle configuration", () => {
  it("uses Paddle only when named exactly, and offers checkout only when everything a purchase needs is set", () => {
    expect(billingProvider(ENV)).toBe("paddle");
    expect(billingProvider({ ...ENV, WASFUN_BILLING_PROVIDER: "Paddle" })).toBe("stripe");
    expect(checkoutEnabled(ENV)).toBe(true);
    for (const key of ["PADDLE_API_KEY", "PADDLE_WEBHOOK_SECRET", "PADDLE_PRICE_MEMBER_YEARLY", "NEXT_PUBLIC_PADDLE_CLIENT_TOKEN", "SUPABASE_SERVICE_ROLE_KEY", "WASFUN_PRICE_MEMBER_MONTHLY"]) {
      expect(checkoutEnabled({ ...ENV, [key]: "" }), key).toBe(false);
    }
    expect(checkoutEnabled({ ...ENV, NEXT_PUBLIC_WASFUN_CHECKOUT: "true" })).toBe(false);
    // Stripe's keys do not turn on a Paddle checkout, and vice versa
    expect(checkoutEnabled({ ...ENV, WASFUN_BILLING_PROVIDER: undefined })).toBe(false);
  });

  it("charges real cards only when production is spelled exactly", () => {
    expect(paddleEnvironment({})).toBe("sandbox");
    expect(paddleEnvironment({ NEXT_PUBLIC_PADDLE_ENV: "prod" })).toBe("sandbox");
    expect(paddleEnvironment({ NEXT_PUBLIC_PADDLE_ENV: "production" })).toBe("production");
  });

  it("offers no free trial through Paddle (a Paddle trial lives on the price, so it can't be one per account)", () => {
    expect(trialOffered(ENV)).toBe(false);
    expect(trialOffered({})).toBe(true);
  });
});

describe("paddle signature (agrees with Paddle's Node SDK)", () => {
  const sdk = new Webhooks();
  const body = event("subscription.created", paddleSub());

  it("accepts what the SDK accepts and rejects what it rejects", async () => {
    const ts = Math.floor(Date.now() / 1000);
    const good = header(body, ts);
    const cases: [string, string, string][] = [
      ["valid", body, good],
      ["tampered body", body.replace("u1", "u2"), good],
      ["wrong secret", body, header(body, ts, "pdl_ntfset_other")],
      ["no h1", body, `ts=${ts}`],
      ["garbage", body, "nonsense"],
    ];
    for (const [name, b, h] of cases) {
      const ours = verifyPaddleSignature(b, h, SECRET, ts);
      const theirs = await sdk.isSignatureValid(b, SECRET, h).catch(() => false);
      expect(ours, name).toBe(theirs);
    }
    expect(verifyPaddleSignature(body, good, SECRET, ts)).toBe(true);
  });

  it("rejects a stale timestamp, and accepts any h1 while Paddle rotates secrets", () => {
    const ts = nowS;
    expect(verifyPaddleSignature(body, header(body, ts - 31), SECRET, ts)).toBe(false);
    expect(verifyPaddleSignature(body, header(body, ts - 29), SECRET, ts)).toBe(true);
    const rotated = `${header(body, ts, "pdl_ntfset_old")};h1=${header(body, ts).split("h1=")[1]}`;
    expect(verifyPaddleSignature(body, rotated, SECRET, ts)).toBe(true);
    expect(verifyPaddleSignature(body, null, SECRET, ts)).toBe(false);
  });
});

describe("paddle subscription → snapshot (agrees with the SDK's parse)", () => {
  it("reads the same customer, status, period end, price, cancellation and user as the SDK", async () => {
    const raw = paddleSub({ scheduled_change: { action: "cancel", effective_at: "2027-01-01T00:00:00Z", resume_at: null } });
    const body = event("subscription.updated", raw);
    const ts = Math.floor(Date.now() / 1000);
    const parsed = (await new Webhooks().unmarshal(body, SECRET, header(body, ts))) as SubscriptionCreatedEvent;
    const snap = paddleSnapshot(raw, cfg);
    expect(snap.customer).toBe(parsed.data.customerId);
    expect(snap.status).toBe(parsed.data.status);
    expect(snap.currentPeriodEnd).toBe(Date.parse(parsed.data.currentBillingPeriod!.endsAt) / 1000);
    expect(snap.priceId).toBe(parsed.data.items[0].price!.id);
    expect(snap.cancelAtPeriodEnd).toBe(parsed.data.scheduledChange?.action === "cancel");
    expect(snap.userId).toBe((parsed.data.customData as { user_id: string }).user_id);
    expect(snap.interval).toBe("month");
  });

  it("takes the trial end from the item", () => {
    const raw = paddleSub({ status: "trialing" });
    raw.items[0].trial_dates = { starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-08T00:00:00Z" };
    expect(paddleSnapshot(raw, cfg).trialEnd).toBe(Date.parse("2026-12-08T00:00:00Z") / 1000);
  });
});

function deps(over: Partial<PaddleDeps> = {}, mem = memoryStore(), sub: () => ISubscriptionNotificationResponse = () => paddleSub()) {
  const d: PaddleDeps = {
    enabled: () => checkoutEnabled(ENV),
    config: () => cfg,
    paddle: () => ({ subscription: async () => sub(), portalUrl: async (c) => `https://customer-portal.paddle.test/${c}` }),
    store: () => mem.store,
    currentUser: async () => ({ id: "u1", email: "a@b.c" }),
    memberCheck: async () => "not-member",
    url: (p, l) => `https://wasfun.lol${l === "en" ? "" : `/${l}`}${p}`,
    now: () => now,
    log: () => {},
    ...over,
  };
  return { d, mem };
}

const post = (body: unknown) => new Request("http://x/api/billing/checkout", { method: "POST", body: JSON.stringify(body) });
const hook = (body: string, h: string | null = header(body, nowS)) =>
  new Request("http://x/api/billing/paddle-webhook", { method: "POST", body, headers: h ? { "paddle-signature": h } : {} });

describe("paddle checkout", () => {
  it("answers with what the Paddle overlay needs, tagged with the user", async () => {
    const res = await handlePaddleCheckout(post({ interval: "year", locale: "zh-TW" }), deps().d);
    expect(res.status).toBe(200);
    const { paddle } = (await res.json()) as { paddle: PaddleCheckoutPayload };
    expect(paddle).toEqual({
      token: "test_clienttoken",
      environment: "sandbox",
      priceId: "pri_year",
      customer: { email: "a@b.c" },
      customData: { user_id: "u1" },
      locale: "zh-Hant",
      successUrl: "https://wasfun.lol/zh-TW/account?checkout=success",
    });
  });

  it("reuses a returning buyer's Paddle customer", async () => {
    const mem = memoryStore();
    mem.s.customers.set("u1", "ctm_existing");
    const { paddle } = (await (await handlePaddleCheckout(post({ interval: "month" }), deps({}, mem).d)).json()) as { paddle: PaddleCheckoutPayload };
    expect(paddle.customer).toEqual({ id: "ctm_existing" });
  });

  it("refuses when off, signed out, already a member, lookup failed, or already subscribed", async () => {
    expect((await handlePaddleCheckout(post({ interval: "year" }), deps({ enabled: () => false }).d)).status).toBe(404);
    expect((await handlePaddleCheckout(post({ interval: "week" }), deps().d)).status).toBe(400);
    expect((await handlePaddleCheckout(post({ interval: "year" }), deps({ currentUser: async () => null }).d)).status).toBe(401);
    expect((await handlePaddleCheckout(post({ interval: "year" }), deps({ memberCheck: async () => "member" }).d)).status).toBe(409);
    expect((await handlePaddleCheckout(post({ interval: "year" }), deps({ memberCheck: async () => "unknown" }).d)).status).toBe(503);
    const mem = memoryStore();
    mem.s.subs.set("sub_open", { status: "past_due", eventAt: "2026-11-01T00:00:00.000Z" });
    expect((await handlePaddleCheckout(post({ interval: "year" }), deps({}, mem).d)).status).toBe(409);
  });

  it("maps our languages to Paddle's names for them", () => {
    expect(paddleLocale("zh-CN")).toBe("zh-Hans");
    expect(paddleLocale("pt-BR")).toBe("pt");
    expect(paddleLocale("ja")).toBe("ja");
  });
});

describe("paddle portal", () => {
  it("links a known customer to Paddle's portal and 404s otherwise", async () => {
    const mem = memoryStore();
    expect((await handlePaddlePortal(post({}), deps({}, mem).d)).status).toBe(404);
    mem.s.customers.set("u1", "ctm_1");
    const res = await handlePaddlePortal(post({}), deps({}, mem).d);
    expect(await res.json()).toEqual({ url: "https://customer-portal.paddle.test/ctm_1" });
  });
});

describe("paddle webhook", () => {
  it("rejects unsigned, wrongly signed, stale and unparsable events", async () => {
    const { d } = deps();
    const body = event("subscription.created", paddleSub());
    expect((await handlePaddleWebhook(hook(body, null), d)).status).toBe(400);
    expect((await handlePaddleWebhook(hook(body, header(body, nowS, "pdl_ntfset_wrong")), d)).status).toBe(400);
    expect((await handlePaddleWebhook(hook(body, header(body, nowS - 3600)), d)).status).toBe(400);
    expect((await handlePaddleWebhook(hook("not json"), d)).status).toBe(400);
    expect((await handlePaddleWebhook(hook(body), deps({ config: () => ({ ...cfg, webhookSecret: null }) }).d)).status).toBe(404);
  });

  it("holds on subscription.created, grants on transaction.completed through the billed period, and revokes on cancel", async () => {
    const mem = memoryStore();
    const { d } = deps({}, mem);

    const created = await handlePaddleWebhook(hook(event("subscription.created", paddleSub())), d);
    expect(await created.json()).toEqual({ received: true, result: "applied" });
    expect(mem.s.ents.size).toBe(0); // active but not yet proven paid: no access
    expect(mem.s.customers.get("u1")).toBe("ctm_01hv6y1jedq4p1n0yqn5ba3ky4");

    await handlePaddleWebhook(hook(event("transaction.completed", paddleTxn(), "2026-12-01T00:00:05Z")), d);
    const ent = mem.s.ents.get("sub_01hv8x29kz0t586xy6zn1a62ny")!;
    expect(ent.status).toBe("active");
    expect(ent.expiresAt).toBe("2027-01-03T00:00:00.000Z"); // period end + 48 h grace

    // Paddle advances the period before it charges: that update must not extend access.
    const renewing = paddleSub({ current_billing_period: { starts_at: "2027-01-01T00:00:00Z", ends_at: "2027-02-01T00:00:00Z" } });
    await handlePaddleWebhook(hook(event("subscription.updated", renewing, "2027-01-01T00:00:00Z")), d);
    expect(mem.s.ents.get("sub_01hv8x29kz0t586xy6zn1a62ny")!.expiresAt).toBe("2027-01-03T00:00:00.000Z");

    await handlePaddleWebhook(hook(event("subscription.canceled", paddleSub({ status: "canceled" }), "2027-01-02T00:00:00Z")), d);
    expect(mem.s.ents.get("sub_01hv8x29kz0t586xy6zn1a62ny")!.status).toBe("revoked");
  });

  it("extends only through the period the transaction billed, even if the subscription already shows a later end", async () => {
    const mem = memoryStore();
    const later = () => paddleSub({ current_billing_period: { starts_at: "2027-01-01T00:00:00Z", ends_at: "2027-02-01T00:00:00Z" } });
    const { d } = deps({}, mem, later);
    await handlePaddleWebhook(hook(event("transaction.completed", paddleTxn())), d);
    expect(mem.s.ents.get("sub_01hv8x29kz0t586xy6zn1a62ny")!.expiresAt).toBe("2027-01-03T00:00:00.000Z");
  });

  it("finds the user from the transaction when the subscription has no custom data", async () => {
    const mem = memoryStore();
    const { d } = deps({}, mem, () => paddleSub({ custom_data: null }));
    const res = await handlePaddleWebhook(hook(event("transaction.completed", paddleTxn())), d);
    expect(await res.json()).toEqual({ received: true, result: "applied" });
    expect(mem.s.ents.get("sub_01hv8x29kz0t586xy6zn1a62ny")!.userId).toBe("u1");
  });

  it("ignores one-off transactions and unrelated events, and answers 500 on a store failure so Paddle retries", async () => {
    const { d } = deps();
    expect(await (await handlePaddleWebhook(hook(event("transaction.completed", paddleTxn({ subscription_id: null }))), d)).json()).toEqual({ received: true, result: "ignored" });
    expect(await (await handlePaddleWebhook(hook(event("customer.updated", { id: "ctm_1" })), d)).json()).toEqual({ received: true, result: "ignored" });
    const mem = memoryStore();
    mem.store.applyEntitlement = async () => {
      throw new Error("db down");
    };
    const failing = deps({}, mem).d;
    expect((await handlePaddleWebhook(hook(event("transaction.completed", paddleTxn())), failing)).status).toBe(500);
  });

  it("an older event delivered late never undoes a newer cancellation", async () => {
    const mem = memoryStore();
    const { d } = deps({}, mem);
    await handlePaddleWebhook(hook(event("subscription.canceled", paddleSub({ status: "canceled" }), "2026-12-10T00:00:00Z")), d);
    const late = await handlePaddleWebhook(hook(event("transaction.completed", paddleTxn(), "2026-12-01T00:00:05Z")), d);
    expect(await late.json()).toEqual({ received: true, result: "stale" });
    expect(mem.s.ents.get("sub_01hv8x29kz0t586xy6zn1a62ny")!.status).toBe("revoked");
  });
});
