/**
 * Billing route handlers with injectable dependencies (tests run them
 * without Stripe or Supabase). Routes in src/app/api/billing wire the real
 * ones via createBillingDeps().
 */
import type Stripe from "stripe";
import { TRIAL_DAYS, intervalOf, type Interval, type StripeConfig } from "./config";
import { syncSubscription, type BillingStore, type SubscriptionSnapshot } from "./sync";

export interface BillingUser {
  id: string;
  email?: string;
}

export interface BillingDeps {
  enabled: () => boolean;
  config: () => StripeConfig | null;
  stripe: () => Stripe;
  store: () => BillingStore & {
    customerFor(userId: string): Promise<string | null>;
    hasSubscriptionHistory(userId: string): Promise<boolean>;
  };
  currentUser: () => Promise<BillingUser | null>;
  isMember: () => Promise<boolean>;
  /** absolute URL of a locale-routed path */
  url: (path: string, locale: string) => string;
  now: () => Date;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

const STRIPE_LOCALES: Record<string, Stripe.Checkout.SessionCreateParams.Locale> = {
  en: "en",
  "zh-TW": "zh-TW",
  "zh-CN": "zh",
  ja: "ja",
  ko: "ko",
};

/** Stripe's subscription shape → ours. Period end lives on the item since API 2025-03-31. */
export function snapshotFrom(sub: Stripe.Subscription, cfg: StripeConfig): SubscriptionSnapshot {
  const item = sub.items?.data?.[0];
  const priceId = item?.price?.id ?? null;
  const legacyEnd = (sub as unknown as { current_period_end?: number }).current_period_end;
  return {
    id: sub.id,
    customer: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    status: sub.status,
    priceId,
    interval: intervalOf(priceId, cfg),
    trialEnd: sub.trial_end ?? null,
    currentPeriodEnd: item?.current_period_end ?? legacyEnd ?? null,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    userId: (sub.metadata?.user_id as string | undefined) || null,
  };
}

/** POST /api/billing/checkout {interval, locale} → {url} of a Stripe Checkout session. */
export async function handleCheckout(request: Request, deps: BillingDeps): Promise<Response> {
  const cfg = deps.config();
  if (!deps.enabled() || !cfg) return json({ error: "checkout-disabled" }, 404);
  const body = (await request.json().catch(() => ({}))) as { interval?: string; locale?: string };
  const interval: Interval | null = body.interval === "month" || body.interval === "year" ? body.interval : null;
  if (!interval) return json({ error: "bad-interval" }, 400);
  const locale = body.locale && body.locale in STRIPE_LOCALES ? body.locale : "en";

  const user = await deps.currentUser();
  if (!user) return json({ error: "unauthenticated" }, 401);
  if (await deps.isMember()) return json({ error: "already-member" }, 409);

  const stripe = deps.stripe();
  const store = deps.store();
  let customer = await store.customerFor(user.id);
  if (!customer) {
    customer = (await stripe.customers.create({ email: user.email, metadata: { user_id: user.id } })).id;
    await store.linkCustomer(user.id, customer);
  }
  // One free trial per account: anyone who has ever subscribed pays from day one.
  const trial = !(await store.hasSubscriptionHistory(user.id));

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: user.id,
    line_items: [{ price: cfg.prices[interval], quantity: 1 }],
    subscription_data: { metadata: { user_id: user.id }, ...(trial ? { trial_period_days: TRIAL_DAYS } : {}) },
    locale: STRIPE_LOCALES[locale],
    success_url: `${deps.url("/membership", locale)}?checkout=success`,
    cancel_url: `${deps.url("/membership", locale)}?checkout=cancel`,
  });
  if (!session.url) return json({ error: "no-session-url" }, 502);
  return json({ url: session.url, trial });
}

/** POST /api/billing/portal {locale} → {url} of the Stripe customer portal (manage, cancel). */
export async function handlePortal(request: Request, deps: BillingDeps): Promise<Response> {
  if (!deps.config()) return json({ error: "checkout-disabled" }, 404);
  const body = (await request.json().catch(() => ({}))) as { locale?: string };
  const locale = body.locale && body.locale in STRIPE_LOCALES ? body.locale : "en";
  const user = await deps.currentUser();
  if (!user) return json({ error: "unauthenticated" }, 401);
  const customer = await deps.store().customerFor(user.id);
  if (!customer) return json({ error: "no-customer" }, 404);
  const session = await deps.stripe().billingPortal.sessions.create({ customer, return_url: deps.url("/account", locale) });
  return json({ url: session.url });
}

const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

/**
 * POST /api/billing/webhook. Only a correctly signed Stripe event moves an
 * entitlement. A store failure answers 500 so Stripe retries; everything
 * else answers 200 (including events we ignore).
 */
export async function handleWebhook(request: Request, deps: BillingDeps): Promise<Response> {
  const cfg = deps.config();
  if (!cfg?.webhookSecret) return json({ error: "webhook-disabled" }, 404);
  const signature = request.headers.get("stripe-signature");
  if (!signature) return json({ error: "no-signature" }, 400);
  const payload = await request.text();
  const stripe = deps.stripe();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(payload, signature, cfg.webhookSecret);
  } catch {
    return json({ error: "bad-signature" }, 400);
  }

  const eventAt = new Date(event.created * 1000);
  try {
    if (SUBSCRIPTION_EVENTS.has(event.type)) {
      const result = await syncSubscription(deps.store(), snapshotFrom(event.data.object as Stripe.Subscription, cfg), eventAt, deps.now());
      return json({ received: true, result });
    }
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== "subscription" || !session.subscription) return json({ received: true, result: "ignored" });
      const subId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
      const sub = await stripe.subscriptions.retrieve(subId);
      const snap = snapshotFrom(sub, cfg);
      const result = await syncSubscription(
        deps.store(),
        { ...snap, userId: snap.userId ?? session.client_reference_id ?? null },
        eventAt,
        deps.now(),
      );
      return json({ received: true, result });
    }
  } catch {
    return json({ error: "sync-failed" }, 500);
  }
  return json({ received: true, result: "ignored" });
}
