import { WEBSITE_ID, isoDate } from "@/lib/seo/site-graph";
import { shownWikiDescription } from "@/lib/augments/wiki-contradictions";

type PublicAugmentSeoRecord = {
  slug: string;
  rarity?: string;
  type?: string;
  wikiDescription?: string;
  kit_tags?: string[];
};

type AugmentDetailJsonLdOptions = {
  /** When the page's data last changed (the statistics refresh); left out when unknown. */
  dateModified?: string;
  /** Other names players search it by (public/data/aliases, shown aliases only). */
  alternateNames?: string[];
  url: string;
  homeUrl: string;
  name: string;
  description?: string;
  augmentsUrl: string;
  augmentsLabel: string;
  rarityLabel?: string;
};

function propertyValue(name: string, value: string) {
  return {
    "@type": "PropertyValue",
    name,
    value,
  };
}

export function buildAugmentDetailJsonLd(
  augment: PublicAugmentSeoRecord,
  locale: string,
  options: AugmentDetailJsonLdOptions,
): Record<string, unknown> {
  const description =
    options.description?.trim() ||
    shownWikiDescription(augment)?.trim() ||
    `${options.name} augment details for League of Legends ARAM: Mayhem.`;
  const termId = `${options.url}#augment`;
  const properties = [
    options.rarityLabel ? propertyValue("Rarity", options.rarityLabel) : null,
    augment.type ? propertyValue("Type", augment.type) : null,
    augment.kit_tags?.length
      ? propertyValue("Public synergy tags", augment.kit_tags.join(", "))
      : null,
  ].filter(Boolean);

  const dateModified = isoDate(options.dateModified);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${options.url}#webpage`,
        url: options.url,
        name: options.name,
        description,
        inLanguage: locale,
        isPartOf: { "@id": WEBSITE_ID },
        ...(dateModified ? { dateModified } : {}),
        breadcrumb: { "@id": `${options.url}#breadcrumbs` },
        about: { "@id": termId },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${options.url}#breadcrumbs`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "wasfun.lol",
            item: options.homeUrl,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: options.augmentsLabel,
            item: options.augmentsUrl,
          },
          {
            "@type": "ListItem",
            position: 3,
            name: options.name,
            item: options.url,
          },
        ],
      },
      {
        "@type": "DefinedTerm",
        "@id": termId,
        name: options.name,
        termCode: augment.slug,
        ...(options.alternateNames?.length ? { alternateName: options.alternateNames } : {}),
        description,
        inLanguage: locale,
        inDefinedTermSet: {
          "@type": "DefinedTermSet",
          name: "League of Legends ARAM: Mayhem Augments",
        },
        ...(properties.length ? { additionalProperty: properties } : {}),
      },
    ],
  };
}
