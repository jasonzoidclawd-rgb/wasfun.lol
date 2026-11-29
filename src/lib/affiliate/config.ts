import { affiliateEnabled } from "@/lib/plans/flags";
import gear from "./gear.json";

/**
 * Shop hosts a gear link may point at (owner decision 2026-11-28: try
 * Amazon Associates and Shopee Taiwan affiliate links for 60 days). Anything
 * else, an http:// link or a look-alike domain, is dropped, so a typo never
 * sends a visitor somewhere unexpected.
 */
export const AFFILIATE_HOSTS: ReadonlySet<string> = new Set([
  "amzn.to",
  "amazon.com",
  "www.amazon.com",
  "amazon.co.jp",
  "www.amazon.co.jp",
  "s.shopee.tw",
  "shopee.tw",
]);

/** One piece of gear the owner uses. `locales` limits it to those languages (Shopee Taiwan ships to Taiwan only). */
export type GearItem = { id: string; label: string; url: string; locales?: string[] };

/** A cleaned shop link, or null when the value is not an allowed https link. */
export function affiliateLink(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!AFFILIATE_HOSTS.has(url.hostname)) return null;
  if (url.pathname === "/" || url.pathname === "") return null;
  return url.toString();
}

/** The gear links for a language: none while the flag is off; only allowed links. */
export function gearLinks(locale: string, items: GearItem[] = gear as GearItem[]): (GearItem & { href: string })[] {
  if (!affiliateEnabled()) return [];
  return items.flatMap((item) => {
    const href = affiliateLink(item.url);
    if (!href || (item.locales && !item.locales.includes(locale))) return [];
    return [{ ...item, href }];
  });
}
