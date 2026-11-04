import path from "node:path";
import { loadOverlayPayload } from "../../../../../overlay/scripts/overlay-payload.mjs";

// The overlay's data-only update: augments, champions and tiers, built once at
// build time from data/internal and served as a static file (no per-request
// work). A new data commit redeploys the site, which rebuilds it. The kill
// switch is read at that build (`WASFUN_AUGMENT_STATS=off`, next deploy).
export const dynamic = "force-static";

export function GET(): Response {
  const payload = loadOverlayPayload(path.join(process.cwd(), "data", "internal"));
  return Response.json(payload, {
    headers: {
      "Cache-Control": "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
