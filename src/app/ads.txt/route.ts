import { adsensePublisherId, adsTxt } from "@/lib/ads/adsense";

// Built once per deploy from the AdSense client id; 404 until one is set.
export const dynamic = "force-static";

export function GET() {
  const publisherId = adsensePublisherId(process.env.NEXT_PUBLIC_ADSENSE_CLIENT);
  if (!publisherId) return new Response("Not found\n", { status: 404 });
  return new Response(adsTxt(publisherId), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
