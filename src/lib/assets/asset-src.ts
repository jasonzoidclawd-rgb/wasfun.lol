/**
 * Game art is served from wasfun.lol itself, never hotlinked: every
 * CommunityDragon URL in our data renders as `/assets/cd/<path>`, which
 * `src/app/assets/cd/[...path]/route.ts` answers from the build-time icon
 * mirror (scripts/fetch-icons.mjs), its runtime cache, or CommunityDragon as a
 * last resort. When CommunityDragon is down (it was on 2026-11-13: Cloudflare
 * 502 at its origin, and the browser's own requests hung), icons still load.
 */
export const CDRAGON_ORIGIN = "https://raw.communitydragon.org/";
export const ASSET_PREFIX = "/assets/cd/";

/** Our own URL for a CommunityDragon file; any other URL passes through unchanged. */
export function assetSrc<T extends string | null | undefined>(url: T): T | string {
  if (typeof url !== "string" || !url.startsWith(CDRAGON_ORIGIN)) return url;
  return ASSET_PREFIX + url.slice(CDRAGON_ORIGIN.length);
}

const ALLOWED = /^(?:latest|pbe|\d+\.\d+)\/[A-Za-z0-9_.\-/]+\.(?:png|jpe?g|webp)$/;

/** A CommunityDragon path we are willing to fetch: art files only, no traversal. */
export function cdragonPathAllowed(rel: string): boolean {
  return rel.length <= 300 && ALLOWED.test(rel) && !rel.split("/").some((s) => s === "" || s === "." || s === "..");
}
