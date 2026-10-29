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
