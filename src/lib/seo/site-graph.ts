import { SITE_NAME, SITE_URL } from "@/lib/site";
import { communityProfiles } from "@/lib/community/channels";

/**
 * One @id per site-wide entity, the same in every language, so each page's
 * WebPage can say which WebSite it belongs to and search and answer engines
 * merge the 13 localized copies into one publisher instead of 13.
 */
export const WEBSITE_ID = `${SITE_URL}/#website`;
export const ORGANIZATION_ID = `${SITE_URL}/#organization`;

/**
 * The game the whole site is about. The sameAs links tie "ARAM: Mayhem" pages
 * to the League of Legends entity engines already know.
 */
export const LEAGUE_OF_LEGENDS = {
  "@type": "VideoGame",
  name: "League of Legends",
  publisher: { "@type": "Organization", name: "Riot Games" },
  sameAs: ["https://www.leagueoflegends.com/", "https://en.wikipedia.org/wiki/League_of_Legends"],
} as const;

/** The site-wide Organization + WebSite graph the layout puts on every page. */
export function buildSiteJsonLd(locale: string, description: string): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": ORGANIZATION_ID,
        name: SITE_NAME,
        url: SITE_URL,
        logo: {
          "@type": "ImageObject",
          url: `${SITE_URL}/icons/icon-512.png`,
          width: 512,
          height: 512,
        },
        // its own Discord and YouTube channels, so engines tie them to this site
        sameAs: communityProfiles(),
      },
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        name: SITE_NAME,
        url: SITE_URL,
        description,
        inLanguage: locale,
        publisher: { "@id": ORGANIZATION_ID },
        about: LEAGUE_OF_LEGENDS,
      },
    ],
  };
}

/** An ISO time, or undefined when the input is missing or not a date. */
export function isoDate(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}
