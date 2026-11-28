import { routing, type Locale } from "@/i18n/routing";

/** A guide is written in some languages only; every language has the guide list. */
const GUIDE_PAGE = /^\/guides\/[^/]+$/;

export type LanguageLink = {
  locale: Locale;
  /** Route without the language prefix, for the router. */
  path: string;
  /** The page's own URL path in that language: English has no prefix (localePrefix "as-needed"). */
  href: string;
};

/** Where switching language from this page goes: the page itself, or for a guide the guide list. */
export function languageSwitchPath(pathname: string): string {
  return GUIDE_PAGE.test(pathname) ? "/guides" : pathname || "/";
}

/**
 * The same page in every language, as plain links. The language menu is a set
 * of buttons, so without these no page links to another language and a
 * crawler can reach the other twelve only through hreflang or the sitemap.
 */
export function languageLinks(pathname: string): LanguageLink[] {
  const path = languageSwitchPath(pathname);
  return routing.locales.map((locale) => {
    const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
    return { locale, path, href: `${prefix}${path === "/" ? "" : path}` || "/" };
  });
}
