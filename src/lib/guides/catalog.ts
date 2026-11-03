import { GUIDES } from "@/content/guides";
import { routing, type Locale } from "@/i18n/routing";
import { mentionedEntities, parseGuideBody, type Block } from "@/lib/guides/markdown";

/**
 * Written guides (owner decision 2026-10-29: "做，改版日起每週 1-2 篇", after
 * aramgg.com's blog). Each guide lives in src/content/guides as a TypeScript
 * module, one entry per language it is written in, so the text is bundled with
 * the pages and needs no file reads at request time. A guide exists only in
 * the languages it was written in: no machine fallback, no English on a
 * Korean URL.
 *
 * GUIDE_RULES (owner correction 2026-11-03, enforced by guides.test.ts): a guide
 * states what we know and stops. It never lists what we could not verify,
 * never sends the reader to Practice Tool or any test to find a number for
 * us, and never mentions the owner, our data pipeline or how the text was
 * checked. A number or mechanic we cannot source from Riot's text, the data
 * feeds or a clip we watched is left out, not hedged.
 */

export type GuideTranslation = { title: string; description: string; body: string };
export type Guide = {
  slug: string;
  /** YYYY-MM-DD */
  published: string;
  /** YYYY-MM-DD, when the text last changed */
  updated?: string;
  /** game patch the text was written for */
  patch: string;
  translations: Partial<Record<Locale, GuideTranslation>>;
};

export type GuideEntry = {
  slug: string;
  published: string;
  updated: string;
  patch: string;
  locale: Locale;
  title: string;
  description: string;
  blocks: Block[];
  /** the languages this guide is written in */
  locales: Locale[];
  augments: Set<string>;
  champions: Set<string>;
};

const isLocale = (value: string): value is Locale => routing.locales.includes(value as Locale);

const parsed = new Map<string, GuideEntry>();

function entry(guide: Guide, locale: Locale): GuideEntry | null {
  const translation = guide.translations[locale];
  if (!translation) return null;
  const key = `${guide.slug}/${locale}`;
  const cached = parsed.get(key);
  if (cached) return cached;
  const blocks = parseGuideBody(translation.body);
  const { augments, champions } = mentionedEntities(blocks);
  const value: GuideEntry = {
    slug: guide.slug,
    published: guide.published,
    updated: guide.updated ?? guide.published,
    patch: guide.patch,
    locale,
    title: translation.title,
    description: translation.description,
    blocks,
    locales: routing.locales.filter((l) => guide.translations[l]),
    augments,
    champions,
  };
  parsed.set(key, value);
  return value;
}

/** Newest first: by last update, then by first publication. */
const newest = (a: GuideEntry, b: GuideEntry) => b.updated.localeCompare(a.updated) || b.published.localeCompare(a.published);

export function listGuides(locale: string, guides: readonly Guide[] = GUIDES): GuideEntry[] {
  if (!isLocale(locale)) return [];
  return guides.flatMap((guide) => entry(guide, locale) ?? []).sort(newest);
}

export function getGuide(slug: string, locale: string, guides: readonly Guide[] = GUIDES): GuideEntry | null {
  if (!isLocale(locale)) return null;
  const guide = guides.find((g) => g.slug === slug);
  return guide ? entry(guide, locale) : null;
}

/** Every (locale, slug) a guide is written in, for static generation and the sitemap. */
export function guideParams(guides: readonly Guide[] = GUIDES): { locale: Locale; slug: string }[] {
  return guides.flatMap((guide) => routing.locales.filter((l) => guide.translations[l]).map((locale) => ({ locale, slug: guide.slug })));
}

/** Guides in this language that name the champion or augment, newest first. */
export function guidesMentioning(
  kind: "augment" | "champion",
  slug: string,
  locale: string,
  guides: readonly Guide[] = GUIDES,
): GuideEntry[] {
  return listGuides(locale, guides).filter((g) => (kind === "augment" ? g.augments : g.champions).has(slug));
}
