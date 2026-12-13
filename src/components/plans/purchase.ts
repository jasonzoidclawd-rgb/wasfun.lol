import { goToStripe } from "@/components/membership/go-to-billing";
import type { Interval } from "@/lib/billing/config";
import type { PaddleInterval, PaidTier } from "@/lib/billing/paddle";
import type { UpgradeQuote } from "@/lib/billing/paddle-handlers";

type Purchase = { error: string } | { quote: UpgradeQuote } | { upgraded: true } | { checkout: true };

export function upgradePrice(minor: string, currency: string, locale: string): string {
  const formatter = new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "code" });
  return formatter.format(Number(minor) / 10 ** (formatter.resolvedOptions().maximumFractionDigits ?? 2));
}

async function upgrade(interval: Interval, confirmation?: string): Promise<Purchase> {
  try {
    const res = await fetch(confirmation ? "/api/billing/upgrade" : "/api/billing/upgrade/preview", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(confirmation ? { interval, action: "confirm", confirmation } : { interval, action: "preview" }),
    });
    const data = await res.json();
    if (!res.ok) return { error: data.error ?? "error" };
    if (confirmation) return data.upgraded === true ? { upgraded: true } : { error: "unknown-result" };
    if (data.interval !== interval) return { error: "interval-mismatch" };
    if (
      typeof data.confirmation !== "string" || !data.confirmation ||
      typeof data.currency !== "string" || !/^[A-Z]{3}$/.test(data.currency) ||
      ![data.dueNow, data.recurring].every((v) => typeof v === "string" && /^\d+$/.test(v) && Number.isSafeInteger(Number(v)))
    ) return { error: "bad-preview" };
    return { quote: data };
  } catch {
    return { error: "network" };
  }
}

/** Let checkout identify an existing subscription. Even a stale client plan can only initiate a preview. */
export async function startPurchase(tier: PaidTier, interval: PaddleInterval, locale: string): Promise<Purchase> {
  const error = await goToStripe("checkout", { tier, interval, locale });
  if (!error) return { checkout: true };
  if (tier !== "vip" || error !== "upgrade-available") return { error };
  if (interval === "pass30d") return { error: "pass-conflict" };
  return upgrade(interval);
}

export const confirmUpgrade = (quote: UpgradeQuote) => upgrade(quote.interval, quote.confirmation);
