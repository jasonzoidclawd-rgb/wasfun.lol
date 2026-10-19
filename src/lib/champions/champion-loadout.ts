import { ranked, relative, rows, type BuildRow } from "@/lib/champions/champion-builds";
import { localizedName } from "@/lib/i18n/localized-name";

/**
 * A champion's summoner spell pairs, skill max orders and best augment pairs
 * as its provider publishes them (build feed `champions[slug].summoners` /
 * `skills` / `augmentPairs`, scripts/aramkit_normalize.py `_loadout`).
 *
 * As with item builds, every row's relative number `vs` is its win rate minus
 * the games-weighted win rate of the rows listed with it, never the champion's
 * overall win rate (an augment pair only exists in games long enough for both
 * picks). Rows are ranked best first among those with enough games
 * (champion-builds `ranked`); the most played row is marked.
 *
 * Public on champion pages (owner decision 2026-10-14, show everything the
 * provider carries). Augment pairs are augment statistics and go with the kill
 * switch; spells and skill orders are not.
 */

type FeedRow = { games?: number | null; pickRate?: number | null; winRate?: number | null };
export type FeedLoadout = {
  summoners?: (FeedRow & { spells?: unknown })[];
  skills?: (FeedRow & { order?: unknown })[];
  augmentPairs?: (FeedRow & { augments?: unknown })[];
};

export type LoadoutRow = BuildRow & { mostPlayed: boolean };
export type SpellPairRow = LoadoutRow & { spells: [string, string] };
export type SkillOrderRow = LoadoutRow & { order: string[] };
export type AugmentPairRow = LoadoutRow & { augments: [string, string] };
export type ChampionLoadout = { summoners: SpellPairRow[]; skills: SkillOrderRow[]; augmentPairs: AugmentPairRow[] };

const pair = (v: unknown): [string, string] | null =>
  Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "string" && x) ? [v[0], v[1]] : null;
const SKILL = /^[QWER]$/;

function finish<T extends BuildRow>(list: T[], minGames: number): (T & { mostPlayed: boolean })[] {
  const top = list.reduce<T | null>((best, r) => (!best || r.games > best.games ? r : best), null);
  return ranked(relative(list.map((r) => ({ ...r, mostPlayed: r === top }))), minGames);
}

export function computeChampionLoadout(
  feed: FeedLoadout | null | undefined,
  minGames: number,
  { augmentStats }: { augmentStats: boolean },
): ChampionLoadout | null {
  if (!feed) return null;
  const summoners = finish(rows(feed.summoners, "pickRate", (r, base) => {
    const spells = pair(r.spells);
    return spells ? { ...base, spells } : null;
  }), minGames);
  const skills = finish(rows(feed.skills, "pickRate", (r, base) => {
    const order = Array.isArray(r.order) && r.order.length > 1 && r.order.every((s) => typeof s === "string" && SKILL.test(s)) ? (r.order as string[]) : null;
    return order ? { ...base, order } : null;
  }), minGames);
  const augmentPairs = augmentStats
    ? finish(rows(feed.augmentPairs, "pickRate", (r, base) => {
        const augments = pair(r.augments);
        return augments ? { ...base, augments } : null;
      }), minGames)
    : [];
  if (!summoners.length && !skills.length && !augmentPairs.length) return null;
  return { summoners, skills, augmentPairs };
}

export type SpellInfo = { name: string; icon: string | null };
export type SpellCatalogRow = { id?: unknown; name?: unknown; icon?: unknown } & Record<string, unknown>;

/**
 * Spell name and art in the viewer's language (data/internal/summoner-spells.json,
 * scripts/scrape_summoner_spells.py). A key the catalog lacks is left out; the
 * section then shows the bare key rather than guessing a name.
 */
export function resolveSpells(ids: string[], catalog: SpellCatalogRow[], locale: string): Record<string, SpellInfo> {
  const byId = new Map(catalog.filter((s) => typeof s.id === "string" && typeof s.name === "string").map((s) => [s.id as string, s]));
  const out: Record<string, SpellInfo> = {};
  for (const id of ids) {
    const row = byId.get(id);
    if (!row) continue;
    out[id] = { name: localizedName(row as { name: string }, locale), icon: typeof row.icon === "string" ? row.icon : null };
  }
  return out;
}
