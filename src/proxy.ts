import { createServerClient } from "@supabase/ssr";
import createIntlMiddleware from "next-intl/middleware";
import { type NextRequest, NextResponse } from "next/server";
import { collapseDuplicateLocalePrefix, routing } from "./i18n/routing";
import { SITE_URL } from "./lib/site";
import { readsSession } from "./lib/auth/session-pages";
import { withDeadline } from "./lib/supabase/deadline";

const intlMiddleware = createIntlMiddleware(routing);
const canonicalSite = new URL(SITE_URL);
const AUTH_CALLBACK_PATH = "/auth/callback";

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

  // Run intl middleware first to get locale cookies / redirects.
  const intlResponse = request.nextUrl.pathname === AUTH_CALLBACK_PATH
    ? undefined
    : intlMiddleware(request);
  const response = intlResponse ?? NextResponse.next({ request });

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
  ],
};
