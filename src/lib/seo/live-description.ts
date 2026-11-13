/**
 * Live numbers in search-result descriptions. Someone who searches
 * "<champion> aram mayhem" reads the tier, win and pick rate and the best
 * augments in the result itself, before the click (aramgg.com's champion and
 * augment descriptions do this; ours listed what the page contains, not what
 * it says). Pure: callers pass rows the page itself already shows, so the
 * snippet never states a number the page does not.
 */

type AugmentRow = { augmentId: string; wr: number; games: number };

/** 51.94 → "51.9%" / "51,9 %" / "%51,9", in the page's language. */
export function percent(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value / 100);
}

/** ["A", "B", "C"] → "A, B, and C" / "A、B和C", in the page's language. */
export function nameList(names: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { type: "conjunction" }).format(names);
}

/**
 * The augments a champion page's augment table lists first: rows with enough
 * games, highest win rate first, more games breaking ties
 * (ChampionAugmentTable's default order).
 */
export function topAugmentIds(rows: readonly AugmentRow[], minGames: number, count = 3): string[] {
  return rows
    .filter((row) => row.games >= minGames)
    .sort((a, b) => b.wr - a.wr || b.games - a.games)
    .slice(0, count)
    .map((row) => row.augmentId);
}

/** Chinese and Japanese sentences end in "。" and take no space after it. */
const UNSPACED = /^(zh|ja)\b/;

/** One description from its sentences; missing ones are left out. */
export function sentences(locale: string, ...parts: (string | null | undefined)[]): string {
  return parts.filter((part): part is string => !!part).join(UNSPACED.test(locale) ? "" : " ");
}

/** Search results cut a description near 160 Latin characters; a CJK character is about two wide. */
const LEAD_MAX = { spaced: 110, unspaced: 60 };
const SNIPPET_MAX = { spaced: 160, unspaced: 80 };

/**
 * A description's closing sentence (what else the page holds) is worth its
 * place only while the whole thing still fits a search result: past the cut
 * it is never read, so the numbers stand alone.
 */
export function fitTail(locale: string, body: string, tail: string | null | undefined): string {
  if (!tail) return body;
  const whole = sentences(locale, body, tail);
  return whole.length <= (UNSPACED.test(locale) ? SNIPPET_MAX.unspaced : SNIPPET_MAX.spaced) ? whole : body;
}

/**
 * A text's first sentence, for leading a search description with what the
 * thing does. Wiki footnote marks ("[1]") drop; a sentence past the limit is
 * cut at a word (or, in Chinese and Japanese, a character) and ends in "…".
 */
export function leadSentence(text: string, locale: string): string {
  const unspaced = UNSPACED.test(locale);
  const first = text.replace(/\[\d+\]/g, "").trim().split(/(?<=[.!?])\s+|(?<=[。！？])\s*/u)[0] ?? "";
  const max = unspaced ? LEAD_MAX.unspaced : LEAD_MAX.spaced;
  if (first.length <= max) return first;
  const cut = first.slice(0, max);
  const atWord = unspaced ? cut : cut.slice(0, Math.max(cut.lastIndexOf(" "), 1));
  return `${atWord.replace(/[\s,;:(（、，]+$/u, "")}…`;
}

/** An FAQ answer is read in full, so it gets whole sentences rather than one cut one. */
const ANSWER_MAX = { spaced: 600, unspaced: 300 };

/**
 * A text's opening sentences, as many whole ones as fit an answer. Wiki
 * footnote marks drop. A first sentence that alone is over the limit comes
 * back as the cut lead sentence.
 */
export function leadSentences(text: string, locale: string): string {
  const clean = text.replace(/\[\d+\]/g, "").trim();
  const max = UNSPACED.test(locale) ? ANSWER_MAX.unspaced : ANSWER_MAX.spaced;
  if (clean.length <= max) return clean;
  let end = 0;
  for (const gap of clean.matchAll(/(?<=[.!?])\s+|(?<=[。！？])\s*/gu)) {
    if (gap.index > max) break;
    end = gap.index;
  }
  return end ? clean.slice(0, end) : leadSentence(clean, locale);
}
