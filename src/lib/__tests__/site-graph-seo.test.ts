import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { buildAugmentDetailJsonLd } from "@/lib/seo/augment-detail";
import { buildChampionDetailJsonLd } from "@/lib/seo/champion-detail";
import { ORGANIZATION_ID, WEBSITE_ID, buildSiteJsonLd, isoDate } from "@/lib/seo/site-graph";
import { SITE_URL, localizedUrl } from "@/lib/site";

type Node = Record<string, unknown>;
const graph = (data: Record<string, unknown>) => data["@graph"] as Node[];
const node = (data: Record<string, unknown>, type: string) => graph(data).find((n) => n["@type"] === type);

describe("site-wide entity graph", () => {
  test("the layout graph links one WebSite to one Organization with a logo, about League of Legends", () => {
    const data = buildSiteJsonLd("de", "ARAM: Chaos Tier-Liste");
    expect(graph(data).map((n) => n["@type"])).toEqual(["Organization", "WebSite"]);
    expect(node(data, "Organization")).toMatchObject({
      "@id": ORGANIZATION_ID,
      url: SITE_URL,
      logo: { url: `${SITE_URL}/icons/icon-512.png` },
    });
    expect(node(data, "WebSite")).toMatchObject({
      "@id": WEBSITE_ID,
      inLanguage: "de",
      description: "ARAM: Chaos Tier-Liste",
      publisher: { "@id": ORGANIZATION_ID },
      about: { "@type": "VideoGame", name: "League of Legends" },
    });
  });

  test("the ids are the same in every language, so the localized copies merge", () => {
    expect(buildSiteJsonLd("en", "x")).toMatchObject({ "@graph": [{ "@id": ORGANIZATION_ID }, { "@id": WEBSITE_ID }] });
    expect(buildSiteJsonLd("ko", "y")).toMatchObject({ "@graph": [{ "@id": ORGANIZATION_ID }, { "@id": WEBSITE_ID }] });
    expect(WEBSITE_ID).toBe(`${SITE_URL}/#website`);
  });

  test("the logo file the graph points at exists", () => {
    expect(() => readFileSync(path.join(process.cwd(), "public/icons/icon-512.png"))).not.toThrow();
  });

  test("the layout renders the shared graph", () => {
    const source = readFileSync(path.join(process.cwd(), "src/app/[locale]/layout.tsx"), "utf-8");
    expect(source).toContain('buildSiteJsonLd(locale, tmeta("description"))');
  });
});

describe("detail pages join the site graph and carry their data date", () => {
  const observedAt = "2026-10-28T16:39:59.555163+00:00";

  test("champion WebPage is part of the WebSite and dated by the statistics refresh", () => {
    const url = localizedUrl("/champions/brand", "pl");
    const data = buildChampionDetailJsonLd({ slug: "brand", name: "Brand", tags: [] } as never, "pl", {
      url,
      homeUrl: localizedUrl("/", "pl"),
      championsUrl: localizedUrl("/champions", "pl"),
      championsLabel: "Bohaterowie",
      name: "Brand",
      dateModified: observedAt,
    });
    expect(node(data, "WebPage")).toMatchObject({ isPartOf: { "@id": WEBSITE_ID }, dateModified: "2026-10-28T16:39:59.555Z" });
  });

  test("augment WebPage leaves dateModified out when the date is unknown or invalid", () => {
    const options = {
      url: localizedUrl("/augments/jeweled-bracelet", "fr"),
      homeUrl: localizedUrl("/", "fr"),
      name: "Bracelet",
      augmentsUrl: localizedUrl("/augments", "fr"),
      augmentsLabel: "Augments",
    };
    for (const dateModified of [undefined, "not a date"]) {
      const page = node(buildAugmentDetailJsonLd({ slug: "jeweled-bracelet" }, "fr", { ...options, dateModified }), "WebPage");
      expect(page).toMatchObject({ isPartOf: { "@id": WEBSITE_ID } });
      expect(page).not.toHaveProperty("dateModified");
    }
  });

  test("isoDate normalizes Python's microsecond timestamps and rejects junk", () => {
    expect(isoDate(observedAt)).toBe("2026-10-28T16:39:59.555Z");
    expect(isoDate("")).toBeUndefined();
    expect(isoDate(null)).toBeUndefined();
    expect(isoDate("26.21")).toBeUndefined();
  });
});
