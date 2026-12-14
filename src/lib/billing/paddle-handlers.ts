/**
 * Billing route handlers for Paddle, with injectable dependencies like the
 * Stripe ones in handlers.ts. The webhook feeds the same provider-neutral
 * `syncSubscription`, so every rule about when access is granted, held or
 * revoked is shared with Stripe and tested once.
 *
 * Checkout differs from Stripe: Paddle's checkout opens in the browser
 * (Paddle.js overlay), so the server answers with what the overlay needs
 * instead of a redirect URL, after the same checks (signed in, not already
 * a member, no open subscription).
 */
import { createHash } from "node:crypto";
import { isSupportedLocale } from "@/i18n/routing";
import { GRACE_HOURS, type Interval } from "./config";
import type { BillingDeps } from "./handlers";
import {
  paddleSnapshot,
  paddleTierAndInterval,
  transactionPaidThrough,
  transactionUserId,
  verifyPaddleSignature,
  type PaddleConfig,
  type PaddleEnvironment,
  type PaddleInterval,
  type PaidTier,
  type PaddleSubscription,
  type PaddleTransaction,
  type UpgradeAmounts,
} from "./paddle";
import { syncSubscription } from "./sync";

export interface PaddleDeps extends Omit<BillingDeps, "config" | "stripe" | "store"> {
  config: () => PaddleConfig | null;
  store: () => ReturnType<BillingDeps["store"]> & {
    /** the user's live recurring subscription (trialing, active, past_due), for an upgrade */
    openSubscription?(userId: string): Promise<{ id: string; priceId: string | null } | null>;
  };
  paddle: () => {
    subscription(id: string): Promise<PaddleSubscription>;
    portalUrl(customerId: string): Promise<string | null>;
    preview?(subscriptionId: string, priceId: string, interval: Interval): Promise<UpgradeAmounts>;
    /** move a subscription to another price, prorated now (Member → VIP) */
    upgrade?(subscriptionId: string, priceId: string): Promise<void>;
  };
  /** the paid tier the user holds now; falls back to memberCheck (which cannot tell VIP apart) */
  tierCheck?: () => Promise<"vip" | "member" | "not-member" | "unknown">;
}

const PASS_DAYS = 30;

/** What the browser passes to Paddle.Checkout.open. */
export interface PaddleCheckoutPayload {
  token: string;
  environment: PaddleEnvironment;
  priceId: string;
  customer: { id: string } | { email: string } | null;
  customData: { user_id: string };
  locale: string;
  successUrl: string;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

const localeOf = (value: unknown): string => (typeof value === "string" && isSupportedLocale(value) ? value : "en");

/**
 * Our locale → Paddle checkout language. Paddle names the Chinese scripts and
 * plain Portuguese; the other codes are passed as they are. Which of our 13
 * languages Paddle's checkout actually renders is not yet checked (needs the
 * sandbox), and an unsupported one shows in English.
 */
export const paddleLocale = (locale: string): string =>
  locale === "zh-CN" ? "zh-Hans" : locale === "zh-TW" ? "zh-Hant" : locale === "pt-BR" ? "pt" : locale;

const tierOf = (deps: PaddleDeps) => (deps.tierCheck ? deps.tierCheck() : deps.memberCheck());

/**
 * POST /api/billing/checkout {tier, interval, locale} → {paddle: PaddleCheckoutPayload}.
 * tier: member (default) | vip; interval: month | year | pass30d (one time, no renewal).
 */
export async function handlePaddleCheckout(request: Request, deps: PaddleDeps): Promise<Response> {
  const cfg = deps.config();
  if (!deps.enabled() || !cfg?.clientToken) return json({ error: "checkout-disabled" }, 404);
  const body = (await request.json().catch(() => ({}))) as { tier?: string; interval?: string; locale?: unknown };
  const tier: PaidTier | null = body.tier === undefined || body.tier === "member" ? "member" : body.tier === "vip" ? "vip" : null;
  const interval: PaddleInterval | null =
    body.interval === "month" || body.interval === "year" || body.interval === "pass30d" ? body.interval : null;
  const priceId = tier && interval ? cfg.tiers[tier][interval] : null;
  if (!tier || !interval || !priceId) return json({ error: "bad-interval" }, 400);
  const locale = localeOf(body.locale);

  const user = await deps.currentUser();
  if (!user) return json({ error: "unauthenticated" }, 401);
  // Fail closed: a failed lookup must not let a paying member buy twice.
  const held = await tierOf(deps);
  if (held === "unknown") return json({ error: "lookup-failed" }, 503);
  if (held === "vip") return json({ error: tier === "vip" ? "already-vip" : "already-member" }, 409);
  if (held === "member" && tier === "member") return json({ error: "already-member" }, 409);

  try {
    const store = deps.store();
    if (await store.hasOpenSubscription(user.id)) {
      if (held === "member" && tier === "vip") {
        return json({ error: interval === "pass30d" ? "pass-conflict" : "upgrade-available" }, 409);
      }
      return json({ error: "already-subscribed" }, 409);
    }
    // A returning buyer keeps their Paddle customer (and its saved card); a
    // new one is created by Paddle from the email, and the first webhook links it.
    const customerId = await store.customerFor(user.id);
    const payload: PaddleCheckoutPayload = {
      token: cfg.clientToken,
      environment: cfg.environment,
      priceId,
      customer: customerId ? { id: customerId } : user.email ? { email: user.email } : null,
      customData: { user_id: user.id },
      locale: paddleLocale(locale),
      successUrl: `${deps.url("/account", locale)}?checkout=success`,
    };
    return json({ paddle: payload, trial: false });
  } catch (e) {
    deps.log("paddle checkout failed", { error: String(e) });
    return json({ error: "store-error" }, 502);
  }
}

export type UpgradeQuote = UpgradeAmounts & { interval: Interval; confirmation: string };

/** Preview first, then confirm that same subscription, interval and pricing. Only webhooks grant access. */
export async function handlePaddleUpgrade(request: Request, deps: PaddleDeps, operation: "preview" | "confirm" = "confirm"): Promise<Response> {
  const cfg = deps.config();
  if (!deps.enabled() || !cfg) return json({ error: "checkout-disabled" }, 404);
  const body = await request.json().catch(() => null);
  const { interval, action, confirmation } = body ?? {};
  if (interval !== "month" && interval !== "year") return json({ error: "bad-interval" }, 400);
  if (action !== operation || (operation === "confirm" && (typeof confirmation !== "string" || !confirmation))) {
    return json({ error: "bad-upgrade" }, 400);
  }
  const user = await deps.currentUser();
  if (!user) return json({ error: "unauthenticated" }, 401);
  const held = await tierOf(deps);
  if (held === "unknown") return json({ error: "lookup-failed" }, 503);
  if (held === "vip") return json({ error: "already-vip" }, 409);
  if (held !== "member") return json({ error: "no-member-subscription" }, 409);
  try {
    const paddle = deps.paddle();
    if (!paddle.preview || !paddle.upgrade) return json({ error: "checkout-disabled" }, 404);
    const open = await deps.store().openSubscription?.(user.id);
    const current = open ? paddleTierAndInterval(open.priceId, cfg) : null;
    if (!open || !current || current.tier !== "member" || current.interval === "pass30d") {
      return json({ error: "no-member-subscription" }, 409);
    }
    if (interval !== current.interval) return json({ error: "interval-mismatch" }, 409);
    const target = cfg.tiers.vip[current.interval];
    const mapped = paddleTierAndInterval(target, cfg);
    if (!target || mapped?.tier !== "vip" || mapped.interval !== interval) return json({ error: "vip-not-priced" }, 400);

    // The local row may lag Paddle. Never replace another item or undo a scheduled change.
    const live = await paddle.subscription(open.id);
    if (
      live.id !== open.id || live.status !== "active" || live.scheduled_change ||
      (live.custom_data?.user_id != null && live.custom_data.user_id !== user.id) ||
      live.billing_cycle?.interval !== interval || live.billing_cycle?.frequency !== 1 ||
      live.items?.length !== 1 || live.items[0].price?.id !== open.priceId || live.items[0].quantity !== 1
    ) return json({ error: "subscription-changed" }, 409);

    const amounts = await paddle.preview(open.id, target, current.interval);
    // Compare against a new provider preview. No identifiers or customer details need to leave the server.
    const fingerprint = createHash("sha256").update(JSON.stringify([
      user.id, open.id, open.priceId, target, interval, amounts.currency, amounts.dueNow, amounts.recurring,
    ])).digest("hex");
    if (operation === "preview") return json({ ...amounts, interval: current.interval, confirmation: fingerprint } satisfies UpgradeQuote);
    if (confirmation !== fingerprint) return json({ error: "quote-changed" }, 409);
    await paddle.upgrade(open.id, target);
    return json({ upgraded: true });
  } catch (e) {
    deps.log("paddle upgrade failed", { error: String(e) });
    return json({ error: "paddle-error" }, 502);
  }
}

/** POST /api/billing/portal {locale} → {url} of Paddle's customer portal (manage, cancel, invoices). */
export async function handlePaddlePortal(request: Request, deps: PaddleDeps): Promise<Response> {
  if (!deps.config()) return json({ error: "billing-disabled" }, 404);
  await request.json().catch(() => ({}));
  const user = await deps.currentUser();
  if (!user) return json({ error: "unauthenticated" }, 401);
  try {
    const customer = await deps.store().customerFor(user.id);
    if (!customer) return json({ error: "no-customer" }, 404);
    const url = await deps.paddle().portalUrl(customer);
    if (!url) return json({ error: "no-portal-url" }, 502);
    return json({ url });
  } catch (e) {
    deps.log("paddle portal failed", { error: String(e) });
    return json({ error: "paddle-error" }, 502);
  }
}

interface PaddleEvent {
  event_id?: string;
  event_type?: string;
  occurred_at?: string;
  data?: unknown;
}

/**
 * POST /api/billing/paddle-webhook. Only a correctly signed, fresh Paddle
 * event moves an entitlement. `subscription.*` events carry the whole
 * subscription and grant trials, hold renewals and revoke; paid time is
 * granted only by `transaction.completed`, through the period that
 * transaction billed. A store failure answers 500 so Paddle retries;
 * everything else answers 200 (events we ignore included).
 */
export async function handlePaddleWebhook(request: Request, deps: PaddleDeps): Promise<Response> {
  const cfg = deps.config();
  if (!cfg?.webhookSecret) return json({ error: "webhook-disabled" }, 404);
  const payload = await request.text();
  const nowSeconds = Math.floor(deps.now().getTime() / 1000);
  if (!verifyPaddleSignature(payload, request.headers.get("paddle-signature"), cfg.webhookSecret, nowSeconds)) {
    return json({ error: "bad-signature" }, 400);
  }
  let event: PaddleEvent;
  try {
    event = JSON.parse(payload) as PaddleEvent;
  } catch {
    return json({ error: "bad-payload" }, 400);
  }
  const type = event.event_type ?? "";
  const occurred = event.occurred_at ? Date.parse(event.occurred_at) : NaN;
  if (!Number.isFinite(occurred) || !event.data || typeof event.data !== "object") return json({ error: "bad-payload" }, 400);
  const eventAt = new Date(occurred);

  const done = (result: string) => {
    if (result === "no-user") deps.log("paddle webhook: no user for event", { event: event.event_id, type });
    return json({ received: true, result });
  };
  try {
    if (type.startsWith("subscription.")) {
      return done(await syncSubscription(deps.store(), paddleSnapshot(event.data as PaddleSubscription, cfg), eventAt, deps.now()));
    }
    if (type === "transaction.completed") {
      const txn = event.data as PaddleTransaction;
      if (!txn.subscription_id) {
        // A one-time 30-day pass: its own entitlement row, keyed by the
        // transaction, from the event time; a redelivery is stale.
        const bought = paddleTierAndInterval(txn.items?.[0]?.price?.id, cfg);
        const userId = transactionUserId(txn);
        if (!bought || bought.interval !== "pass30d" || !userId) return done("ignored");
        const expiresAt = new Date(eventAt.getTime() + (PASS_DAYS * 24 + GRACE_HOURS) * 3600_000).toISOString();
        return done(await deps.store().applyEntitlement(userId, txn.id, { action: "grant", expiresAt, tier: bought.tier }, eventAt.toISOString()));
      }
      const snap = paddleSnapshot(await deps.paddle().subscription(txn.subscription_id), cfg);
      // Extend only through the period this transaction billed, never further.
      const paidThrough = transactionPaidThrough(txn);
      const currentPeriodEnd =
        paidThrough != null && snap.currentPeriodEnd != null ? Math.min(paidThrough, snap.currentPeriodEnd) : (paidThrough ?? snap.currentPeriodEnd);
      return done(
        await syncSubscription(
          deps.store(),
          { ...snap, paid: true, currentPeriodEnd, userId: snap.userId ?? transactionUserId(txn) },
          eventAt,
          deps.now(),
        ),
      );
    }
  } catch (e) {
    deps.log("paddle webhook sync failed", { event: event.event_id, error: String(e) });
    return json({ error: "sync-failed" }, 500);
  }
  return done("ignored");
}
