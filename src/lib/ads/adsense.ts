/**
 * AdSense publisher identity, from NEXT_PUBLIC_ADSENSE_CLIENT ("ca-pub-<digits>").
 * This id feeds the ad tag and ownership meta tag Google reads during site
 * review. public/ads.txt is static and checked against it in tests so it never
 * disappears when the build host overrides environment variables.
 */
export function adsensePublisherId(client: string | undefined): string | null {
  const match = /^ca-(pub-\d{10,20})$/.exec(client?.trim() ?? "");
  return match ? match[1] : null;
}

/** Canonical Google seller line; the checked-in public/ads.txt must match it. */
export function adsTxt(publisherId: string): string {
  return `google.com, ${publisherId}, DIRECT, f08c47fec0942fa0\n`;
}

/**
 * The `google-adsense-account` meta tag, so the owner can apply to AdSense and
 * pass site review before any ad loads. Ads themselves stay behind
 * NEXT_PUBLIC_ADS_ENABLED.
 */
export function adsenseAccountMeta(client: string | undefined): Record<string, string> {
  const publisherId = adsensePublisherId(client);
  return publisherId ? { "google-adsense-account": `ca-${publisherId}` } : {};
}

/**
 * An AdSense ad unit id (the digits in `data-ad-slot`, from AdSense → Ads → By
 * ad unit). One responsive display unit serves every placement; anything that
 * is not plain digits counts as unset, and no unit renders without one.
 */
export function adUnitId(value: string | undefined): string | null {
  const id = value?.trim() ?? "";
  return /^\d{6,20}$/.test(id) ? id : null;
}

/**
 * The ad unit for one placement: NEXT_PUBLIC_ADSENSE_SLOTS
 * ("placement:unitId,placement2:unitId2") gives a placement its own unit, so
 * AdSense reports earnings per position; every other placement serves the
 * default unit in NEXT_PUBLIC_ADSENSE_SLOT.
 */
export function resolveAdUnitSlot(
  placement: string,
  env: { NEXT_PUBLIC_ADSENSE_SLOT?: string; NEXT_PUBLIC_ADSENSE_SLOTS?: string },
): string | null {
  for (const pair of (env.NEXT_PUBLIC_ADSENSE_SLOTS ?? "").split(",")) {
    const [name, unit] = pair.split(":").map((part) => part.trim());
    if (name === placement && adUnitId(unit)) return adUnitId(unit);
  }
  return adUnitId(env.NEXT_PUBLIC_ADSENSE_SLOT);
}

export const adDetailPage = (pathname: string) =>
  /^\/(augments|items|champions|guides|patch-notes)\/[^/]+\/?$/.test(pathname);

/**
 * Public reference pages and editorial guides eligible for AdSense, including
 * the wide rail. Detail pages need a matching content decision (`detailPath`),
 * so 404s, items, and ineligible augments never load ads. Search exceptions
 * never grant ad eligibility. Pathnames have no locale prefix.
 */
export function railAllowed(pathname: string, detailPath?: string | null): boolean {
  const path = pathname.replace(/\/$/, "") || "/";
  if (adDetailPage(pathname)) return detailPath === path;
  return (
    path === "/" ||
    /^\/(augments|champions|patch-notes|guides)$/.test(path) ||
    /^\/tier-list(\/(prismatic|gold|silver))?$/.test(path)
  );
}

/**
 * The slot preview: every ad position drawn as a labelled box, for checking
 * the layout before AdSense is approved. Development only: `next build` sets
 * NODE_ENV to "production", so a production build ignores the switch
 * (NEXT_PUBLIC_WASFUN_AD_PREVIEW=1 npm run dev).
 */
export function adPreviewOn(nodeEnv: string | undefined, flag: string | undefined): boolean {
  return nodeEnv !== "production" && flag === "1";
}

/**
 * A short removed or legacy page has no slot at all. Other pages can host
 * a first-party promo. AdSense also requires railAllowed and a free plan.
 */
export function augmentPageCarriesAds(status: string | undefined): boolean {
  return status !== "removed" && status !== "unverified_legacy";
}

/**
 * Every ad position on the site, by its own name (for per-position counts).
 * They serve the default ad unit in NEXT_PUBLIC_ADSENSE_SLOT unless
 * NEXT_PUBLIC_ADSENSE_SLOTS gives one its own unit (resolveAdUnitSlot). `ad-slots.test.ts` keeps this list equal to the
 * positions actually placed in pages.
 */
export const AD_PLACEMENTS = {
  rail: "eligible reference pages, 1760px and wider: sticky 300x600 beside the content",
  "v3-home": "home: after Top of the patch",
  "home-plans": "home, under 1760px: 300x250 (300x600 beside a long list) under the champion plans card",
  "v3-champions": "champions list: after the top tier",
  "v3-champions-mid": "champions list, unfiltered: before the fourth tier",
  "v3-champion": "champion: after the augment table",
  "v3-champion-stats": "champion: after How it plays",
  "v3-augments": "augments list: after the first rows",
  "v3-augments-mid": "augments list: after row 104",
  "v3-augment-mid": "augment under 1200px: after the first-screen answers, before Who should take it",
  "v3-augment": "augment: end of the page",
  "rail-augment": "augment, 1200px to 1759px: sticky 300x600 (300x250 on a short page) beside By role, builds and picks",
  "v3-tier-list": "tier list: end of the list",
  "v3-tier-list-mid-1": "tier list under 1200px: after row 25",
  "rail-tier-list": "tier list, 1200px to 1759px: sticky 160x600 (300x600 from 1472px) in the right gutter",
  "v3-patch-notes": "patch notes: after the Mayhem notes",
  "patch-notes-end": "patch notes under 1024px: 300x250 at the end of the page",
  "v3-guide": "guide: end of the article body, before More guides",
} as const;
