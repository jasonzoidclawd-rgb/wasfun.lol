import { describe, expect, test } from "vitest";
import { GET as indexGET } from "@/app/sitemap.xml/route";
import { GET as sectionGET, generateStaticParams } from "@/app/sitemaps/[file]/route";
import { SITEMAP_SECTIONS, sitemapEntries, sitemapSectionOf, sitemapSections } from "@/lib/sitemap/entries";
import { renderUrlset } from "@/lib/seo/sitemap-xml";

// Google's per-file limits: 50,000 URLs and 50 MB uncompressed.
const MAX_URLS = 50_000;
const MAX_BYTES = 50 * 1024 * 1024;

describe("sitemap index", () => {
  test("every page lands in exactly one section", async () => {
    const all = (await sitemapEntries()).map((entry) => entry.url).sort();
    const sections = await sitemapSections();
    const split = SITEMAP_SECTIONS.flatMap((id) => sections[id].map((entry) => entry.url)).sort();
    expect(split).toEqual(all);
    for (const id of SITEMAP_SECTIONS) expect(sections[id].length).toBeGreaterThan(0);
  });

  test("routes sort into their section", () => {
    expect(sitemapSectionOf("/champions/ahri/plan")).toBe("champions");
    expect(sitemapSectionOf("/pick/ahri")).toBe("champions");
    expect(sitemapSectionOf("/augments/bees")).toBe("augments");
    expect(sitemapSectionOf("/items/rite-of-ruin")).toBe("items");
    expect(sitemapSectionOf("/champions")).toBe("pages");
    expect(sitemapSectionOf("/patch-notes/26.22")).toBe("pages");
  });

  test("/sitemap.xml is an index of the section files", async () => {
    const response = await indexGET();
    expect(response.headers.get("content-type")).toContain("application/xml");
    const body = await response.text();
    expect(body).toContain("<sitemapindex");
    const locs = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual(SITEMAP_SECTIONS.map((id) => `https://wasfun.lol/sitemaps/${id}.xml`));
    expect(body).toMatch(/<lastmod>\d{4}-\d\d-\d\dT/);
  });

  test("each section file stays well under Google's limits and keeps hreflang", async () => {
    expect(generateStaticParams()).toEqual(SITEMAP_SECTIONS.map((id) => ({ file: `${id}.xml` })));
    for (const id of SITEMAP_SECTIONS) {
      const response = await sectionGET(new Request(`https://wasfun.lol/sitemaps/${id}.xml`), {
        params: Promise.resolve({ file: `${id}.xml` }),
      });
      expect(response.status).toBe(200);
      const body = await response.text();
      expect(body).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
      const urls = body.match(/<url>/g)?.length ?? 0;
      expect(urls).toBeGreaterThan(0);
      expect(urls).toBeLessThan(MAX_URLS);
      expect(Buffer.byteLength(body)).toBeLessThan(MAX_BYTES / 2);
    }
    const missing = await sectionGET(new Request("https://wasfun.lol/sitemaps/nope.xml"), {
      params: Promise.resolve({ file: "nope.xml" }),
    });
    expect(missing.status).toBe(404);
  });

  test("XML-escapes URLs and writes hreflang links and lastmod", () => {
    const body = renderUrlset([
      {
        url: "https://wasfun.lol/a?b=1&c=2",
        lastModified: new Date("2026-11-10T00:00:00Z"),
        alternates: { languages: { "zh-TW": "https://wasfun.lol/zh-TW/a" } },
      },
    ]);
    expect(body).toContain("<loc>https://wasfun.lol/a?b=1&amp;c=2</loc>");
    expect(body).toContain('<xhtml:link rel="alternate" hreflang="zh-TW" href="https://wasfun.lol/zh-TW/a" />');
    expect(body).toContain("<lastmod>2026-11-10T00:00:00.000Z</lastmod>");
  });
});
