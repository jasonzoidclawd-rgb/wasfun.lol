import { loadBuildFeed } from "@/lib/data/build-feed";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { PICK_MIN_GAMES, computePickStages, type PickStagesFeed } from "@/lib/augments/pick-stages";

/**
 * One champion with one augment, for combo guides (`{{combo:rumble:bees}}`):
 * the champion's own win rate with the augment (the build-feed rows champion
 * pages already show, owner decision 2026-10-13), the gap to the champion's
 * win rate across all its games, and where the augment ranks among the
 * champion's measured augments. Pure `computeCombo`, file-reading `loadCombo`
 * (off with the augment-stats kill switch).
 */

type Row = { augmentId?: string | null; winRate?: number | null; games?: number | null };
export type ComboFeed = {
  semantics?: { "augments[].winRate"?: { status?: string } };
  champions: Record<string, { winRate?: number | null; games?: number | null; augments?: Row[] }>;
};

export type Combo =
  | { available: false; reason: "kill-switch" | "no-stats" | "no-champion-rates" | "no-champion" | "no-row" }
  | {
      available: true;
      /** the champion's win rate with the augment, percent */
      wr: number;
      /** the champion's win rate across all its games, percent */
      championWr: number;
      /** wr minus championWr, points */
      lift: number;
      games: number;
      /** 1 = the champion's highest win rate among augments with enough games */
      rank: number;
      /** augments with enough games on this champion */
      ranked: number;
    };

const round1 = (x: number) => Math.round(x * 10) / 10;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function computeCombo(
  feed: ComboFeed,
  champion: string,
  augmentId: string,
  { minGames = PICK_MIN_GAMES }: { minGames?: number } = {},
): Combo {
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return { available: false, reason: "no-champion-rates" };
  const entry = feed.champions[champion];
  if (!entry || !num(entry.winRate)) return { available: false, reason: "no-champion" };
  const rows = (entry.augments ?? []).filter(
    (r): r is { augmentId: string; winRate: number; games: number } => !!r.augmentId && num(r.winRate) && num(r.games) && r.games >= minGames,
  );
  const row = rows.find((r) => r.augmentId === augmentId);
  if (!row) return { available: false, reason: "no-row" };
  const rank = 1 + rows.filter((r) => r.winRate > row.winRate).length;
  return {
    available: true,
    wr: round1(row.winRate),
    championWr: round1(entry.winRate),
    lift: round1(row.winRate - entry.winRate),
    games: row.games,
    rank,
    ranked: rows.length,
  };
}

export function loadCombo(champion: string, augmentId: string): Combo {
  if (!augmentStatsEnabled()) return { available: false, reason: "kill-switch" };
  const feed = loadBuildFeed<ComboFeed>();
  if (!feed) return { available: false, reason: "no-stats" };
  return computeCombo(feed, champion, augmentId);
}

/** The augment at each pick: its win rate there, its rank among that pick's augments, and the pick's best augment. */
export type ComboRound = {
  pick: number;
  wr: number;
  rank: number;
  ranked: number;
  best: { augmentId: string; wr: number };
};
export type ComboRounds =
  | { available: false; reason: "kill-switch" | "no-stats" | "no-champion-rates" | "no-stages" | "no-row" }
  | { available: true; rounds: ComboRound[] };

export function computeComboRounds(
  feed: PickStagesFeed,
  champion: string,
  augmentId: string,
  { minGames = PICK_MIN_GAMES }: { minGames?: number } = {},
): ComboRounds {
  const stages = computePickStages(feed, champion, { minGames, shown: Number.POSITIVE_INFINITY });
  if (!stages.available) return stages;
  const rounds: ComboRound[] = [];
  for (const pick of stages.picks) {
    const at = pick.rows.findIndex((r) => r.augmentId === augmentId);
    if (at < 0 || pick.rows.length === 0) continue;
    rounds.push({
      pick: pick.pick,
      wr: round1(pick.rows[at].wr),
      rank: at + 1,
      ranked: pick.ranked,
      best: { augmentId: pick.rows[0].augmentId, wr: round1(pick.rows[0].wr) },
    });
  }
  return rounds.length ? { available: true, rounds } : { available: false, reason: "no-row" };
}

export function loadComboRounds(champion: string, augmentId: string): ComboRounds {
  if (!augmentStatsEnabled()) return { available: false, reason: "kill-switch" };
  const feed = loadBuildFeed<PickStagesFeed>();
  if (!feed) return { available: false, reason: "no-stats" };
  return computeComboRounds(feed, champion, augmentId);
}
