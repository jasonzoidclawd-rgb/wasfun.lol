/**
 * The `locale` to give a guide card's link. A link that names a language is a
 * language switch, which for English goes through /en/... and a redirect; a
 * guide in the page's own language needs none, so its link stays on the URL
 * the sitemap lists.
 */
export function guideLinkLocale<L extends string>(guideLocale: L, pageLocale: string): L | undefined {
  return guideLocale === pageLocale ? undefined : guideLocale;
}
