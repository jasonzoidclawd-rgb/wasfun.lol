import statTerms from "./stat-terms.json";

/**
 * The LoL Wiki marks game entities in an augment's effect text: stats carry
 * an icon and colour, and champions, items and other augments are links.
 * Our text (the wiki's English and the curated translations) is plain, so
 * this finds them again, per language:
 *  - stats from `stat-terms.json`, mined from the translations against the
 *    English text (case-insensitive, inflected forms spelled out);
 *  - champion, item and augment names from our own catalogs, matched
 *    case-sensitively so "phạm vi" (range) never links the champion Vi.
 * Longer names win over shorter ones that start at the same place.
 */

export const STAT_KEYS = [
  "ad", "ap", "health", "armor", "mr", "as", "ms", "ah", "crit", "lifesteal", "omnivamp", "hsp", "range",
  "lethality", "armorpen", "magicpen", "mana", "true", "physical", "magic", "onhit", "shield", "summoner", "tenacity",
] as const;
export type StatKey = (typeof STAT_KEYS)[number];

export type EntityLink = { kind: "champion" | "item" | "augment"; name: string; href: string; icon: string | null };

/** The hrefs a text links to, to pass as `allowed` for its translations. */
export function linkedHrefs(parts: WikiPart[]): Set<string> {
  return new Set(parts.flatMap((p) => (p.kind === "link" ? [p.link.href] : [])));
}

export type WikiPart =
  | { kind: "text"; value: string }
  | { kind: "stat"; value: string; stat: StatKey }
  | { kind: "link"; value: string; link: EntityLink };

// Chinese and Japanese have no spaces between words, so a term needs no word boundary there
const NO_WORD_BREAKS = new Set(["zh-TW", "zh-CN", "ja"]);
// Korean particles attach to the noun ("공격력을"), so only the start of the term is a boundary
const PARTICLES_FOLLOW = new Set(["ko"]);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function bounded(locale: string, alternation: string): string {
  if (NO_WORD_BREAKS.has(locale)) return `(${alternation})`;
  const tail = PARTICLES_FOLLOW.has(locale) ? "" : "(?![\\p{L}\\p{N}])";
  return `(?<![\\p{L}\\p{N}])(${alternation})${tail}`;
}

/** Characters a pattern must match: optional groups dropped, a character class counted once. */
const literalLength = (source: string) =>
  source.replace(/\(\?:[^)]*\)\?/g, "").replace(/\[[^\]]*\][*+?]?/g, "x").replace(/[?*+]/g, "").length;

type StatPattern = { stat: StatKey; source: string; exact: RegExp };

function statPatterns(locale: string): StatPattern[] {
  const table = (statTerms as unknown as Record<string, Partial<Record<StatKey, string[]>>>)[locale] ?? {};
  const out: StatPattern[] = [];
  for (const stat of STAT_KEYS) for (const source of table[stat] ?? []) out.push({ stat, source, exact: new RegExp(`^(?:${source})$`, "iu") });
  // longest literal first, so "armor penetration" is tried before "armor" and "can çalma" before "can(?:ı|ın)?"
  return out.sort((a, b) => literalLength(b.source) - literalLength(a.source));
}

export type WikiMatcher = { links: RegExp | null; linkByName: Map<string, EntityLink>; stats: RegExp | null; statList: StatPattern[] };

const matcherCache = new Map<string, { key: unknown; matcher: WikiMatcher }>();

/**
 * Build (and cache per locale and link list) the two scanners. `links` is the
 * caller's catalog of names in this language; pass the same array object to
 * reuse the cache across pages.
 */
export function wikiMatcher(locale: string, links: EntityLink[]): WikiMatcher {
  const cached = matcherCache.get(locale);
  if (cached && cached.key === links) return cached.matcher;
  const linkByName = new Map<string, EntityLink>();
  for (const l of links) if (l.name && !linkByName.has(l.name)) linkByName.set(l.name, l);
  const names = [...linkByName.keys()].sort((a, b) => b.length - a.length);
  const statList = statPatterns(locale);
  const matcher: WikiMatcher = {
    links: names.length ? new RegExp(bounded(locale, names.map(escape).join("|")), "gu") : null,
    linkByName,
    stats: statList.length ? new RegExp(bounded(locale, statList.map((p) => `(?:${p.source})`).join("|")), "giu") : null,
    statList,
  };
  matcherCache.set(locale, { key: links, matcher });
  return matcher;
}

function scan(text: string, re: RegExp, mark: (value: string) => WikiPart | null): WikiPart[] {
  const out: WikiPart[] = [];
  let last = 0;
  re.lastIndex = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const value = m[1];
    const start = m.index + m[0].indexOf(value);
    const part = mark(value);
    if (!part) continue;
    if (start > last) out.push({ kind: "text", value: text.slice(last, start) });
    out.push(part);
    last = start + value.length;
  }
  if (last < text.length) out.push({ kind: "text", value: text.slice(last) });
  return out;
}

/**
 * Split effect text into plain runs, marked stats and entity links. `allowed`
 * limits links to these hrefs: a translated text links only what the English
 * wiki text of the same augment names, since a short localized name ("Hút",
 * "흡수") can also be an ordinary word.
 */
export function markWikiEntities(text: string, matcher: WikiMatcher, allowed?: ReadonlySet<string> | null): WikiPart[] {
  const linked = matcher.links
    ? scan(text, matcher.links, (value) => {
        const link = matcher.linkByName.get(value);
        return link && (!allowed || allowed.has(link.href)) ? { kind: "link", value, link } : null;
      })
    : [{ kind: "text" as const, value: text }];
  if (!matcher.stats) return linked;
  return linked.flatMap((part) =>
    part.kind !== "text"
      ? [part]
      : scan(part.value, matcher.stats!, (value) => {
          const hit = matcher.statList.find((p) => p.exact.test(value));
          return hit ? { kind: "stat", value, stat: hit.stat } : null;
        }),
  );
}
