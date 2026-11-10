import { SITE_URL } from "@/lib/site";
import { SITEMAP_SECTIONS, sitemapSections } from "@/lib/sitemap/entries";
import { newestLastModified, renderSitemapIndex, SITEMAP_HEADERS } from "@/lib/seo/sitemap-xml";

// Built once per deploy from the public catalog, like the section files it lists.
export const dynamic = "force-static";

export async function GET() {
  const sections = await sitemapSections();
  const body = renderSitemapIndex(
    SITEMAP_SECTIONS.map((id) => ({ loc: `${SITE_URL}/sitemaps/${id}.xml`, lastmod: newestLastModified(sections[id]) })),
  );
  return new Response(body, { headers: SITEMAP_HEADERS });
}
