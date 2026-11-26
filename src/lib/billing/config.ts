/**
 * Membership checkout configuration (Broadcast phase 3). Everything is
 * environment, nothing is code: prices shown on the page, Stripe price ids,
 * and keys. Checkout is off unless NEXT_PUBLIC_WASFUN_CHECKOUT is exactly "on"
 * AND the server holds a secret key and both price ids; while off, the
 * Membership page offers invite codes only and the billing routes 404.
 */
import { parsePrice } from "@/lib/plans/config";
import { paddleConfig } from "./paddle";

export type Interval = "month" | "year";

/** Days of free trial on a first subscription. Not a price, so a constant. */
export const TRIAL_DAYS = 7;
/** Access outlives the paid-through date by this much, so a late renewal webhook never locks a paying member out. */
export const GRACE_HOURS = 48;

export interface DisplayPrices {
  currency: string;
  month: number | null;
  year: number | null;
}

/** Prices shown on the page (display only; Stripe's price ids decide what is charged). */
export function displayPrices(env: Record<string, string | undefined> = process.env): DisplayPrices {
  return {
    currency: env.WASFUN_PRICE_CURRENCY?.trim() || "USD",
    month: parsePrice(env.WASFUN_PRICE_MEMBER_MONTHLY),
    year: parsePrice(env.WASFUN_PRICE_MEMBER_YEARLY),
  };
}

export interface StripeConfig {
  secretKey: string;
  webhookSecret: string | null;
  prices: Record<Interval, string | null>;
}

/**
 * Server-side Stripe settings, or null without a secret key. Price ids are
 * optional here on purpose: the webhook and the customer portal must keep
 * working for existing members even if checkout is switched off by removing a
 * price.
 */
export function stripeConfig(env: Record<string, string | undefined> = process.env): StripeConfig | null {
  const secretKey = env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) return null;
  return {
    secretKey,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET?.trim() || null,
    prices: { month: env.STRIPE_PRICE_MEMBER_MONTHLY?.trim() || null, year: env.STRIPE_PRICE_MEMBER_YEARLY?.trim() || null },
  };
}

/**
 * Checkout is offered only when everything a purchase needs to END in a
 * membership is present: the flag, both Stripe prices and both display
 * prices, the webhook secret (without it people would pay and never be
 * granted), and the service-role key the webhook writes with.
 */
export function checkoutEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const p = displayPrices(env);
  const common =
    env.NEXT_PUBLIC_WASFUN_CHECKOUT === "on" &&
    !!env.SUPABASE_SERVICE_ROLE_KEY?.trim() &&
    !!env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
    p.month !== null &&
    p.year !== null;
  if (!common) return false;
  if (billingProvider(env) === "paddle") {
    const pc = paddleConfig(env);
    return pc !== null && pc.prices.month !== null && pc.prices.year !== null && pc.webhookSecret !== null && pc.clientToken !== null;
  }
  const cfg = stripeConfig(env);
  return cfg !== null && cfg.prices.month !== null && cfg.prices.year !== null && cfg.webhookSecret !== null;
}

export type BillingProvider = "stripe" | "paddle";

/**
 * Which provider the billing routes use. Stripe unless WASFUN_BILLING_PROVIDER
 * is exactly "paddle" (Stripe does not open accounts in Taiwan; see paddle.ts).
 */
export const billingProvider = (env: Record<string, string | undefined> = process.env): BillingProvider =>
  env.WASFUN_BILLING_PROVIDER?.trim() === "paddle" ? "paddle" : "stripe";

/** A free trial is offered only through Stripe: a Paddle trial lives on the price, so it could not be limited to one per account. */
export const trialOffered = (env: Record<string, string | undefined> = process.env): boolean => billingProvider(env) === "stripe";

export const intervalOf = (priceId: string | null | undefined, cfg: StripeConfig): Interval | null =>
  priceId && priceId === cfg.prices.month ? "month" : priceId && priceId === cfg.prices.year ? "year" : null;
