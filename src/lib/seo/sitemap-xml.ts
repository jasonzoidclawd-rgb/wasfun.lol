import type { MetadataRoute } from "next";

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isoDate(value: Date | string | undefined): string | null {
  if (value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** The newest lastmod among the entries, for the section's line in the index. */
export function newestLastModified(entries: MetadataRoute.Sitemap): string | null {
  let newest: string | null = null;
  for (const entry of entries) {
    const iso = isoDate(entry.lastModified);
    if (iso && (!newest || iso > newest)) newest = iso;
  }
  return newest;
}

/** One <urlset> with hreflang alternates, the shape Next's own sitemap.ts emitted. */
export function renderUrlset(entries: MetadataRoute.Sitemap): string {
  const urls = entries.map((entry) => {
    const links = Object.entries(entry.alternates?.languages ?? {})
      .filter((pair): pair is [string, string] => typeof pair[1] === "string")
      .map(([lang, href]) => `<xhtml:link rel="alternate" hreflang="${escapeXml(lang)}" href="${escapeXml(href)}" />`)
      .join("\n");
    const lastmod = isoDate(entry.lastModified);
    return [
      "<url>",
      `<loc>${escapeXml(entry.url)}</loc>`,
      ...(links ? [links] : []),
      ...(lastmod ? [`<lastmod>${lastmod}</lastmod>`] : []),
      "</url>",
    ].join("\n");
  });
  return (
    XML_HEAD +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
    urls.join("\n") +
    "\n</urlset>\n"
  );
}

export function renderSitemapIndex(sitemaps: { loc: string; lastmod: string | null }[]): string {
  const items = sitemaps.map(({ loc, lastmod }) =>
    ["<sitemap>", `<loc>${escapeXml(loc)}</loc>`, ...(lastmod ? [`<lastmod>${lastmod}</lastmod>`] : []), "</sitemap>"].join(
      "\n",
    ),
  );
  return XML_HEAD + '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + items.join("\n") + "\n</sitemapindex>\n";
}

export const SITEMAP_HEADERS = { "Content-Type": "application/xml; charset=utf-8" } as const;
