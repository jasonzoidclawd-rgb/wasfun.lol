import list from "./wiki-contradictions.json";

/**
 * LoL Wiki augment text that Riot's own tooltip contradicts (a mechanic or a
 * number). While the English wiki text still carries a listed fragment, no
 * wiki text for that augment is shown in any language: the translations are
 * made from the same English. A wiki edit that drops the fragment brings the
 * text back on its own. Scoring keeps reading the raw text.
 */
export type WikiContradiction = { wiki: string; riot: string; note?: string };

const ENTRIES = (list as unknown as { augments: Record<string, WikiContradiction[]> }).augments;

/** The listed contradictions still present in this English wiki text. */
export function wikiContradictions(slug: string | null | undefined, wiki: string | null | undefined): WikiContradiction[] {
  if (!slug || !wiki) return [];
  return (ENTRIES[slug] ?? []).filter((c) => wiki.includes(c.wiki));
}

/** The English wiki text the site may show: none while Riot's tooltip contradicts it. */
export function shownWikiDescription(record: { slug?: string | null; wikiDescription?: string | null }): string | undefined {
  const wiki = record.wikiDescription ?? undefined;
  return wikiContradictions(record.slug, wiki).length ? undefined : wiki;
}

/** The record as pages show it: its wiki text dropped while Riot's tooltip contradicts it. */
export function withShownWiki<T extends { slug?: string | null; wikiDescription?: string | null }>(record: T): T {
  return shownWikiDescription(record) === (record.wikiDescription ?? undefined) ? record : { ...record, wikiDescription: undefined };
}

export const WIKI_CONTRADICTION_SLUGS = Object.keys(ENTRIES);
export const wikiContradictionEntries = (): Readonly<Record<string, WikiContradiction[]>> => ENTRIES;
