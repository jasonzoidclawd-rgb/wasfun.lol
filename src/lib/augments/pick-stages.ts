import { readFileSync } from "node:fs";
import path from "node:path";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";

/**
 * A champion's augments at each augment pick (1 = the first pick of a game),
 * from the build feed's `augments[].stages` (ARAMKit splits every
 * champion+augment pair by the pick it was taken at). Shown to everyone on
 * champion pages (owner decision 2026-10-13). Pure `computePickStages`,
 * file-reading `loadPickStages` (off with the augment-stats kill switch).
 */

type StageCell = { winRate?: number | null; pickRate?: number | null; games?: number | null };
type FeedRow = { augmentId?: string | null; stages?: Record<string, StageCell> };
export type PickStagesFeed = {
  provenance?: { provider?: unknown };
  semantics?: { "augments[].winRate"?: { status?: string } };
  champions: Record<string, { augments?: FeedRow[] }>;
};

export type PickStageRow = { augmentId: string; wr: number; pr: number | null; games: number };
export type PickStage = { pick: number; ranked: number; rows: PickStageRow[] };
export type PickStages =
  | { available: false; reason: "kill-switch" | "no-stats" | "no-champion-rates" | "no-stages" }
  | { available: true; provider: string | null; picks: PickStage[] };

/** Below this many games at one pick a row is not ranked (the "not enough data" floor). */
export const PICK_MIN_GAMES = 400;
/** Rows shown per pick. */
export const PICK_SHOWN = 5;

export function computePickStages(
  feed: PickStagesFeed,
  championSlug: string,
  { minGames = PICK_MIN_GAMES, shown = PICK_SHOWN }: { minGames?: number; shown?: number } = {},
): PickStages {
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return { available: false, reason: "no-champion-rates" };
  const rows = feed.champions[championSlug]?.augments ?? [];
  const byPick = new Map<number, PickStageRow[]>();
  for (const row of rows) {
    if (!row.augmentId || !row.stages) continue;
    for (const [label, cell] of Object.entries(row.stages)) {
      const pick = Number(label);
      if (!Number.isInteger(pick) || pick < 1) continue;
      if (typeof cell?.winRate !== "number" || typeof cell.games !== "number") continue;
      const list = byPick.get(pick) ?? [];
      list.push({ augmentId: row.augmentId, wr: cell.winRate, pr: typeof cell.pickRate === "number" ? cell.pickRate : null, games: cell.games });
      byPick.set(pick, list);
    }
  }
  if (byPick.size === 0) return { available: false, reason: "no-stages" };
  const picks = [...byPick.entries()]
    .sort(([a], [b]) => a - b)
    .map(([pick, list]) => {
      const ranked = list.filter((r) => r.games >= minGames).sort((a, b) => b.wr - a.wr || b.games - a.games);
      return { pick, ranked: ranked.length, rows: ranked.slice(0, shown) };
    });
  const provider = typeof feed.provenance?.provider === "string" ? feed.provenance.provider : null;
  return { available: true, provider, picks };
}

export function loadPickStages(championSlug: string): PickStages {
  if (!augmentStatsEnabled()) return { available: false, reason: "kill-switch" };
  let feed: PickStagesFeed;
  try {
    feed = JSON.parse(readFileSync(path.join(process.cwd(), "data", "internal", "champion-build-feed.json"), "utf-8"));
  } catch {
    return { available: false, reason: "no-stats" };
  }
  return computePickStages(feed, championSlug);
}
