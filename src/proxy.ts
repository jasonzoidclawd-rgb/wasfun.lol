import { createServerClient } from "@supabase/ssr";
import createIntlMiddleware from "next-intl/middleware";
import { type NextRequest, NextResponse } from "next/server";
import { collapseDuplicateLocalePrefix, routing } from "./i18n/routing";
import { SITE_URL } from "./lib/site";
import { readsSession } from "./lib/auth/session-pages";
import { withDeadline } from "./lib/supabase/deadline";

// Only the bare home page picks a language for a first-time visitor (cookie,
// then Accept-Language). Every other page is answered by its URL alone and sets
// no cookie: Cloudflare caches no response that sets one, and a crawler, which
// sends no Accept-Language, got NEXT_LOCALE on every localized page and so was
// always answered by the Mac mini (proxy-locale-cache.test.ts).
const homeIntlMiddleware = createIntlMiddleware(routing);
const pageIntlMiddleware = createIntlMiddleware({ ...routing, localeDetection: false, localeCookie: false });
const canonicalSite = new URL(SITE_URL);
const AUTH_CALLBACK_PATH = "/auth/callback";
/** Owner-only pages outside the locale routes: no language middleware, never cached or indexed. */
const OWNER_PAGES = new Set(["/admin/vitals", "/admin/offer-odds"]);

/**
 * Every route is an ASCII slug, so a path with other characters (a link
 * pasted together with the sentence after it: /sitemap.xml，以及…) names no
 * page. Answer it with the 404 here: rendered, it crashes on Vercel with a 500,
 * because Next.js copies the path into the x-next-cache-tags header, which
 * cannot carry characters past Latin-1 (ERR_INVALID_CHAR).
 */
export function isNonAsciiPath(pathname: string): boolean {
  try {
    return /[^\x00-\x7F]/.test(decodeURIComponent(pathname));
  } catch {
    return true; // malformed escapes name no page either
  }
}

/**
 * robots.txt, the sitemap index and its section files. Each fetch is written
 * to the web log as one `crawl-file {json}` line: the files are prebuilt, so
 * nothing else on this server sees who asked for them, and without that the
 * only proof that Google read a sitemap is a dashboard
 * (scripts/crawl_file_log.py summarises the lines).
 */
export function isCrawlFile(pathname: string): boolean {
  return pathname === "/robots.txt" || pathname === "/sitemap.xml" || /^\/sitemaps\/[a-z0-9-]+\.xml$/.test(pathname);
}

function logCrawlFile(request: NextRequest): void {
  // Never let the note fail the file: a robots.txt that answers 5xx stops Google crawling the whole site.
  try {
    // the one header the proxy in front sets (Cloudflare Tunnel: cf-connecting-ip); absent elsewhere
    const trusted = process.env.WASFUN_CLIENT_IP_HEADER?.trim();
    const entry = {
      at: new Date().toISOString(),
      path: request.nextUrl.pathname,
      ip: (trusted && request.headers.get(trusted)?.split(",")[0]?.trim()) || null,
      ua: request.headers.get("user-agent")?.slice(0, 300) ?? null,
    };
    console.log(`crawl-file ${JSON.stringify(entry)}`);
  } catch {
    // unlogged, still served
  }
}

/**
 * The host the visitor asked for. Self-hosted `next start -H localhost` behind
 * the Cloudflare tunnel builds request.nextUrl on its own listen address
 * (localhost:3300), so only the forwarded or Host header still names
 * www.wasfun.lol.
 */
export function requestedHostname(request: NextRequest): string {
  const header = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const host = header?.split(",")[0]?.trim().toLowerCase();
  if (!host) return request.nextUrl.hostname;
  return host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
}

function canonicalEntryRedirectUrl(request: NextRequest): { url: URL; permanent: boolean } | null {
  const url = request.nextUrl.clone();
  let changed = false;
  let permanent = false;

  if (requestedHostname(request) === `www.${canonicalSite.hostname}`) {
    url.protocol = canonicalSite.protocol;
    url.hostname = canonicalSite.hostname;
    url.port = canonicalSite.port;
    changed = true;
    // www is a duplicate of the whole site: a 308 tells search engines to fold it into the apex
    permanent = true;
  }

  if (url.pathname === "/" && url.searchParams.has("code")) {
    url.protocol = canonicalSite.protocol;
    url.hostname = canonicalSite.hostname;
    url.port = canonicalSite.port;
    url.pathname = "/auth/callback";
    changed = true;
    permanent = false; // a one-off sign-in landing, never cached as permanent
  }

  const collapsedPath = collapseDuplicateLocalePrefix(url.pathname);
  if (collapsedPath) {
    url.pathname = collapsedPath;
    changed = true;
  }

  return changed ? { url, permanent } : null;
}

export default async function proxy(request: NextRequest) {
  if (isNonAsciiPath(request.nextUrl.pathname)) {
    return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
  }

  const canonicalRedirect = canonicalEntryRedirectUrl(request);
  if (canonicalRedirect) {
    return NextResponse.redirect(canonicalRedirect.url, canonicalRedirect.permanent ? 308 : 307);
  }

  // These files have no language: the language middleware must not redirect them or set its cookie.
  if (isCrawlFile(request.nextUrl.pathname)) {
    logCrawlFile(request);
    return NextResponse.next({ request });
  }

  // Run intl middleware first to get locale cookies / redirects.
  const privateVitals = OWNER_PAGES.has(request.nextUrl.pathname);
  const intlResponse = privateVitals || request.nextUrl.pathname === AUTH_CALLBACK_PATH
    ? undefined
    : request.nextUrl.pathname === "/"
      ? homeIntlMiddleware(request)
      : pageIntlMiddleware(request);
  const response = intlResponse ?? NextResponse.next({ request });

  if (privateVitals) {
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  // Refresh the session only where the server render reads it, and never for
  // longer than the auth deadline (a paused Supabase otherwise holds the page
  // ~25 s). Skip when Supabase env vars are not configured (dev without .env.local).
  if (
    readsSession(request.nextUrl.pathname) &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options),
            );
          },
        },
      },
    );
    await withDeadline(supabase.auth.getUser(), null);
  }

  return response;
}

export const config = {
  matcher: [
    "/patch-notes/:path*",
    "/((?!api|_next|_vercel|.*\\..*|manifest\\.json|sw\\.js).*)",
    // a dotted path skips the line above; one with an encoded non-ASCII byte still needs the 404
    "/((?!api|_next|_vercel).*%[89a-fA-F][0-9a-fA-F].*)",
    // dotted, so the page matcher above skips them; see isCrawlFile
    "/robots.txt",
    "/sitemap.xml",
    "/sitemaps/:path*",
    // a patch note's version is dotted, so the page matcher skips it in every language too
    "/:locale/patch-notes/:path*",
  ],
};
