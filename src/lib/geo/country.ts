/**
 * The visitor's two-letter country from the edge, for API routes only: a
 * static page never reads request headers (that would end Cloudflare's HTML
 * caching), it learns the country from GET /api/me/plan instead.
 *
 * Cloudflare sends XX when it does not know and T1 for Tor; both are unknown
 * (null), never a guessed default.
 */
const UNKNOWN = new Set(["XX", "T1"]);

export function countryFromHeaders(headers: Headers): string | null {
  for (const name of ["cf-ipcountry", "x-vercel-ip-country"]) {
    const value = headers.get(name)?.trim().toUpperCase();
    if (!value) continue;
    return /^[A-Z]{2}$/.test(value) && !UNKNOWN.has(value) ? value : null;
  }
  return null;
}
