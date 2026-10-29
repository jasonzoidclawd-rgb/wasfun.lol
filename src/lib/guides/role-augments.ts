import { loadBuildFeed } from "@/lib/data/build-feed";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";

/**
 * Augments by champion class, for guides ("best augments for marksmen"): each
 * champion's own win rate with an augment (the build-feed rows champion pages
 * already show, owner decision 2026-10-13), pooled over the class's champions
 * and compared with the class's own win rate. Pure `computeRoleAugments`,
 * file-reading `loadRoleAugments` (off with the augment-stats kill switch).
 */

type Row = { augmentId?: string | null; winRate?: number | null; games?: number | null };
export type RoleAugmentsFeed = {
  semantics?: { "augments[].winRate"?: { status?: string } };
  champions: Record<string, { winRate?: number | null; games?: number | null; augments?: Row[] }>;
};

export type RoleAugmentRow = {
  augmentId: string;
  /** pooled win rate over the class's champions with enough games on it, percent */
  wr: number;
  /** wr minus the class's own win rate, points */
  lift: number;
  /** class champions counted */
  champions: number;
};
export type RoleAugments =
  | { available: false; reason: "kill-switch" | "no-stats" | "no-champion-rates" | "no-champions" }
  | { available: true; baseline: number; roleChampions: number; best: RoleAugmentRow[]; worst: RoleAugmentRow[] };

const round1 = (x: number) => Math.round(x * 10) / 10;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * An augment counts for the class when at least a third of its champions (and
 * no fewer than 3) took it on at least `minGames` games each; that keeps one
 * champion's own ability augment from ranking a whole class.
 */
export function computeRoleAugments(
  feed: RoleAugmentsFeed,
  roleChampions: readonly string[],
  { minGames = PICK_MIN_GAMES, shown = 10, shownWorst = 5 }: { minGames?: number; shown?: number; shownWorst?: number } = {},
): RoleAugments {
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return { available: false, reason: "no-champion-rates" };
  const members = roleChampions.filter((slug) => feed.champions[slug]);
  if (members.length === 0) return { available: false, reason: "no-champions" };
  let baseWins = 0;
  let baseGames = 0;
  const pooled = new Map<string, { wins: number; games: number; champions: number }>();
  for (const slug of members) {
    const champion = feed.champions[slug];
    if (num(champion.winRate) && num(champion.games)) {
      baseWins += (champion.winRate / 100) * champion.games;
      baseGames += champion.games;
    }
    for (const row of champion.augments ?? []) {
      if (!row.augmentId || !num(row.winRate) || !num(row.games) || row.games < minGames) continue;
      const acc = pooled.get(row.augmentId) ?? { wins: 0, games: 0, champions: 0 };
      acc.wins += (row.winRate / 100) * row.games;
      acc.games += row.games;
      acc.champions++;
      pooled.set(row.augmentId, acc);
    }
  }
  if (baseGames === 0) return { available: false, reason: "no-champions" };
  const baseline = round1((100 * baseWins) / baseGames);
  const minChampions = Math.max(3, Math.ceil(members.length / 3));
  const rows: RoleAugmentRow[] = [...pooled.entries()]
    .filter(([, acc]) => acc.champions >= minChampions)
    .map(([augmentId, acc]) => {
      const wr = round1((100 * acc.wins) / acc.games);
      return { augmentId, wr, lift: round1(wr - baseline), champions: acc.champions };
    });
  const best = [...rows].sort((a, b) => b.wr - a.wr || b.champions - a.champions).slice(0, shown);
  const worst = [...rows].sort((a, b) => a.wr - b.wr || b.champions - a.champions).slice(0, shownWorst);
  return { available: true, baseline, roleChampions: members.length, best, worst };
}

export function loadRoleAugments(roleChampions: readonly string[]): RoleAugments {
  if (!augmentStatsEnabled()) return { available: false, reason: "kill-switch" };
  const feed = loadBuildFeed<RoleAugmentsFeed>();
  if (!feed) return { available: false, reason: "no-stats" };
  return computeRoleAugments(feed, roleChampions);
}
