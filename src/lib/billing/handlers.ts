/**
 * Billing route handlers with injectable dependencies (tests run them
 * without Stripe or Supabase). Routes in src/app/api/billing wire the real
 * ones via createBillingDeps().
 */
import type Stripe from "stripe";
import { isSupportedLocale } from "@/i18n/routing";
import { TRIAL_DAYS, intervalOf, type Interval, type StripeConfig } from "./config";
import { syncSubscription, type BillingStore, type SubscriptionSnapshot } from "./sync";

export interface BillingUser {
  id: string;
  email?: string;
}

/** Whether the signed-in user already holds a paid membership; "unknown" when the lookup failed. */
export type MemberCheck = "member" | "not-member" | "unknown";

export interface BillingDeps {
  enabled: () => boolean;
  config: () => StripeConfig | null;
  stripe: () => Stripe;
  store: () => BillingStore & {
    customerFor(userId: string): Promise<string | null>;
    hasSubscriptionHistory(userId: string): Promise<boolean>;
    /** a subscription that is live or still settling (trialing, active, past_due, incomplete) */
    hasOpenSubscription(userId: string): Promise<boolean>;
  };
  currentUser: () => Promise<BillingUser | null>;
  memberCheck: () => Promise<MemberCheck>;
  /** absolute URL of a locale-routed path */
  url: (path: string, locale: string) => string;
  now: () => Date;
  log: (message: string, detail?: Record<string, unknown>) => void;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Our locales are all Stripe Checkout locales, except Simplified Chinese, which Stripe calls "zh". */
const stripeLocale = (locale: string): Stripe.Checkout.SessionCreateParams.Locale =>
  (locale === "zh-CN" ? "zh" : locale) as Stripe.Checkout.SessionCreateParams.Locale;

const localeOf = (value: unknown): string => (typeof value === "string" && isSupportedLocale(value) ? value : "en");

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
  const body = (await request.json().catch(() => ({}))) as { interval?: string; locale?: unknown };
  const interval: Interval | null = body.interval === "month" || body.interval === "year" ? body.interval : null;
  const price = interval ? cfg.prices[interval] : null;
  if (!interval || !price) return json({ error: "bad-interval" }, 400);
  const locale = localeOf(body.locale);

  const user = await deps.currentUser();
  if (!user) return json({ error: "unauthenticated" }, 401);
  // Fail closed: a failed lookup must not let a paying member buy twice.
  const member = await deps.memberCheck();
  if (member === "unknown") return json({ error: "lookup-failed" }, 503);
  if (member === "member") return json({ error: "already-member" }, 409);

  try {
    const store = deps.store();
    if (await store.hasOpenSubscription(user.id)) return json({ error: "already-subscribed" }, 409);
    const stripe = deps.stripe();
    let customer = await store.customerFor(user.id);
    if (!customer) {
      // Idempotent per user: two tabs opening checkout at once get one customer.
      customer = (
        await stripe.customers.create({ email: user.email, metadata: { user_id: user.id } }, { idempotencyKey: `customer:${user.id}` })
      ).id;
      await store.linkCustomer(user.id, customer);
    }
    // One free trial per account: anyone who has ever subscribed pays from day one.
    const trial = !(await store.hasSubscriptionHistory(user.id));

    // Two tabs (each with its own busy flag) starting checkout within the same
    // ten minutes get the same session, so one account can't pay for two
    // subscriptions before the first webhook lands.
    const slot = Math.floor(Date.now() / 600_000);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      subscription_data: { metadata: { user_id: user.id }, ...(trial ? { trial_period_days: TRIAL_DAYS } : {}) },
      locale: stripeLocale(locale),
      success_url: `${deps.url("/account", locale)}?checkout=success`,
      cancel_url: `${deps.url("/account", locale)}?checkout=cancel`,
    }, { idempotencyKey: `checkout:${user.id}:${interval}:${trial ? "trial" : "paid"}:${locale}:${slot}` });
    if (!session.url) return json({ error: "no-session-url" }, 502);
    return json({ url: session.url, trial });
  } catch (e) {
    deps.log("billing checkout failed", { error: String(e) });
    return json({ error: "stripe-error" }, 502);
  }
}

/** POST /api/billing/portal {locale} → {url} of the Stripe customer portal (manage, cancel). */
export async function handlePortal(request: Request, deps: BillingDeps): Promise<Response> {
  if (!deps.config()) return json({ error: "billing-disabled" }, 404);
  const body = (await request.json().catch(() => ({}))) as { locale?: unknown };
  const locale = localeOf(body.locale);
  const user = await deps.currentUser();
  if (!user) return json({ error: "unauthenticated" }, 401);
  try {
    const customer = await deps.store().customerFor(user.id);
    if (!customer) return json({ error: "no-customer" }, 404);
    const session = await deps.stripe().billingPortal.sessions.create({ customer, return_url: deps.url("/account", locale) });
    return json({ url: session.url });
  } catch (e) {
    deps.log("billing portal failed", { error: String(e) });
    return json({ error: "stripe-error" }, 502);
  }
}

/** Subscription id of an invoice: `parent.subscription_details` since API 2025-03-31, `subscription` before. */
function invoiceSubscription(invoice: Stripe.Invoice): string | null {
  const legacy = invoice as unknown as { subscription?: string | { id: string } | null };
  const ref = invoice.parent?.subscription_details?.subscription ?? legacy.subscription ?? null;
  return ref ? (typeof ref === "string" ? ref : ref.id) : null;
}

/** End of the period an invoice paid for (latest line), or null when it has no lines. */
function invoicePaidThrough(invoice: Stripe.Invoice): number | null {
  const ends = (invoice.lines?.data ?? []).map((l) => l.period?.end).filter((e): e is number => typeof e === "number");
  return ends.length ? Math.max(...ends) : null;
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
 * entitlement. Subscription events grant trials and revoke; paid time is
 * granted by `invoice.paid` and by a paid checkout (see entitlementFor). A store failure answers 500 so Stripe retries; everything
 * else answers 200 (including events we ignore, which are logged).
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
  const done = (result: string) => {
    if (result === "no-user") deps.log("billing webhook: no user for subscription event", { event: event.id, type: event.type });
    return json({ received: true, result });
  };
  try {
    if (SUBSCRIPTION_EVENTS.has(event.type)) {
      return done(await syncSubscription(deps.store(), snapshotFrom(event.data.object as Stripe.Subscription, cfg), eventAt, deps.now()));
    }
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== "subscription" || !session.subscription) return done("ignored");
      const subId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
      const snap = snapshotFrom(await stripe.subscriptions.retrieve(subId), cfg);
      const paid = session.payment_status === "paid";
      return done(await syncSubscription(deps.store(), { ...snap, paid, userId: snap.userId ?? session.client_reference_id ?? null }, eventAt, deps.now()));
    }
    if (event.type === "invoice.paid") {
      const invoice = event.data.object as Stripe.Invoice;
      const subId = invoiceSubscription(invoice);
      if (!subId) return done("ignored");
      const snap = snapshotFrom(await stripe.subscriptions.retrieve(subId), cfg);
      // Extend only through the period this invoice paid for, never further.
      const paidThrough = invoicePaidThrough(invoice);
      const currentPeriodEnd = paidThrough != null && snap.currentPeriodEnd != null ? Math.min(paidThrough, snap.currentPeriodEnd) : (paidThrough ?? snap.currentPeriodEnd);
      return done(await syncSubscription(deps.store(), { ...snap, paid: true, currentPeriodEnd }, eventAt, deps.now()));
    }
  } catch (e) {
    deps.log("billing webhook sync failed", { event: event.id, error: String(e) });
    return json({ error: "sync-failed" }, 500);
  }
  return done("ignored");
}
