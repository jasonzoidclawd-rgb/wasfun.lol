import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/lib/site";

/** Account surfaces sit under every language prefix (/tr/account), not only the bare path. */
const PRIVATE_PATHS = ["/account", "/admin"].flatMap((p) => [
  p,
  ...routing.locales.filter((locale) => locale !== routing.defaultLocale).map((locale) => `/${locale}${p}`),
]);

/**
 * Crawlers that only gather model-training data (owner decision 2026-11-15:
 * they cost the self-hosted Mini load and bring no visitors). Each is a
 * robots.txt product token; Applebot-Extended is an opt-out token only
 * (Applebot keeps crawling for search). robots.txt is advisory, so the same
 * crawlers are also blocked at Cloudflare's edge.
 *
 * Google-Extended is NOT listed (owner decision 2026-12-07): the token also
 * gates Gemini's grounding on our pages, and Gemini cited us 0 times while it
 * was blocked (2026-11-15 to 2026-12-07).
 */
export const AI_TRAINING_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "anthropic-ai",
  "CCBot",
  "Bytespider",
  "GoogleOther",
  "Applebot-Extended",
  "meta-externalagent",
  "FacebookBot",
  "Amazonbot",
  "cohere-ai",
  "cohere-training-data-crawler",
  "Diffbot",
  "AI2Bot",
  "Ai2Bot-Dolma",
  "PanguBot",
  "Timpibot",
  "ImagesiftBot",
  "omgili",
  "Webzio-Extended",
] as const;

/**
 * Everyone else stays open, including the AI fetchers that cite and link
 * pages in answers (OAI-SearchBot, ChatGPT-User, PerplexityBot,
 * Perplexity-User, Claude-SearchBot, Claude-User): AI answers are a
 * deliberate distribution channel. Member-only and account surfaces are
 * disallowed, and so are the router's `?_rsc=` page-data requests: the HTML
 * already carries each page, and Googlebot spent three of every four crawl
 * requests on these instead (Search Console crawl stats, Oct 22 – Nov 5 2026).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/api/me/plan"],
        disallow: [...PRIVATE_PATHS, "/api/", "/auth/", "/*?_rsc=", "/*&_rsc="],
      },
      {
        userAgent: ["Mediapartners-Google", "Google-Display-Ads-Bot"],
        allow: "/",
        disallow: [...PRIVATE_PATHS, "/auth/"],
      },
      { userAgent: [...AI_TRAINING_CRAWLERS], disallow: "/" },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
