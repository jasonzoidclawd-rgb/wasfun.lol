/**
 * Abilities whose own Riot text names the category an augment pays off.
 *
 * Spin To Win says "spinning abilities" and Riot publishes no list of them:
 * kiwi.bin carries only its numbers, no champion bin has a spin spell tag,
 * and the augment's script is not exported (checked on CommunityDragon
 * 2026-11-20). Jason asked (2026-11-20) to mark the abilities whose text says
 * they spin. That is what this reads: Riot's ability names, summaries and
 * tooltips in English and zh-TW. It is the text, not the game's rule: an
 * ability the game counts can say nothing about spinning, and the page says so.
 */

export type AbilityTerms = { en: RegExp; zh: RegExp };

const TERMS: Record<string, AbilityTerms> = {
  ARAM_SpinToWin: {
    en: /\b(?:spin|spins|spinning|spun|whirl|whirls|whirling|twirl|twirls|twirling|swirl\w*|cyclone)\b/gi,
    zh: /旋|迴轉/g,
  },
};

export function abilityTerms(augmentId: string | null | undefined): AbilityTerms | null {
  return (augmentId && TERMS[augmentId]) || null;
}

/** One ability's Riot text: names and the summary plus tooltip, joined, in both languages. */
export type AbilityText = { key: string; nameEn: string; nameZh: string; textEn: string; textZh: string };

/** words: the matched words, English first, each once, as Riot wrote them (lower-cased English). */
export type AbilityMention = { key: string; words: string[] };

/**
 * The abilities whose own name or text has a term. Another ability's name
 * inside the text is cut out first: Draven W says "catching a Spinning Axe",
 * which is his Q spinning, not W.
 */
export function mentioningAbilities(terms: AbilityTerms, abilities: AbilityText[]): AbilityMention[] {
  const cut = (text: string, names: string[]) => names.filter(Boolean).reduce((t, n) => t.split(n).join(" "), text);
  const out: AbilityMention[] = [];
  for (const a of abilities) {
    const others = abilities.filter((b) => b !== a && b.nameEn !== a.nameEn);
    const en = cut(`${a.nameEn} ${a.textEn}`, others.map((b) => b.nameEn));
    const zh = cut(`${a.nameZh} ${a.textZh}`, others.map((b) => b.nameZh));
    const words = [
      ...new Set([...en.matchAll(terms.en)].map((m) => m[0].toLowerCase())),
      ...new Set([...zh.matchAll(terms.zh)].map((m) => m[0])),
    ];
    if (words.length) out.push({ key: a.key, words });
  }
  return out;
}

/**
 * The LoL Wiki's own list, for an augment whose wiki text has one (Spin To Win:
 * "Eligible Abilities: ... PENDING FOR TEST:: ..."). A community source, never
 * tested by us: the page shows it apart from Riot's text and says so.
 */
export type WikiAbilityList = { listed: string; pending: string };

export function wikiAbilityList(wiki: string | null | undefined): WikiAbilityList | null {
  const m = wiki?.match(/Eligible Abilities:\s*([\s\S]*?)(?:\s*PENDING FOR TEST:*\s*([\s\S]*))?$/i);
  return m ? { listed: m[1], pending: m[2] ?? "" } : null;
}

/**
 * The keys of one champion's abilities that a wiki list names. The list runs
 * "Ahri's Fox-Fire and Spirit Rush, Amumu's Tantrum, ...": the champion's part
 * goes from "<name>'" to the next champion's name, so an ability name is only
 * read under its own champion. A two-form name ("Queen's Wrath / Prey Seeker")
 * counts when either form is there.
 */
export function wikiNamedAbilities(
  segment: string,
  champion: string,
  allChampions: string[],
  abilities: { key: string; nameEn: string }[],
): string[] {
  const lower = segment.toLowerCase();
  const at = (name: string, from = 0) => lower.indexOf(`${name.toLowerCase()}'`, from);
  const start = at(champion);
  if (start < 0) return [];
  const ends = allChampions.filter((n) => n !== champion).map((n) => at(n, start + 1)).filter((i) => i > start);
  const part = lower.slice(start + champion.length, ends.length ? Math.min(...ends) : undefined);
  return abilities
    .filter((a) => a.nameEn.split(/\s*\/\s*/).some((n) => n && part.includes(n.toLowerCase())))
    .map((a) => a.key);
}
