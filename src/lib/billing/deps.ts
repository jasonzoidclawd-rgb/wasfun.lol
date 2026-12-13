/**
 * Real dependencies for the billing routes: Stripe, the Supabase service
 * client (writes billing rows and the linked entitlement; never exposed to
 * the browser), and the cookie session for the current user.
 */
import Stripe from "stripe";
import { createServiceClient, requireActiveEntitlement } from "@/lib/entitlements/server";
import { createClient } from "@/lib/supabase/server";
import { localizedUrl } from "@/lib/site";
import type { Locale } from "@/i18n/routing";
import { checkoutEnabled, stripeConfig, type BillingProvider } from "./config";
import type { BillingDeps } from "./handlers";
import { createPaddlePortalUrl, fetchPaddleSubscription, paddleConfig, previewPaddleUpgrade, upgradePaddleSubscription } from "./paddle";
import type { PaddleDeps } from "./paddle-handlers";
import { MissingUserError, type EntitlementTarget } from "./sync";

type Service = ReturnType<typeof createServiceClient>;
type DbError = { message: string; code?: string } | null;

const OPEN_STATUSES = ["trialing", "active", "past_due", "incomplete"];
/** Statuses Stripe never leaves: they also win a same-second tie. */
const TERMINAL_STATUSES = new Set(["canceled", "unpaid", "incomplete_expired"]);

/** Foreign-key violation on user_id: the account no longer exists. */
function check<T>(result: { data: T; error: DbError }): T {
  if (result.error) {
    if (result.error.code === "23503") throw new MissingUserError(result.error.message);
    throw new Error(result.error.message);
  }
  return result.data;
}

/** `provider` only labels the entitlement note; the billing columns hold either provider's ids. */
export function supabaseBillingStore(db: Service, provider: BillingProvider = "stripe"): ReturnType<BillingDeps["store"]> {
  return {
    async userForCustomer(customerId) {
      const data = check(await db.from("billing_customers").select("user_id").eq("stripe_customer_id", customerId).maybeSingle());
      return (data as { user_id: string } | null)?.user_id ?? null;
    },
    async customerFor(userId) {
      const data = check(await db.from("billing_customers").select("stripe_customer_id").eq("user_id", userId).maybeSingle());
      return (data as { stripe_customer_id: string } | null)?.stripe_customer_id ?? null;
    },
    async linkCustomer(userId, customerId) {
      check(await db.from("billing_customers").upsert({ user_id: userId, stripe_customer_id: customerId }, { onConflict: "user_id" }));
    },
    async hasSubscriptionHistory(userId) {
      const data = check(await db.from("billing_subscriptions").select("stripe_subscription_id").eq("user_id", userId).limit(1));
      return ((data as unknown[] | null) ?? []).length > 0;
    },
    async hasOpenSubscription(userId) {
      const data = check(
        await db.from("billing_subscriptions").select("stripe_subscription_id").eq("user_id", userId).in("status", OPEN_STATUSES).limit(1),
      );
      return ((data as unknown[] | null) ?? []).length > 0;
    },
    async recordSubscription(r) {
      const row = {
        stripe_subscription_id: r.id,
        user_id: r.userId,
        stripe_customer_id: r.customerId,
        status: r.status,
        price_id: r.priceId,
        billing_interval: r.interval,
        trial_end: r.trialEnd,
        current_period_end: r.currentPeriodEnd,
        cancel_at_period_end: r.cancelAtPeriodEnd,
        last_event_at: r.eventAt,
        updated_at: new Date().toISOString(),
        // Paddle only (needs migration 20261206); Stripe rows never send it
        ...(r.planTier ? { plan_tier: r.planTier } : {}),
      };
      // insert once, then update only from a newer event (a terminal status also from a same-second one)
      check(await db.from("billing_subscriptions").upsert(row, { onConflict: "stripe_subscription_id", ignoreDuplicates: true }));
      const update = db.from("billing_subscriptions").update(row).eq("stripe_subscription_id", r.id);
      check(await (TERMINAL_STATUSES.has(r.status) ? update.lte("last_event_at", r.eventAt) : update.lt("last_event_at", r.eventAt)));
    },
    async applyEntitlement(userId, subscriptionId, target: EntitlementTarget, eventAt) {
      if (target.action === "hold") return "applied";
      const now = new Date().toISOString();
      if (target.action === "grant") {
        const inserted = check(
          await db
            .from("entitlements")
            .upsert(
              {
                user_id: userId,
                kind: target.tier ?? "member",
                status: "active",
                expires_at: target.expiresAt,
                billing_subscription_id: subscriptionId,
                billing_event_at: eventAt,
                note: `${provider}:${subscriptionId}`,
              },
              { onConflict: "billing_subscription_id", ignoreDuplicates: true },
            )
            .select("id"),
        ) as unknown[] | null;
        if (inserted?.length) return "applied";
        const updated = check(
          await db
            .from("entitlements")
            // kind follows the tier bought: a Member → VIP upgrade changes this row in place
            .update({ kind: target.tier ?? "member", status: "active", expires_at: target.expiresAt, billing_event_at: eventAt, revoked_by: null, updated_at: now })
            .eq("billing_subscription_id", subscriptionId)
            .lt("billing_event_at", eventAt)
            // never re-activate a row an admin revoked
            .or("revoked_by.is.null,revoked_by.eq.billing")
            // PostgREST applies `or` to the returned rows too: select the filtered column
            .select("id,revoked_by"),
        ) as unknown[] | null;
        return updated?.length ? "applied" : "stale";
      }
      // revoke: a revocation also wins a same-second tie (lte)
      const updated = check(
        await db
          .from("entitlements")
          .update({ status: "revoked", expires_at: target.at, billing_event_at: eventAt, revoked_by: "billing", updated_at: now })
          .eq("billing_subscription_id", subscriptionId)
          .lte("billing_event_at", eventAt)
          .or("revoked_by.is.null,revoked_by.eq.billing")
          .select("id,revoked_by"),
      ) as unknown[] | null;
      if (updated?.length) return "applied";
      // No row yet (the revocation arrived first): leave a revoked one, so an
      // older grant delivered later finds it and is stale instead of creating access.
      const inserted = check(
        await db
          .from("entitlements")
          .upsert(
            {
              user_id: userId,
              kind: "member",
              status: "revoked",
              expires_at: target.at,
              billing_subscription_id: subscriptionId,
              billing_event_at: eventAt,
              revoked_by: "billing",
              note: `${provider}:${subscriptionId}`,
            },
            { onConflict: "billing_subscription_id", ignoreDuplicates: true },
          )
          .select("id"),
      ) as unknown[] | null;
      return inserted?.length ? "applied" : "stale";
    },
  };
}

let stripeClient: Stripe | null = null;

type SharedDeps = Omit<BillingDeps, "config" | "stripe" | "store">;

function sharedDeps(): SharedDeps {
  return {
    enabled: () => checkoutEnabled(),
    currentUser: async () => {
      try {
        const {
          data: { user },
        } = await (await createClient()).auth.getUser();
        return user ? { id: user.id, email: user.email ?? undefined } : null;
      } catch {
        return null;
      }
    },
    memberCheck: async () => {
      try {
        const r = await requireActiveEntitlement();
        // Only a paid-kind membership (member or vip) blocks checkout; a comped trial may upgrade.
        if (r.ok) return r.entitlement.kind === "member" || r.entitlement.kind === "vip" ? "member" : "not-member";
        return r.reason === "lookup-failed" ? "unknown" : "not-member";
      } catch {
        return "unknown";
      }
    },
    url: (path, locale) => localizedUrl(path, locale as Locale),
    now: () => new Date(),
    log: (message, detail) => console.error(`[billing] ${message}`, detail ?? {}),
  };
}

export function createBillingDeps(): BillingDeps {
  return {
    ...sharedDeps(),
    config: () => stripeConfig(),
    stripe: () => (stripeClient ??= new Stripe(stripeConfig()!.secretKey)),
    store: () => supabaseBillingStore(createServiceClient(), "stripe"),
  };
}

export function createPaddleDeps(): PaddleDeps {
  return {
    ...sharedDeps(),
    config: () => paddleConfig(),
    paddle: () => {
      const cfg = paddleConfig()!;
      return {
        subscription: (id) => fetchPaddleSubscription(cfg, id),
        portalUrl: (customerId) => createPaddlePortalUrl(cfg, customerId),
        preview: (id, priceId, interval) => previewPaddleUpgrade(cfg, id, priceId, interval),
        upgrade: (id, priceId) => upgradePaddleSubscription(cfg, id, priceId),
      };
    },
    tierCheck: async () => {
      try {
        const r = await requireActiveEntitlement();
        if (r.ok) return r.entitlement.kind === "vip" ? "vip" : r.entitlement.kind === "member" ? "member" : "not-member";
        return r.reason === "lookup-failed" ? "unknown" : "not-member";
      } catch {
        return "unknown";
      }
    },
    store: () => {
      const db = createServiceClient();
      return {
        ...supabaseBillingStore(db, "paddle"),
        async openSubscription(userId: string) {
          const data = check(
            await db.from("billing_subscriptions").select("stripe_subscription_id,price_id").eq("user_id", userId)
              .in("status", ["trialing", "active", "past_due"]).limit(2),
          ) as { stripe_subscription_id: string; price_id: string | null }[] | null;
          if (data && data.length > 1) throw new Error("Ambiguous subscription for upgrade");
          const row = data?.[0];
          return row ? { id: row.stripe_subscription_id, priceId: row.price_id } : null;
        },
      };
    },
  };
}
