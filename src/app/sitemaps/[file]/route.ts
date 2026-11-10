import { SITEMAP_SECTIONS, sitemapSections, type SitemapSection } from "@/lib/sitemap/entries";
import { renderUrlset, SITEMAP_HEADERS } from "@/lib/seo/sitemap-xml";

// One file per section, listed by /sitemap.xml; built once per deploy.
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return SITEMAP_SECTIONS.map((id) => ({ file: `${id}.xml` }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const id = file.replace(/\.xml$/, "") as SitemapSection;
  if (!file.endsWith(".xml") || !SITEMAP_SECTIONS.includes(id)) {
    return new Response("Not found", { status: 404 });
  }
  const sections = await sitemapSections();
  return new Response(renderUrlset(sections[id]), { headers: SITEMAP_HEADERS });
}
