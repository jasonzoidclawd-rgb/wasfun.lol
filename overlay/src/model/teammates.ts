// The champion select panel's "本隊五人" table: each player on the player's
// side with a 0–100 score from their recent ARAM: Mayhem games, their last
// results, and a label ranking them within the team (owner decision
// 2026-11-07, after alunhex). Pure.
//
// A game counts by how the player did against the champion's own averages
// (champion-strength `roles`), so a support is not marked down for low damage
// nor a tank up for damage taken: damage dealt, damage soaked, gold and KDA,
// each per minute and as a ratio to that champion's average, plus the
// player's win rate. Few games pull the score towards 50.

import type { ChampionRoles, RoleCatalog } from "./teamRoles";

/** One game as `teammates.rs` reads it from the client. */
export interface RecentGame {
  championId: number;
  win: boolean;
  durationSeconds: number;
  kills: number;
  deaths: number;
  assists: number;
  damage: number;
  soaked: number | null;
  gold: number;
}

export interface TeammateRecord {
  cellId: number;
  championId: number;
  isSelf: boolean;
  name: string | null;
  hidden: boolean;
  /** null: not read (yet), or the client would not give it. */
  games: RecentGame[] | null;
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

function parseGame(value: unknown): RecentGame | null {
  if (typeof value !== "object" || value === null) return null;
  const game = value as Record<string, unknown>;
  const { championId, win, durationSeconds, kills, deaths, assists, damage, soaked, gold } = game;
  if (
    !isCount(championId) ||
    typeof win !== "boolean" ||
    !isCount(durationSeconds) ||
    durationSeconds === 0 ||
    !isCount(kills) ||
    !isCount(deaths) ||
    !isCount(assists) ||
    !isCount(damage) ||
    !isCount(gold)
  ) {
    return null;
  }
  return {
    championId,
    win,
    durationSeconds,
    kills,
    deaths,
    assists,
    damage,
    soaked: isCount(soaked) ? soaked : null,
    gold,
  };
}

/** The app's answer as rows; an empty list for anything else. */
export function parseTeammateRecords(value: unknown): TeammateRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row): TeammateRecord[] => {
    if (typeof row !== "object" || row === null) return [];
    const record = row as Record<string, unknown>;
    if (!Number.isInteger(record.cellId) || !isCount(record.championId)) return [];
    const games = Array.isArray(record.games)
      ? record.games.map(parseGame).filter((game): game is RecentGame => game !== null)
      : null;
    return [
      {
        cellId: record.cellId as number,
        championId: record.championId,
        isSelf: record.isSelf === true,
        name: typeof record.name === "string" && record.name.length > 0 ? record.name : null,
        hidden: record.hidden === true,
        games,
      },
    ];
  });
}

/** Fewer Mayhem games than this and a player gets no score or label. */
export const MIN_GAMES = 3;
/** Games' worth of pull towards 50: with n games a score keeps n / (n + SHRINK_GAMES) of its distance from 50. */
export const SHRINK_GAMES = 4;
/** One measure's log-ratio is held within this, so one freak game cannot decide a score. */
const RATIO_CAP = 1.2;
/** How much a point of win rate above 50% adds to the performance index, per 100 points. */
const WIN_WEIGHT = 0.5;
/** The index at which the score is about 88 (tanh 1 ≈ 0.76 of the way to 100). */
const SCALE = 0.4;
/** Results shown as dots, newest first. */
export const DOTS = 8;

const logRatio = (value: number, average: number | undefined) =>
  average && average > 0 && value > 0 ? Math.max(-RATIO_CAP, Math.min(RATIO_CAP, Math.log(value / average))) : null;

/** One game's performance: the mean log-ratio of its measures to the champion's averages; null when none can be set against one. */
export function gamePerformance(game: RecentGame, roles: ChampionRoles | undefined, baseline: RoleCatalog["baseline"]): number | null {
  const minutes = game.durationSeconds / 60;
  const ratios = [
    logRatio(game.damage / minutes, roles?.damage ?? baseline.damage),
    game.soaked === null ? null : logRatio(game.soaked / minutes, roles?.front ?? baseline.front),
    logRatio(game.gold / minutes, roles?.gold),
    logRatio((game.kills + game.assists) / Math.max(1, game.deaths), roles?.kda),
  ].filter((ratio): ratio is number => ratio !== null);
  if (ratios.length === 0) return null;
  return ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length;
}

export interface TeammateScore {
  /** 0–100, one decimal; 50 is a player who plays their champions as well as their average player and wins half. */
  score: number;
  games: number;
  /** Percent, whole. */
  winRate: number;
  /** Newest first, at most DOTS. */
  recent: boolean[];
}

/** A player's score from their games; null under MIN_GAMES games. */
export function scoreGames(games: readonly RecentGame[], catalog: RoleCatalog | null): TeammateScore | null {
  if (games.length < MIN_GAMES) return null;
  const baseline = catalog?.baseline ?? { front: 0, damage: 0, support: 0, cc: 0 };
  const performances = games
    .map((game) => gamePerformance(game, catalog?.byId.get(game.championId), baseline))
    .filter((value): value is number => value !== null);
  const wins = games.filter((game) => game.win).length;
  const winRate = wins / games.length;
  const performance = performances.length ? performances.reduce((sum, value) => sum + value, 0) / performances.length : 0;
  const index = performance + WIN_WEIGHT * (winRate - 0.5);
  const raw = 50 + 50 * Math.tanh(index / SCALE);
  const shrunk = 50 + (raw - 50) * (games.length / (games.length + SHRINK_GAMES));
  return {
    score: Math.round(shrunk * 10) / 10,
    games: games.length,
    winRate: Math.round(winRate * 100),
    recent: games.slice(0, DOTS).map((game) => game.win),
  };
}

/** The in-team labels, best first: 大哥, 上等馬, 中等馬, 混子, 下等馬. */
export const LABEL_COUNT = 5;

/**
 * Each scored player's label index within the team (0 best … 4 worst), by
 * rank: the best is always 0 and the worst 4, the rest spread between. Only
 * players with a score are ranked; with fewer than two there is nothing to
 * compare and nobody gets one.
 */
export function teamLabels(scores: ReadonlyMap<number, TeammateScore>): Map<number, number> {
  const ranked = [...scores.entries()].sort((a, b) => b[1].score - a[1].score || a[0] - b[0]);
  const labels = new Map<number, number>();
  if (ranked.length < 2) return labels;
  ranked.forEach(([cellId], index) => {
    labels.set(cellId, Math.round((index * (LABEL_COUNT - 1)) / (ranked.length - 1)));
  });
  return labels;
}

export interface TeammateRow {
  record: TeammateRecord;
  score: TeammateScore | null;
  /** 0 best … 4 worst; null without a score, or alone. */
  label: number | null;
  /** The client has not answered for this player yet. */
  loading: boolean;
}

/** The table's rows in cell order. */
export function teammateRows(records: readonly TeammateRecord[], catalog: RoleCatalog | null): TeammateRow[] {
  const scores = new Map<number, TeammateScore>();
  for (const record of records) {
    const score = record.games ? scoreGames(record.games, catalog) : null;
    if (score) scores.set(record.cellId, score);
  }
  const labels = teamLabels(scores);
  return [...records]
    .sort((a, b) => a.cellId - b.cellId)
    .map((record) => ({
      record,
      score: scores.get(record.cellId) ?? null,
      label: labels.get(record.cellId) ?? null,
      loading: !record.hidden && record.games === null,
    }));
}
