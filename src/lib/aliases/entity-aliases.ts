/**
 * The entity/alias matrix: for each language, the other names players search
 * a champion, augment or item by (a short form like "TF", a nickname, the
 * other Chinese region's official name, the English name). Built by
 * scripts/build_entity_aliases.py into public/data/aliases/<locale>.json; every
 * alias records its source there. This module is client-safe: matching and
 * display rules only, no file access.
 */

export type AliasKind = "hero-name" | "nickname" | "abbrev" | "cross-region" | "english";
export type AliasEntityKind = "champions" | "augments" | "items";

export interface EntityAlias {
  alias: string;
  kind: AliasKind;
  source: string;
  /** false: search-only (pinyin shorthands, unverified drafts); never shown or sent to search engines. */
  show: boolean;
}

export interface AliasFile {
  locale: string;
  champions: Record<string, EntityAlias[]>;
  augments: Record<string, EntityAlias[]>;
  items: Record<string, EntityAlias[]>;
}

export const EMPTY_ALIASES: AliasFile = { locale: "", champions: {}, augments: {}, items: {} };

// The name a player is likeliest to type comes first: the hero name the other
// client uses, then short forms and nicknames, the other region's official
// name, and the English name last.
const DISPLAY_ORDER: Record<AliasKind, number> = { "hero-name": 0, abbrev: 1, nickname: 2, "cross-region": 3, english: 4 };

/** Visible aliases ("Also called …", JSON-LD, meta description), best first. */
export function shownAliases(list: readonly EntityAlias[] | undefined, max = 4): string[] {
  return (list ?? [])
    .filter((a) => a.show)
    .map((a, i) => ({ a, i }))
    .sort((x, y) => DISPLAY_ORDER[x.a.kind] - DISPLAY_ORDER[y.a.kind] || x.i - y.i)
    .slice(0, max)
    .map(({ a }) => a.alias);
}

/**
 * At most one alias for a page title: a name players say for this entity
 * (hero name, short form, nickname), never an English or epithet stand-in,
 * so a title gains one search term and never reads as keyword stuffing.
 */
export function titleAlias(list: readonly EntityAlias[] | undefined): string | undefined {
  return shownAliases(
    (list ?? []).filter((a) => a.kind === "hero-name" || a.kind === "abbrev" || a.kind === "nickname"),
    1,
  )[0];
}

/** Search comparison key: width, case, spaces and name punctuation never matter (mirrors fold() in the generator). */
export function searchKey(text: string): string {
  return text.normalize("NFKC").replace(/[\s·・'’.\-:：]+/g, "").toLowerCase();
}

/** True when the query matches any alias, shown or search-only. */
export function aliasMatches(list: readonly EntityAlias[] | undefined, query: string): boolean {
  const q = searchKey(query);
  if (!q || !list) return false;
  return list.some((a) => searchKey(a.alias).includes(q));
}
