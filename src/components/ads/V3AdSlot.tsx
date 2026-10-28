"use client";

import { usePathname } from "@/i18n/navigation";
import { AdSlot } from "./AdSlot";

/**
 * A page's in-flow ad break (layout B): one per public page, after the
 * page's answer. Renders nothing until the build has ads switched on
 * (NEXT_PUBLIC_ADS_ENABLED, AdSense client and unit; AdSlot), and never on
 * the Pick screen, even if placed there by mistake. Members see none (AdSlot).
 */
export function V3AdSlot({ slot }: { slot: string }) {
  const pathname = usePathname();
  if (/^\/pick(\/|$)/.test(pathname)) return null;
  return <AdSlot placement={slot} />;
}
