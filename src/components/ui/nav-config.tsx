import type { Locale } from "@/i18n/routing";
import { LOCALE_META } from "@/i18n/locales";

export const LOCALE_LABELS: Record<Locale, { label: string; short: string }> = Object.fromEntries(
  Object.entries(LOCALE_META).map(([code, meta]) => [code, { label: meta.label, short: meta.short }]),
) as Record<Locale, { label: string; short: string }>;

/** A champion's Plan tab belongs to Plan, not Champions. */
export const PLAN_TAB = /^\/champions\/[^/]+\/plan$/;

// Broadcast nav: the five sections of the site. Advisor, Items and the damage
// sim stay reachable from Tools, the footer and the phone More sheet.
export const NAV_ITEMS = [
  { href: "/champions", key: "champions", match: ["/champions"] },
  // the tier lists rank augments, so they sit under Augments
  { href: "/augments", key: "augments", match: ["/augments", "/tier-list"] },
  { href: "/guides", key: "guides", match: ["/guides"] },
  { href: "/plan", key: "plan", match: ["/plan", "/pick", "/plans", PLAN_TAB] },
  { href: "/patch-notes", key: "patch", match: ["/patch-notes"] },
  { href: "/tools", key: "tools", match: ["/tools", "/items", "/damage-sim", "/overlay", "/feedback"] },
] as const;

/**
 * Footer "Explore" links after the nav's sections. The tier-list index sits under
 * Augments in the nav and so had no link from any page: only its own rarity
 * pages were linked (from each augment), never the index itself.
 */
export const FOOTER_EXPLORE_EXTRA = [
  { href: "/tier-list", key: "tierList" },
] as const;

export function isNavActive(pathname: string, match: readonly (string | RegExp)[]): boolean {
  if (PLAN_TAB.test(pathname) && !match.includes(PLAN_TAB)) return false;
  return match.some((m) => (typeof m === "string" ? pathname === m || pathname.startsWith(m + "/") : m.test(pathname)));
}

/** `size` in px, or any CSS length ("1em" follows the parent's font size). */
export function Logo({ size = 25 }: { size?: number | string }) {
  const mark = typeof size === "number" ? size * 0.48 : `calc(${size} * .48)`;
  return (
    <span className="flex items-center gap-2.5">
      <span aria-hidden="true" className="block bg-[var(--color-neon-primary)]" style={{ width: mark, height: mark }} />
      <span className="font-display font-extrabold uppercase leading-none text-[var(--color-text-primary)]" style={{ fontSize: size }}>
        wasfun.lol
      </span>
    </span>
  );
}
