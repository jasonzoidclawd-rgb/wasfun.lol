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
 * The visible aliases split for the "Also called" line: the other region's
 * official name (cross-region) gets its own label, because shown as a plain
 * "also called" it reads as this region's name (The Collector is 蒐集者 on the
 * Taiwan client; 收集者 is Tencent's). Same rows and cap as `shownAliases`.
 */
export function shownAliasGroups(
  list: readonly EntityAlias[] | undefined,
  max = 4,
): { names: string[]; crossRegion: string[] } {
  const cross = new Set((list ?? []).filter((a) => a.show && a.kind === "cross-region").map((a) => a.alias));
  const shown = shownAliases(list, max);
  return { names: shown.filter((n) => !cross.has(n)), crossRegion: shown.filter((n) => cross.has(n)) };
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

/**
 * At most one alias for an augment page title. Augment names are translated in
 * every client and players search either their own or the English name (the
 * es, tr and ko augment pages are the site's proven search landings), so the
 * English name goes in the title; on Chinese pages the other region's official
 * name does instead, because TW and mainland players search each other's.
 */
export function augmentTitleAlias(list: readonly EntityAlias[] | undefined, locale: string): string | undefined {
  const kind: AliasKind = locale.startsWith("zh") ? "cross-region" : "english";
  return (list ?? []).find((a) => a.show && a.kind === kind)?.alias;
}

// Hangul syllable → its initial consonant, as NFKC writes a typed ㅌ (U+1110).
const syllableInitial = (ch: string) => String.fromCharCode(0x1100 + Math.floor((ch.charCodeAt(0) - 0xac00) / 588));

// Letters that carry no combining mark to strip (Polish ł, Vietnamese đ,
// German ß, Turkish dotless ı), folded the way players type them.
const LETTER_FOLDS: Record<string, string> = { ł: "l", đ: "d", ø: "o", ß: "ss", æ: "ae", œ: "oe", ı: "i" };

/**
 * Search comparison key (mirrors fold() in the generator): width, case,
 * spaces, name punctuation, Latin accents and katakana vs hiragana never
 * matter, so "kaisa" finds Kai'Sa, "senor" finds Señor and やすお finds ヤスオ.
 */
export function searchKey(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .replace(/[łđøßæœı]/g, (ch) => LETTER_FOLDS[ch])
    .replace(/[\s·・'’.\-:：&,!()]+/g, "")
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/**
 * True when the query matches any of an entity's names or aliases (shown or
 * search-only). A query of Korean initial consonants alone (ㅌㅍ, the way
 * Korean players search) matches by each syllable's initial.
 */
export function searchMatches(
  query: string,
  names: readonly (string | null | undefined)[],
  aliases?: readonly EntityAlias[],
): boolean {
  const q = searchKey(query);
  if (!q) return false;
  const initialsOnly = /^[\u1100-\u1112]+$/.test(q);
  const hit = (text: string | null | undefined) => {
    if (!text) return false;
    const key = searchKey(text);
    return key.includes(q) || (initialsOnly && key.replace(/[\uac00-\ud7a3]/g, syllableInitial).includes(q));
  };
  return names.some(hit) || (aliases ?? []).some((a) => hit(a.alias));
}

/** True when the query matches any alias, shown or search-only. */
export function aliasMatches(list: readonly EntityAlias[] | undefined, query: string): boolean {
  return searchMatches(query, [], list);
}
