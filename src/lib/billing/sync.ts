/**
 * Stripe subscription → membership entitlement. One subscription owns at most
 * one `entitlements` row (kind "member"), keyed by
 * `entitlements.billing_subscription_id` (unique). The mapping is pure; the
 * storage it drives makes every write safe under concurrent, out-of-order
 * webhook delivery:
 *
 *   - the row is created with insert-or-ignore on the unique key, so two
 *     concurrent events can never create two rows;
 *   - every update carries its Stripe event time and applies only when newer
 *     than the row's `billing_event_at` (a revocation also wins a same-second
 *     tie), in one statement, so an older event never overwrites a newer one;
 *   - a revocation for a subscription with no row yet leaves a revoked row
 *     behind, so an older grant delivered after it cannot create access;
 *   - a row an admin revoked is never re-activated by billing.
 */
import { GRACE_HOURS } from "./config";

export interface SubscriptionSnapshot {
  id: string;
  customer: string;
  status: string;
  priceId: string | null;
  interval: "month" | "year" | null;
  /** unix seconds */
  trialEnd: number | null;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
  /** user id from subscription metadata, when checkout set it */
  userId: string | null;
  /** the paid tier the price buys (Paddle); Stripe sells Member only, so absent means member */
  tier?: PaidTier;
  /**
   * The event proves the current period is paid (invoice.paid, or a paid
   * checkout session). Only then does an `active` subscription extend access.
   */
  paid?: boolean;
}

export type PaidTier = "member" | "vip";

export type EntitlementTarget =
  /** grant or extend access until expiresAt, as `tier` (member when absent) */
  | { action: "grant"; expiresAt: string; tier?: PaidTier }
  /** end access now */
  | { action: "revoke"; at: string }
  /** leave access exactly as it is (no extension) */
  | { action: "hold" };

const iso = (s: number) => new Date(s * 1000).toISOString();
// Stripe snapshots carry no tier: their grants stay exactly as they were.
const withTier = (target: { action: "grant"; expiresAt: string }, sub: SubscriptionSnapshot): EntitlementTarget =>
  sub.tier ? { ...target, tier: sub.tier } : target;

/**
 * What the member's entitlement should become for this subscription state.
 *
 * `active` extends access only when the event proves payment. At renewal
 * Stripe advances `current_period_end` and sends `customer.subscription.updated`
 * (still `active`) about an hour BEFORE it charges the invoice; extending on
 * that event would hand out the new period even if the charge then fails.
 * So subscription events hold an `active` subscription, and `invoice.paid`
 * (or a paid checkout) extends it. `past_due` holds for the same reason. A
 * trial needs no payment and grants through its end. Stripe's retries end in
 * `invoice.paid` (extend) or `unpaid` / `canceled` (revoke).
 */
export function entitlementFor(sub: SubscriptionSnapshot, now: Date): EntitlementTarget {
  const grace = GRACE_HOURS * 3600;
  switch (sub.status) {
    case "trialing": {
      const end = sub.trialEnd ?? sub.currentPeriodEnd;
      return end ? withTier({ action: "grant", expiresAt: iso(end + grace) }, sub) : { action: "hold" };
    }
    case "active":
      if (!sub.paid) return { action: "hold" };
      return sub.currentPeriodEnd ? withTier({ action: "grant", expiresAt: iso(sub.currentPeriodEnd + grace) }, sub) : { action: "hold" };
    case "past_due":
    case "incomplete":
      return { action: "hold" };
    case "canceled":
    case "unpaid":
    case "incomplete_expired":
    case "paused": // trial ended without a payment method; `resumed` re-grants
      return { action: "revoke", at: now.toISOString() };
    default:
      return { action: "hold" };
  }
}

/** Thrown by a store when the user no longer exists (account deleted). */
export class MissingUserError extends Error {}

export interface SubscriptionRecord {
  id: string;
  userId: string;
  customerId: string;
  status: string;
  priceId: string | null;
  interval: "month" | "year" | null;
  trialEnd: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  eventAt: string;
  /** billing_subscriptions.plan_tier; absent = member */
  planTier?: PaidTier;
}

export interface BillingStore {
  /** user for a Stripe customer id */
  userForCustomer(customerId: string): Promise<string | null>;
  linkCustomer(userId: string, customerId: string): Promise<void>;
  /** Insert-or-update the subscription record, only if eventAt is newer than the stored one. */
  recordSubscription(row: SubscriptionRecord): Promise<void>;
  /**
   * Apply a target to the subscription's entitlement atomically (see file
   * comment). Returns "stale" when a newer event already applied.
   */
  applyEntitlement(userId: string, subscriptionId: string, target: EntitlementTarget, eventAt: string): Promise<"applied" | "stale">;
}

export type SyncResult = "applied" | "stale" | "no-user";

export async function syncSubscription(store: BillingStore, sub: SubscriptionSnapshot, eventAt: Date, now: Date): Promise<SyncResult> {
  const userId = sub.userId ?? (await store.userForCustomer(sub.customer));
  if (!userId) return "no-user";
  const at = eventAt.toISOString();
  try {
    if (sub.userId) await store.linkCustomer(sub.userId, sub.customer);
    const result = await store.applyEntitlement(userId, sub.id, entitlementFor(sub, now), at);
    await store.recordSubscription({
      id: sub.id,
      userId,
      customerId: sub.customer,
      status: sub.status,
      priceId: sub.priceId,
      interval: sub.interval,
      trialEnd: sub.trialEnd ? iso(sub.trialEnd) : null,
      currentPeriodEnd: sub.currentPeriodEnd ? iso(sub.currentPeriodEnd) : null,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      eventAt: at,
      ...(sub.tier ? { planTier: sub.tier } : {}),
    });
    return result;
  } catch (e) {
    // The account was deleted: nothing to grant, and retrying won't help.
    if (e instanceof MissingUserError) return "no-user";
    throw e;
  }
}
