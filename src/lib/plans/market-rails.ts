/**
 * How /plans sells in each market (owner decision 2026-12-06,
 * docs/plans/2026-12-06-monetization-and-tiered-plans.md section 2.2). The
 * country comes from /api/me/plan. Wallets are the badges shown beside the
 * buttons; which ones Paddle actually offers a buyer depends on the Paddle
 * dashboard (payment methods switched on there), which this code cannot see.
 */
export type MarketCheckoutProfile = {
  group: "cn" | "kr" | "tier1" | "eea" | "ppp" | "sanctioned" | "default";
  /** false: no Paddle button (cards and wallets are refused there); codes only */
  checkoutAvailable: boolean;
  /** the 30-day pass (no renewal) is the first tab */
  passFirst: boolean;
  /** the prepaid code box sits above the plans */
  redeemFirst: boolean;
  emailOtpFirst: boolean;
  wallets: string[];
};

const TIER1 = new Set(["US", "CA", "TW", "HK", "JP", "SG", "AU", "NZ"]);
const EEA = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT",
  "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO", "GB", "CH",
]);
const PPP = new Set(["TR", "VN", "BR", "MX", "AR", "CO", "CL", "PE", "PH", "ID", "TH"]);
const SANCTIONED = new Set(["RU", "BY"]);
const CARDS = ["Visa", "Mastercard", "Apple Pay", "Google Pay", "PayPal"];

export function marketCheckoutProfile(country: string | null, locale: string): MarketCheckoutProfile {
  const base = { checkoutAvailable: true, passFirst: false, redeemFirst: false, emailOtpFirst: locale === "zh-CN" };
  if (country === "CN") return { ...base, group: "cn", passFirst: true, redeemFirst: true, emailOtpFirst: true, wallets: ["Alipay"] };
  if (country === "KR") return { ...base, group: "kr", wallets: ["KakaoPay", "Naver Pay", "Samsung Pay", "Visa", "Mastercard"] };
  if (country && SANCTIONED.has(country)) return { ...base, group: "sanctioned", checkoutAvailable: false, redeemFirst: true, wallets: [] };
  if (country && PPP.has(country)) return { ...base, group: "ppp", passFirst: true, wallets: CARDS };
  if (country && EEA.has(country)) {
    const local = country === "NL" ? ["iDEAL"] : country === "BE" ? ["Bancontact"] : country === "PL" ? ["BLIK"] : [];
    return { ...base, group: "eea", wallets: [...local, ...CARDS] };
  }
  if (country && TIER1.has(country)) return { ...base, group: "tier1", wallets: CARDS };
  return { ...base, group: "default", wallets: CARDS };
}
