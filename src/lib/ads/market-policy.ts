/**
 * Ads by market (owner decision 2026-12-06,
 * docs/plans/2026-12-06-monetization-and-tiered-plans.md section 2.2). The
 * country comes from /api/me/plan (CF-IPCountry), never from a static page.
 *
 * - house-only: Mainland China. pagead2.googlesyndication.com is blocked
 *   there, so the AdSense script never loads; primary slots show our own
 *   Member / overlay promo instead and the rest stay empty.
 * - primary-only: PPP and sanctioned markets. High-viewability slots only;
 *   deep-list and end-of-page slots are skipped. (The plan's reason, that
 *   low-CTR tail impressions lower Smart Pricing site-wide, is unverified.)
 * - full: every other market, and an unknown country.
 */
export type AdPolicy = "full" | "primary-only" | "house-only";
export type SlotMode = "ad" | "house" | "none";

const PRIMARY_ONLY = new Set(["TR", "VN", "BR", "MX", "AR", "CO", "CL", "PE", "PH", "ID", "TH", "RU", "BY"]);

/** Slots that sit where readers look: the side rails and each page's first break. */
export const PRIMARY_PLACEMENTS = [
  "rail", "rail-augment", "rail-tier-list", "v3-augment-mid", "v3-home", "home-plans",
  "v3-champion", "v3-champions", "v3-augments", "v3-tier-list", "v3-patch-notes", "v3-guide",
] as const;

/** Mainland China: the primary in-flow slots that carry our own promo. */
export const HOUSE_PLACEMENTS = ["v3-augment-mid", "v3-champion", "v3-home"] as const;

export function adPolicyForMarket(country: string | null): AdPolicy {
  if (country === "CN") return "house-only";
  if (country && PRIMARY_ONLY.has(country)) return "primary-only";
  return "full";
}

export function slotModeFor(policy: AdPolicy, placement: string): SlotMode {
  if (policy === "house-only") return (HOUSE_PLACEMENTS as readonly string[]).includes(placement) ? "house" : "none";
  if (policy === "primary-only") return (PRIMARY_PLACEMENTS as readonly string[]).includes(placement) ? "ad" : "none";
  return "ad";
}
