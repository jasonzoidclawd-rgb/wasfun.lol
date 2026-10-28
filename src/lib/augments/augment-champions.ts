import { loadBuildFeed } from "@/lib/data/build-feed";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";

/**
 * Who should take an augment: each champion's own win rate with it, from the
 * same build-feed rows champion pages already show (owner decision
 * 2026-10-13), turned around to list champions per augment. Public on augment
 * pages (owner decision 2026-10-28, card A "who should take it, for everyone"),
 * where it replaces the members' synergy button. Pure `computeAugmentChampions`,
 * file-reading `loadAugmentChampions` (off with the augment-stats kill switch).
 */

type Cell = { winRate?: number | null; games?: number | null };
type Row = { augmentId?: string | null; winRate?: number | null; games?: number | null; stages?: Record<string, Cell> };
export type AugmentChampionsFeed = {
  semantics?: { "augments[].winRate"?: { status?: string } };
  champions: Record<string, { augments?: Row[] }>;
};

export type ChampionPairRow = { slug: string; wr: number; lift: number };
/** share: percent of this augment's picks made at that pick; wr null below the data floor */
export type PickRound = { pick: number; share: number; wr: number | null };
export type AugmentChampions =
  | { available: false; reason: "kill-switch" | "no-stats" | "no-champion-rates" | "no-pairs" }
  | { available: true; baseline: number; best: ChampionPairRow[]; worst: ChampionPairRow[]; rounds: PickRound[] };

/** Champions listed as the best and the weakest picks. */
export const BEST_SHOWN = 6;
export const WORST_SHOWN = 3;

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Half-width of a 95% interval on a win rate, in points. */
const margin = (wr: number, games: number) => 196 * Math.sqrt(((wr / 100) * (1 - wr / 100)) / games);

/**
 * Best picks win more than the augment's all-champion rate and are ranked by
 * the low end of their 95% interval, weakest picks by the high end, so a small
 * sample with a lucky rate does not top the list. Pairs under the
 * "not enough data" floor are left out. The chosen rows are then shown in
 * win-rate order, which is what a reader expects to scan.
 */
export function computeAugmentChampions(
  feed: AugmentChampionsFeed,
  augmentId: string,
  globalWr: number | null,
  { minGames = PICK_MIN_GAMES, best = BEST_SHOWN, worst = WORST_SHOWN }: { minGames?: number; best?: number; worst?: number } = {},
): AugmentChampions {
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return { available: false, reason: "no-champion-rates" };
  const pairs: { slug: string; wr: number; games: number }[] = [];
  const byPick = new Map<number, { games: number; wins: number; rated: number }>();
  for (const [slug, champion] of Object.entries(feed.champions)) {
    const row = champion.augments?.find((a) => a.augmentId === augmentId);
    if (!row) continue;
    if (typeof row.winRate === "number" && typeof row.games === "number" && row.games >= minGames) {
      pairs.push({ slug, wr: row.winRate, games: row.games });
    }
    for (const [label, cell] of Object.entries(row.stages ?? {})) {
      const pick = Number(label);
      if (!Number.isInteger(pick) || pick < 1 || typeof cell?.games !== "number" || cell.games <= 0) continue;
      const acc = byPick.get(pick) ?? { games: 0, wins: 0, rated: 0 };
      acc.games += cell.games;
      if (typeof cell.winRate === "number") {
        acc.wins += (cell.winRate / 100) * cell.games;
        acc.rated += cell.games;
      }
      byPick.set(pick, acc);
    }
  }
  if (pairs.length === 0) return { available: false, reason: "no-pairs" };

  const pooled = (100 * pairs.reduce((s, p) => s + (p.wr / 100) * p.games, 0)) / pairs.reduce((s, p) => s + p.games, 0);
  const baseline = globalWr ?? round1(pooled);
  const row = (p: { slug: string; wr: number }): ChampionPairRow => ({ slug: p.slug, wr: p.wr, lift: round1(p.wr - baseline) });
  const bestRows = pairs
    .filter((p) => p.wr > baseline)
    .sort((a, b) => b.wr - margin(b.wr, b.games) - (a.wr - margin(a.wr, a.games)))
    .slice(0, best)
    .sort((a, b) => b.wr - a.wr)
    .map(row);
  const worstRows = pairs
    .filter((p) => p.wr < baseline && !bestRows.some((b) => b.slug === p.slug))
    .sort((a, b) => a.wr + margin(a.wr, a.games) - (b.wr + margin(b.wr, b.games)))
    .slice(0, worst)
    .sort((a, b) => a.wr - b.wr)
    .map(row);

  const total = [...byPick.values()].reduce((s, c) => s + c.games, 0);
  const rounds: PickRound[] = total
    ? [...byPick.entries()]
        .sort(([a], [b]) => a - b)
        .map(([pick, c]) => ({
          pick,
          share: round1((100 * c.games) / total),
          wr: c.rated >= minGames ? round1((100 * c.wins) / c.rated) : null,
        }))
    : [];
  return { available: true, baseline, best: bestRows, worst: worstRows, rounds };
}

export function loadAugmentChampions(augmentId: string, globalWr: number | null): AugmentChampions {
  if (!augmentStatsEnabled()) return { available: false, reason: "kill-switch" };
  const feed = loadBuildFeed<AugmentChampionsFeed>();
  if (!feed) return { available: false, reason: "no-stats" };
  return computeAugmentChampions(feed, augmentId, globalWr);
}
