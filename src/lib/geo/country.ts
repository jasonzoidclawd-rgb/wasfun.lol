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

/** Where an upload came from, as Cloudflare places it; every field null when unknown. */
export interface DevicePlace {
  /** ISO 3166-2 first-level region (US-TX, TW-TPE). */
  region: string | null;
  city: string | null;
  /** Rounded to 0.1 degree (about 10 km). */
  lat: number | null;
  lon: number | null;
}

// Cloudflare sends UTF-8 bytes; the Headers API hands them over as Latin-1.
function utf8(value: string): string {
  if (!/[\u0080-\u00ff]/.test(value)) return value;
  const decoded = Buffer.from(value, "latin1").toString("utf8");
  return decoded.includes("\ufffd") ? value : decoded;
}

function degrees(raw: string | null, limit: number): number | null {
  if (!raw || !/^-?\d{1,3}(\.\d+)?$/.test(raw.trim())) return null;
  const value = Number(raw);
  return Math.abs(value) <= limit ? Math.round(value * 10) / 10 : null;
}

/**
 * The visitor's region, city and rounded position from Cloudflare's visitor
 * location headers (the zone's "Add visitor location headers" Managed
 * Transform). Null without a known country; a field Cloudflare does not send,
 * or sends malformed, is null, never a guess. No IP address is involved.
 */
export function placeFromHeaders(headers: Headers): DevicePlace | null {
  const country = countryFromHeaders(headers);
  if (!country) return null;
  const code = headers.get("cf-region-code")?.trim().toUpperCase();
  const city = utf8(headers.get("cf-ipcity")?.trim() ?? "");
  const lat = degrees(headers.get("cf-iplatitude"), 90);
  const lon = degrees(headers.get("cf-iplongitude"), 180);
  return {
    region: code && /^[A-Z0-9]{1,3}$/.test(code) ? `${country}-${code}` : null,
    city: city && city.length <= 80 && !/[\u0000-\u001f<>"'`\\]/.test(city) ? city : null,
    lat: lat !== null && lon !== null ? lat : null,
    lon: lat !== null && lon !== null ? lon : null,
  };
}
