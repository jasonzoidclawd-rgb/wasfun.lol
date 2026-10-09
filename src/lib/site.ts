/**
 * Canonical site origin, single source of truth for metadata, sitemap, robots,
 * and JSON-LD. Set NEXT_PUBLIC_SITE_URL in the environment (e.g. the production
 * Vercel domain). The fallback is a placeholder — replace via env in prod.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://wasfun.lol"
).replace(/\/$/, "");

/** Brand name shown in metadata, JSON-LD and the site chrome. */
export const SITE_NAME = "wasfun.lol";

/**
 * Operator contact address, surfaced on the Contact page and in legal copy.
 * Owner-chosen fallback (2026-10-05); the wasfun.lol inbox or forwarding is
 * provisioned outside the repo. NEXT_PUBLIC_CONTACT_EMAIL overrides it.
 */
export const CONTACT_EMAIL =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "hello@wasfun.lol";

/**
 * "Last updated" stamp shown on Terms. Bump when the operator reviews and
 * revises the Terms copy. ISO date, rendered per-locale.
 */
export const LEGAL_LAST_UPDATED = "2026-06-20";

/**
 * "Last updated" stamp shown on Privacy, kept apart from Terms so a privacy-only
 * revision does not restamp the Terms. 2026-10-09: cookieless visitor counting
 * (Vercel Web Analytics and Speed Insights) without the consent banner.
 */
export const PRIVACY_LAST_UPDATED = "2026-10-09";

import { routing, type Locale } from "@/i18n/routing";

/**
 * Builds an absolute URL for a path under a given locale, honoring next-intl's
 * `as-needed` prefix policy (default locale has no prefix).
 */
export function localizedUrl(path: string, locale: Locale = routing.defaultLocale): string {
  const clean = path === "/" ? "" : path.replace(/^(?!\/)/, "/");
  const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
  return `${SITE_URL}${prefix}${clean}`;
}

/**
 * hreflang alternates map for a path across every supported locale, for use in
 * Next.js `alternates.languages` and sitemap entries.
 */
export function languageAlternates(path: string): Record<string, string> {
  return Object.fromEntries(
    routing.locales.map((locale) => [locale, localizedUrl(path, locale)]),
  );
}
