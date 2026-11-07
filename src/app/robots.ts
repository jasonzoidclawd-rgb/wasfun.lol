import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/lib/site";

/** Account surfaces sit under every language prefix (/tr/account), not only the bare path. */
const PRIVATE_PATHS = ["/account", "/admin"].flatMap((p) => [
  p,
  ...routing.locales.filter((locale) => locale !== routing.defaultLocale).map((locale) => `/${locale}${p}`),
]);

/**
 * Open to all crawlers — including AI answer engines (GPTBot, ClaudeBot,
 * PerplexityBot, Google-Extended). Being citable by LLMs is a deliberate
 * distribution channel: rivals (blitz/u.gg) bot-wall these; we don't.
 * Member-only and account surfaces are disallowed, and so are the router's
 * `?_rsc=` page-data requests: the HTML already carries each page, and
 * Googlebot spent three of every four crawl requests on these instead
 * (Search Console crawl stats, Oct 22 – Nov 5 2026).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [...PRIVATE_PATHS, "/api/", "/auth/", "/*?_rsc=", "/*&_rsc="],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
