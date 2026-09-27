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
import { checkoutEnabled, stripeConfig } from "./config";
import type { BillingDeps } from "./handlers";

type Service = ReturnType<typeof createServiceClient>;

function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export function supabaseBillingStore(db: Service): ReturnType<BillingDeps["store"]> {
  return {
    async userForCustomer(customerId) {
      const data = must(await db.from("billing_customers").select("user_id").eq("stripe_customer_id", customerId).maybeSingle());
      return (data as { user_id: string } | null)?.user_id ?? null;
    },
    async customerFor(userId) {
      const data = must(await db.from("billing_customers").select("stripe_customer_id").eq("user_id", userId).maybeSingle());
      return (data as { stripe_customer_id: string } | null)?.stripe_customer_id ?? null;
    },
    async linkCustomer(userId, customerId) {
      must(await db.from("billing_customers").upsert({ user_id: userId, stripe_customer_id: customerId }, { onConflict: "user_id" }));
    },
    async hasSubscriptionHistory(userId) {
      const data = must(await db.from("billing_subscriptions").select("stripe_subscription_id").eq("user_id", userId).limit(1));
      return ((data as unknown[] | null) ?? []).length > 0;
    },
    async getSubscription(id) {
      const data = must(
        await db.from("billing_subscriptions").select("entitlement_id,last_event_at").eq("stripe_subscription_id", id).maybeSingle(),
      ) as { entitlement_id: string | null; last_event_at: string | null } | null;
      return data ? { entitlementId: data.entitlement_id, lastEventAt: data.last_event_at } : null;
    },
    async upsertSubscription(r) {
      must(
        await db.from("billing_subscriptions").upsert(
          {
            stripe_subscription_id: r.id,
            user_id: r.userId,
            stripe_customer_id: r.customerId,
            status: r.status,
            price_id: r.priceId,
            billing_interval: r.interval,
            trial_end: r.trialEnd,
            current_period_end: r.currentPeriodEnd,
            cancel_at_period_end: r.cancelAtPeriodEnd,
            entitlement_id: r.entitlementId,
            last_event_at: r.lastEventAt,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "stripe_subscription_id" },
        ),
      );
    },
    async insertEntitlement(userId, target, note) {
      const data = must(
        await db
          .from("entitlements")
          .insert({ user_id: userId, kind: "member", status: target.status, expires_at: target.expiresAt, note })
          .select("id")
          .single(),
      ) as { id: string };
      return data.id;
    },
    async updateEntitlement(id, target) {
      must(
        await db
          .from("entitlements")
          .update({ status: target.status, expires_at: target.expiresAt, updated_at: new Date().toISOString() })
          .eq("id", id),
      );
    },
  };
}

let stripeClient: Stripe | null = null;

export function createBillingDeps(): BillingDeps {
  return {
    enabled: () => checkoutEnabled(),
    config: () => stripeConfig(),
    stripe: () => (stripeClient ??= new Stripe(stripeConfig()!.secretKey)),
    store: () => supabaseBillingStore(createServiceClient()),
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
    isMember: async () => {
      try {
        return (await requireActiveEntitlement()).ok;
      } catch {
        return false;
      }
    },
    url: (path, locale) => localizedUrl(path, locale as Locale),
    now: () => new Date(),
  };
}
