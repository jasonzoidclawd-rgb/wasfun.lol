/**
 * Stripe subscription → membership entitlement. One subscription owns one
 * `entitlements` row (kind "member"), linked through billing_subscriptions.
 * Pure mapping first, then an applier over injectable storage so the webhook
 * is tested without Stripe or Supabase.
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
}

export type EntitlementTarget =
  | { status: "active"; expiresAt: string }
  | { status: "revoked"; expiresAt: string | null }
  | null;

const iso = (s: number) => new Date(s * 1000).toISOString();

/**
 * What the member's entitlement should be for this subscription state.
 * `null` means "no entitlement yet" (checkout not completed).
 */
export function entitlementFor(sub: SubscriptionSnapshot, now: Date): EntitlementTarget {
  const grace = GRACE_HOURS * 3600;
  switch (sub.status) {
    case "trialing": {
      const end = sub.trialEnd ?? sub.currentPeriodEnd;
      return end ? { status: "active", expiresAt: iso(end + grace) } : null;
    }
    case "active":
    case "past_due": // Stripe is retrying the card: keep access through the paid period
      return sub.currentPeriodEnd ? { status: "active", expiresAt: iso(sub.currentPeriodEnd + grace) } : null;
    case "canceled":
    case "unpaid":
    case "incomplete_expired":
      return { status: "revoked", expiresAt: now.toISOString() };
    default: // incomplete, paused: nothing granted
      return null;
  }
}

export interface BillingStore {
  /** user for a Stripe customer id */
  userForCustomer(customerId: string): Promise<string | null>;
  linkCustomer(userId: string, customerId: string): Promise<void>;
  /** stored row for the subscription */
  getSubscription(id: string): Promise<{ entitlementId: string | null; lastEventAt: string | null } | null>;
  upsertSubscription(row: {
    id: string;
    userId: string;
    customerId: string;
    status: string;
    priceId: string | null;
    interval: "month" | "year" | null;
    trialEnd: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    entitlementId: string | null;
    lastEventAt: string;
  }): Promise<void>;
  insertEntitlement(userId: string, target: { status: string; expiresAt: string | null }, note: string): Promise<string>;
  updateEntitlement(id: string, target: { status: string; expiresAt: string | null }): Promise<void>;
}

export type SyncResult = "applied" | "stale" | "no-user";

/**
 * Apply one subscription state, idempotently and in order: an event older
 * than the last one applied to this subscription is ignored (Stripe does not
 * guarantee delivery order).
 */
export async function syncSubscription(store: BillingStore, sub: SubscriptionSnapshot, eventAt: Date, now: Date): Promise<SyncResult> {
  const userId = sub.userId ?? (await store.userForCustomer(sub.customer));
  if (!userId) return "no-user";
  if (sub.userId) await store.linkCustomer(sub.userId, sub.customer);

  const existing = await store.getSubscription(sub.id);
  if (existing?.lastEventAt && new Date(existing.lastEventAt) > eventAt) return "stale";

  const target = entitlementFor(sub, now);
  let entitlementId = existing?.entitlementId ?? null;
  if (target) {
    if (entitlementId) await store.updateEntitlement(entitlementId, target);
    else if (target.status === "active") entitlementId = await store.insertEntitlement(userId, target, `stripe:${sub.id}`);
  }

  await store.upsertSubscription({
    id: sub.id,
    userId,
    customerId: sub.customer,
    status: sub.status,
    priceId: sub.priceId,
    interval: sub.interval,
    trialEnd: sub.trialEnd ? iso(sub.trialEnd) : null,
    currentPeriodEnd: sub.currentPeriodEnd ? iso(sub.currentPeriodEnd) : null,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    entitlementId,
    lastEventAt: eventAt.toISOString(),
  });
  return "applied";
}
