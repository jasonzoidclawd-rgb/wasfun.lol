import type { Metadata } from "next";
import { LOCALE_META } from "@/i18n/locales";
import { routing, type Locale } from "@/i18n/routing";
import { SITE_NAME, languageAlternates, localizedUrl } from "@/lib/site";

/** The site-wide share card (public/og.png). */
export const DEFAULT_OG_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: SITE_NAME };

function toLocale(locale: string): Locale {
  return routing.locales.includes(locale as Locale) ? (locale as Locale) : routing.defaultLocale;
}

/**
 * Open Graph wants language_TERRITORY (zh_TW, pt_BR), not the URL code
 * (zh-TW). Riot's Data Dragon code for the language is exactly that form.
 */
export function openGraphLocale(locale: string): string {
  return LOCALE_META[toLocale(locale)].ddragon;
}

type PageMetadataInput = {
  locale: string;
  /** Route without the locale prefix, e.g. "/champions/ahri". */
  path: string;
  title: string;
  /** Left out, the layout's site description stands in. */
  description?: string;
  type?: "website" | "article";
  /** The languages the page exists in, when not all of them (a guide). */
  locales?: readonly Locale[];
};

/**
 * One page's title, description, canonical, hreflang alternates, Open Graph
 * and Twitter card. Next.js replaces a parent's `openGraph` and `twitter`
 * objects wholesale, so a page that sets only its title there loses the share
 * image, site name and type; building every page's metadata here keeps them,
 * and keeps og:url on the page itself instead of the home page the layout
 * describes.
 */
export function pageMetadata({ locale, path, title, description, type = "website", locales = routing.locales }: PageMetadataInput): Metadata {
  const current = toLocale(locale);
  const url = localizedUrl(path, current);
  const ogLocale = openGraphLocale(current);
  return {
    title,
    ...(description ? { description } : {}),
    alternates: {
      canonical: url,
      languages: languageAlternates(path, locales),
    },
    openGraph: {
      type,
      siteName: SITE_NAME,
      title,
      ...(description ? { description } : {}),
      url,
      locale: ogLocale,
      alternateLocale: locales.map(openGraphLocale).filter((code) => code !== ogLocale),
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title,
      ...(description ? { description } : {}),
      images: [DEFAULT_OG_IMAGE.url],
    },
  };
}

/**
 * A meta description followed by the entity's other names ("Also called: …"),
 * when it has any. The other region's official name carries its own label
 * (國服：收集者), so a snippet never presents it as this region's name.
 */
export function withAliases(
  description: string,
  aliases: { names: readonly string[]; crossRegion: readonly string[] },
  tc: (key: "alsoCalled" | "alsoCalledCrossRegion", values: { names: string }) => string,
): string {
  const parts = [
    ...(aliases.names.length ? [tc("alsoCalled", { names: aliases.names.join(" · ") })] : []),
    ...(aliases.crossRegion.length ? [tc("alsoCalledCrossRegion", { names: aliases.crossRegion.join(" · ") })] : []),
  ];
  return parts.length ? `${description} ${parts.join(" ")}` : description;
}
