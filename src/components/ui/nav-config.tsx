import type { Locale } from "@/i18n/routing";

export const LOCALE_LABELS: Record<Locale, { label: string; short: string }> = {
  en: { label: "English", short: "EN" },
  "zh-TW": { label: "繁體中文", short: "繁中" },
  "zh-CN": { label: "简体中文", short: "简中" },
  ja: { label: "日本語", short: "日本語" },
  ko: { label: "한국어", short: "한국어" },
};

/** A champion's Plan tab belongs to Plan, not Champions. */
export const PLAN_TAB = /^\/champions\/[^/]+\/plan$/;

// Broadcast nav: the five sections of the site. Advisor, Items and the damage
// sim stay reachable from Tools, the footer and the phone More sheet.
export const NAV_ITEMS = [
  { href: "/champions", key: "champions", match: ["/champions", "/tier-list"] },
  { href: "/augments", key: "augments", match: ["/augments"] },
  { href: "/plan", key: "plan", match: ["/plan", "/pick", "/plans", PLAN_TAB] },
  { href: "/patch-notes", key: "patch", match: ["/patch-notes"] },
  { href: "/tools", key: "tools", match: ["/tools", "/items", "/damage-sim"] },
] as const;

export function isNavActive(pathname: string, match: readonly (string | RegExp)[]): boolean {
  if (PLAN_TAB.test(pathname) && !match.includes(PLAN_TAB)) return false;
  return match.some((m) => (typeof m === "string" ? pathname === m || pathname.startsWith(m + "/") : m.test(pathname)));
}

export function Logo({ size = 25 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <span aria-hidden="true" className="block bg-[var(--color-neon-primary)]" style={{ width: size * 0.48, height: size * 0.48 }} />
      <span className="font-display font-extrabold uppercase leading-none text-[var(--color-text-primary)]" style={{ fontSize: size }}>
        wasfun.lol
      </span>
    </span>
  );
}
