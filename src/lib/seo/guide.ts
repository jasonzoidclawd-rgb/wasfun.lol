type GuideJsonLdInput = {
  url: string;
  homeUrl: string;
  guidesUrl: string;
  guidesLabel: string;
  title: string;
  description: string;
  locale: string;
  /** YYYY-MM-DD */
  published: string;
  /** YYYY-MM-DD */
  updated: string;
  siteName: string;
};

/** A guide page's Article and breadcrumbs. Pure: every value comes from the guide's own text. */
export function buildGuideJsonLd(input: GuideJsonLdInput): Record<string, unknown> {
  const organization = { "@type": "Organization", name: input.siteName, url: input.homeUrl };
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${input.url}#article`,
        headline: input.title,
        description: input.description,
        inLanguage: input.locale,
        datePublished: input.published,
        dateModified: input.updated,
        author: organization,
        publisher: organization,
        mainEntityOfPage: input.url,
        breadcrumb: { "@id": `${input.url}#breadcrumbs` },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${input.url}#breadcrumbs`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: input.siteName, item: input.homeUrl },
          { "@type": "ListItem", position: 2, name: input.guidesLabel, item: input.guidesUrl },
          { "@type": "ListItem", position: 3, name: input.title, item: input.url },
        ],
      },
    ],
  };
}
