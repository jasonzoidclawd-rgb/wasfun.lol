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
 * "Last updated" stamp shown on Terms. Bump when the operator
 * reviews and revises the legal copy. ISO date, rendered per-locale.
 */
export const LEGAL_LAST_UPDATED = "2026-12-16";
/** The privacy page changed after the terms did (Google Analytics added; 2026-12-16 third-party ads and billing disclosures). */
export const PRIVACY_LAST_UPDATED = "2026-12-16";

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
 * Next.js `alternates.languages` and sitemap entries. x-default (the page for
 * searchers whose language the site lacks) is the unprefixed English URL.
 */
export function languageAlternates(path: string, locales: readonly Locale[] = routing.locales): Record<string, string> {
  // a page in only some languages (a guide) points x-default at one it has
  const fallback = locales.includes(routing.defaultLocale) ? routing.defaultLocale : locales[0];
  return {
    ...Object.fromEntries(
      locales.map((locale) => [locale, localizedUrl(path, locale)]),
    ),
    "x-default": localizedUrl(path, fallback),
  };
}

/**
 * Search-engine ownership tokens (Google Search Console, Bing Webmaster Tools,
 * Naver Search Advisor, Yandex Webmaster), set in the Vercel environment once
 * the owner registers the site. Unset ones add no tag. Google can also be
 * verified with a DNS TXT record instead, which needs no deploy.
 */
export function searchVerification(): {
  google?: string;
  yandex?: string;
  other?: Record<string, string>;
} {
  const other: Record<string, string> = {};
  if (process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION) other["msvalidate.01"] = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION;
  if (process.env.NEXT_PUBLIC_NAVER_SITE_VERIFICATION) other["naver-site-verification"] = process.env.NEXT_PUBLIC_NAVER_SITE_VERIFICATION;
  return {
    ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : {}),
    ...(process.env.NEXT_PUBLIC_YANDEX_VERIFICATION ? { yandex: process.env.NEXT_PUBLIC_YANDEX_VERIFICATION } : {}),
    ...(Object.keys(other).length ? { other } : {}),
  };
}
