"use client";

import { usePathname } from "@/i18n/navigation";
import { railAllowed } from "@/lib/ads/adsense";
import { AdSlot, type AdVariant } from "./AdSlot";

/**
 * A page's in-flow ad break (layout B), after the page's answer and between
 * its long sections. Renders nothing until the build has ads switched on
 * (NEXT_PUBLIC_ADS_ENABLED, AdSense client and unit; AdSlot), and only on the
 * public reference pages: never on the Pick screen, account or membership
 * pages, even if placed there by mistake. Members see none (AdSlot).
 */
export function V3AdSlot({ slot, variant, className, as }: { slot: string; variant?: AdVariant; className?: string; as?: "div" | "li" }) {
  const pathname = usePathname();
  if (/^\/pick(\/|$)/.test(pathname) || !railAllowed(pathname)) return null;
  return <AdSlot placement={slot} variant={variant} className={className} as={as} />;
}
