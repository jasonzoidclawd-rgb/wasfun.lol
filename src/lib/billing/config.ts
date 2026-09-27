/**
 * Membership checkout configuration (Broadcast phase 3). Everything is
 * environment, nothing is code: prices shown on the page, Stripe price ids,
 * and keys. Checkout is off unless NEXT_PUBLIC_WASFUN_CHECKOUT is exactly "on"
 * AND the server holds a secret key and both price ids; while off, the
 * Membership page offers invite codes only and the billing routes 404.
 */
import { parsePrice } from "@/lib/plans/config";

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
  prices: Record<Interval, string>;
}

/** Server-side Stripe settings, or null when anything required is missing. */
export function stripeConfig(env: Record<string, string | undefined> = process.env): StripeConfig | null {
  const secretKey = env.STRIPE_SECRET_KEY?.trim();
  const month = env.STRIPE_PRICE_MEMBER_MONTHLY?.trim();
  const year = env.STRIPE_PRICE_MEMBER_YEARLY?.trim();
  if (!secretKey || !month || !year) return null;
  return { secretKey, webhookSecret: env.STRIPE_WEBHOOK_SECRET?.trim() || null, prices: { month, year } };
}

/** Checkout is offered: the flag is on, Stripe is configured, and both display prices are set. */
export function checkoutEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const p = displayPrices(env);
  return env.NEXT_PUBLIC_WASFUN_CHECKOUT === "on" && stripeConfig(env) !== null && p.month !== null && p.year !== null;
}

export const intervalOf = (priceId: string | null | undefined, cfg: StripeConfig): Interval | null =>
  priceId === cfg.prices.month ? "month" : priceId === cfg.prices.year ? "year" : null;
