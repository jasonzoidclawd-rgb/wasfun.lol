/**
 * Paddle Billing: the payment provider for a seller in Taiwan. Stripe does
 * not open accounts in Taiwan (stripe.com/global, read 2026-11-26), and
 * Lemon Squeezy closed sign-ups on 2026-11-16. Paddle is the merchant of
 * record (it sells to the buyer and handles sales tax), takes 5% + 50¢ per
 * checkout, and lists no Taiwan restriction on its supported-countries page.
 *
 * Everything is environment. Paddle is used only when
 * WASFUN_BILLING_PROVIDER is "paddle", and checkout is offered only when the
 * same flag that gates Stripe (NEXT_PUBLIC_WASFUN_CHECKOUT=on) is set and
 * every value a purchase needs to END in a membership is present.
 *
 * Paddle ids are stored in the existing billing columns (stripe_customer_id,
 * stripe_subscription_id): Paddle's ids carry their own prefixes (ctm_, sub_
 * followed by a 26-character id), so a store holds one provider's rows at a
 * time without a schema change.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Interval } from "./config";
import type { SubscriptionSnapshot } from "./sync";

export type PaddleEnvironment = "sandbox" | "production";

export type PaddleInterval = Interval | "pass30d";
export type PaidTier = "member" | "vip";

export interface PaddleConfig {
  apiKey: string;
  webhookSecret: string | null;
  /** Member's recurring prices (what checkoutEnabled requires) */
  prices: Record<Interval, string | null>;
  /** every price by tier: recurring month/year and the one-time 30-day pass */
  tiers: Record<PaidTier, Record<PaddleInterval, string | null>>;
  clientToken: string | null;
  environment: PaddleEnvironment;
}

/** Sandbox unless production is named exactly: a typo never charges real cards. */
export function paddleEnvironment(env: Record<string, string | undefined> = process.env): PaddleEnvironment {
  return env.NEXT_PUBLIC_PADDLE_ENV?.trim() === "production" ? "production" : "sandbox";
}

export const paddleApiBase = (environment: PaddleEnvironment): string =>
  environment === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";

/** Server-side Paddle settings, or null without an API key. */
export function paddleConfig(env: Record<string, string | undefined> = process.env): PaddleConfig | null {
  const apiKey = env.PADDLE_API_KEY?.trim();
  if (!apiKey) return null;
  const price = (name: string) => env[name]?.trim() || null;
  return {
    apiKey,
    webhookSecret: env.PADDLE_WEBHOOK_SECRET?.trim() || null,
    prices: { month: price("PADDLE_PRICE_MEMBER_MONTHLY"), year: price("PADDLE_PRICE_MEMBER_YEARLY") },
    tiers: {
      member: { month: price("PADDLE_PRICE_MEMBER_MONTHLY"), year: price("PADDLE_PRICE_MEMBER_YEARLY"), pass30d: price("PADDLE_PRICE_MEMBER_PASS_30D") },
      vip: { month: price("PADDLE_PRICE_VIP_MONTHLY"), year: price("PADDLE_PRICE_VIP_YEARLY"), pass30d: price("PADDLE_PRICE_VIP_PASS_30D") },
    },
    clientToken: env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN?.trim() || null,
    environment: paddleEnvironment(env),
  };
}

/** Which tier and interval a price sells, or null for a price we don't sell. */
export function paddleTierAndInterval(priceId: string | null | undefined, cfg: PaddleConfig): { tier: PaidTier; interval: PaddleInterval } | null {
  if (!priceId) return null;
  for (const tier of ["member", "vip"] as const) {
    for (const interval of ["month", "year", "pass30d"] as const) {
      if (cfg.tiers[tier][interval] === priceId) return { tier, interval };
    }
  }
  return null;
}

/** The recurring interval of a subscription price (Member or VIP); a pass is not a subscription. */
export const paddleInterval = (priceId: string | null | undefined, cfg: PaddleConfig): Interval | null => {
  const hit = paddleTierAndInterval(priceId, cfg);
  return hit && hit.interval !== "pass30d" ? hit.interval : null;
};

/** Replay window for a signed event (Paddle's own Node SDK allows 5 s). Paddle retries with a fresh timestamp, so a late retry still verifies. */
export const SIGNATURE_TOLERANCE_SECONDS = 30;

/**
 * Paddle-Signature check (developer.paddle.com, "Verify webhook signatures"):
 * header `ts=<unix>;h1=<hex>[;h1=<hex>]`, signature = HMAC-SHA256 of
 * `${ts}:${rawBody}` keyed with the destination's secret, compared in
 * constant time. More than one h1 can arrive while Paddle rotates secrets;
 * any one matching is enough.
 */
export function verifyPaddleSignature(rawBody: string, header: string | null, secret: string, nowSeconds: number): boolean {
  if (!header) return false;
  let ts: string | null = null;
  const signatures: string[] = [];
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "ts") ts = value;
    else if (key === "h1" && value) signatures.push(value);
  }
  if (!ts || !/^\d+$/.test(ts) || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - Number(ts)) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${ts}:${rawBody}`, "utf8").digest("hex"));
  return signatures.some((sig) => {
    const got = Buffer.from(sig);
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

/** The parts of Paddle's subscription entity that membership reads. */
export interface PaddleSubscription {
  id: string;
  status: string;
  customer_id: string;
  custom_data?: Record<string, unknown> | null;
  billing_cycle?: { interval: string; frequency: number };
  current_billing_period?: { starts_at: string; ends_at: string } | null;
  scheduled_change?: { action: string; effective_at: string } | null;
  items?: { quantity?: number; price?: { id?: string } | null; trial_dates?: { starts_at: string; ends_at: string } | null }[];
}

/** The parts of Paddle's transaction entity that membership reads. */
export interface PaddleTransaction {
  id: string;
  status: string;
  subscription_id?: string | null;
  customer_id?: string | null;
  custom_data?: Record<string, unknown> | null;
  billing_period?: { starts_at: string; ends_at: string } | null;
  items?: { price?: { id?: string } | null }[];
}

const seconds = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
};

const userIdOf = (custom: Record<string, unknown> | null | undefined): string | null =>
  typeof custom?.user_id === "string" && custom.user_id ? custom.user_id : null;

/**
 * Paddle subscription → the provider-neutral snapshot that `syncSubscription`
 * maps to an entitlement. Paddle's statuses (active, canceled, past_due,
 * paused, trialing) are spelled the way `entitlementFor` already reads them,
 * so the same rules apply: an `active` subscription extends access only on a
 * paid transaction, `past_due` holds, `canceled` and `paused` revoke.
 */
export function paddleSnapshot(sub: PaddleSubscription, cfg: PaddleConfig): SubscriptionSnapshot {
  const item = sub.items?.[0];
  const priceId = item?.price?.id ?? null;
  return {
    id: sub.id,
    customer: sub.customer_id,
    status: sub.status,
    priceId,
    interval: paddleInterval(priceId, cfg),
    tier: paddleTierAndInterval(priceId, cfg)?.tier,
    trialEnd: seconds(item?.trial_dates?.ends_at),
    currentPeriodEnd: seconds(sub.current_billing_period?.ends_at),
    cancelAtPeriodEnd: sub.scheduled_change?.action === "cancel",
    userId: userIdOf(sub.custom_data),
  };
}

export const transactionUserId = (txn: PaddleTransaction): string | null => userIdOf(txn.custom_data);
export const transactionPaidThrough = (txn: PaddleTransaction): number | null => seconds(txn.billing_period?.ends_at);

async function paddleApi<T>(cfg: PaddleConfig, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${paddleApiBase(cfg.environment)}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`paddle ${init.method ?? "GET"} ${path} → ${res.status}`);
  return ((await res.json()) as { data: T }).data;
}

/** GET /subscriptions/{id}: the subscription as Paddle holds it now. */
export const fetchPaddleSubscription = (cfg: PaddleConfig, id: string): Promise<PaddleSubscription> =>
  paddleApi<PaddleSubscription>(cfg, `/subscriptions/${encodeURIComponent(id)}`);

/** POST /customers/{id}/portal-sessions → the customer portal overview link (manage, cancel, invoices). */
export async function createPaddlePortalUrl(cfg: PaddleConfig, customerId: string): Promise<string | null> {
  const data = await paddleApi<{ urls?: { general?: { overview?: string } } }>(
    cfg,
    `/customers/${encodeURIComponent(customerId)}/portal-sessions`,
    { method: "POST", body: "{}" },
  );
  return data.urls?.general?.overview ?? null;
}

const upgradeRequest = (priceId: string) => ({
  method: "PATCH",
  body: JSON.stringify({ items: [{ price_id: priceId, quantity: 1 }], proration_billing_mode: "prorated_immediately" }),
});

/** Paddle reports currency amounts in minor units, including credits in the balance due. */
export type UpgradeAmounts = { dueNow: string; recurring: string; currency: string };

type UpgradePreview = Pick<PaddleSubscription, "billing_cycle" | "items"> & {
  immediate_transaction?: { details?: { totals?: { balance?: string; currency_code?: string } } } | null;
  recurring_transaction_details?: { totals?: { grand_total?: string; currency_code?: string } };
};

export async function previewPaddleUpgrade(cfg: PaddleConfig, id: string, price: string, interval: Interval): Promise<UpgradeAmounts> {
  const data = await paddleApi<UpgradePreview>(cfg, `/subscriptions/${encodeURIComponent(id)}/preview`, upgradeRequest(price));
  const due = data.immediate_transaction?.details?.totals;
  const renewal = data.recurring_transaction_details?.totals;
  const currency = due?.currency_code;
  const minor = (s: unknown): s is string => typeof s === "string" && /^\d+$/.test(s) && Number.isSafeInteger(Number(s));
  if (
    data.billing_cycle?.interval !== interval || data.billing_cycle.frequency !== 1 ||
    data.items?.length !== 1 || data.items[0].price?.id !== price || data.items[0].quantity !== 1 ||
    typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency) || renewal?.currency_code !== currency ||
    !minor(due?.balance) || !minor(renewal.grand_total)
  ) throw new Error("Incomplete or inconsistent VIP upgrade preview");
  return { dueNow: due.balance, recurring: renewal.grand_total, currency };
}

/**
 * PATCH /subscriptions/{id}: move a subscription to another price now, billing
 * the difference immediately (Member → VIP). Paddle then sends
 * subscription.updated and a transaction.completed for the prorated charge;
 * the entitlement follows those events, never this call.
 */
export async function upgradePaddleSubscription(cfg: PaddleConfig, subscriptionId: string, newPriceId: string): Promise<void> {
  await paddleApi<unknown>(cfg, `/subscriptions/${encodeURIComponent(subscriptionId)}`, upgradeRequest(newPriceId));
}
