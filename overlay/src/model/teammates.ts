// The champion select panel's "本隊五人" table: each player on the player's
// side with a 0–100 score from their recent ARAM: Mayhem games, their last
// results, how they build, and a label ranking them within the team (owner
// decision 2026-11-07, after alunhex). Pure.
//
// A game counts by how the player did against the champion's own averages
// (champion-strength `roles`), so a support is not marked down for low damage:
// mostly their share of their team's damage to champions (an enchanter's
// healing and shielding on teammates beside it), then KDA and win rate. A
// share is set within one game, so a stomp does not lift everyone at once.
// Until a game's page is read (teammates.rs) its damage per minute stands in.
// Builds are shown, never scored: Mayhem augments rightly change them. Few
// games pull the score towards 50.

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
  /** Items held at the end. */
  items: number[];
  /** Their side's damage to champions, theirs included; null until the game page is read. */
  teamDamage: number | null;
  /** Healing plus shielding on teammates; null when not read. */
  support: number | null;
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
  const { championId, win, durationSeconds, kills, deaths, assists, damage, soaked, gold, items, teamDamage, support } = game;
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
    items: Array.isArray(items) ? items.filter((id): id is number => Number.isInteger(id) && id > 0) : [],
    teamDamage: isCount(teamDamage) && teamDamage > 0 && teamDamage >= damage ? teamDamage : null,
    support: isCount(support) ? support : null,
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
/** A damage share's log-ratio is held tighter: an AFK teammate inflates the other four's. */
const SHARE_CAP = 0.7;
/** Weights of the index: damage share (or damage per minute), KDA, and win rate's distance from 50% (×2). */
export const WEIGHTS = { damage: 0.6, kda: 0.2, win: 0.2 } as const;
/** A champion whose healing and shielding on teammates is at least this part of its damage is judged on both. */
export const ENCHANTER_SUPPORT = 0.3;
/** The index at which the score is about 88 (tanh 1 ≈ 0.76 of the way to 100). */
const SCALE = 0.4;
/** Results shown as dots, newest first. */
export const DOTS = 8;
/** A game with fewer finished items says nothing about the build. */
export const BUILD_MIN_ITEMS = 3;
/** Fewer such games than this and no build line. */
export const BUILD_MIN_GAMES = 3;
/** Builds, best first: 常規 (this share of finished items or more in common builds), 偏門, 亂出 (under the second). */
export const BUILD_BANDS = [0.75, 0.5] as const;

/**
 * A measure against the champion's average, held within ±cap; nothing to say
 * set against no average. Nothing at all (an AFK game) counts as the floor.
 */
const logRatio = (value: number, average: number | undefined, cap = RATIO_CAP) => {
  if (!average || average <= 0 || !Number.isFinite(value) || value < 0) return null;
  if (value === 0) return -cap;
  return Math.max(-cap, Math.min(cap, Math.log(value / average)));
};

const mean = (values: readonly number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

/** The game's percent of its side's damage to champions; null until the game page is read. */
export const damageShare = (game: RecentGame) => (game.teamDamage ? (game.damage / game.teamDamage) * 100 : null);

const isEnchanter = (roles: ChampionRoles | undefined) =>
  !!roles && roles.damage > 0 && roles.support >= ENCHANTER_SUPPORT * roles.damage;

/** One game's measures against the champion's averages; each null when it cannot be set against one. */
export function gameMeasures(
  game: RecentGame,
  roles: ChampionRoles | undefined,
  baseline: RoleCatalog["baseline"],
): { damage: number | null; kda: number | null } {
  const minutes = game.durationSeconds / 60;
  const share = damageShare(game);
  let damage =
    share !== null && roles?.share
      ? logRatio(share, roles.share, SHARE_CAP)
      : logRatio(game.damage / minutes, roles?.damage ?? baseline.damage);
  if (damage !== null && isEnchanter(roles) && game.support !== null) {
    const healing = logRatio(game.support / minutes, roles!.support);
    if (healing !== null) damage = (damage + healing) / 2;
  }
  const kda = logRatio((game.kills + game.assists) / Math.max(1, game.deaths), roles?.kda);
  return { damage, kda };
}

/** The base of an item id: Mayhem's own copies of an item (22xxxx and the like) count as the item. */
const baseItem = (id: number) => (id >= 100_000 ? id % 10_000 : id);

/** How a player builds: 0 常規, 1 偏門, 2 亂出; null without enough games with finished items to tell. */
export function buildBand(games: readonly RecentGame[], catalog: RoleCatalog | null): number | null {
  let finished = 0;
  let common = 0;
  let counted = 0;
  for (const game of games) {
    const items = catalog?.byId.get(game.championId)?.items;
    if (!items) continue;
    const finishedIds = new Set(items.finished.map(baseItem));
    const commonIds = new Set(items.common.map(baseItem));
    const held = [...new Set(game.items.map(baseItem))].filter((id) => finishedIds.has(id));
    if (held.length < BUILD_MIN_ITEMS) continue;
    counted += 1;
    finished += held.length;
    common += held.filter((id) => commonIds.has(id)).length;
  }
  if (counted < BUILD_MIN_GAMES) return null;
  const fit = common / finished;
  return fit >= BUILD_BANDS[0] ? 0 : fit >= BUILD_BANDS[1] ? 1 : 2;
}

export interface TeammateScore {
  /** 0–100, one decimal; 50 is a player who plays their champions as well as their average player and wins half. */
  score: number;
  games: number;
  /** Percent, whole. */
  winRate: number;
  /** Newest first, at most DOTS. */
  recent: boolean[];
  /** Their average share of their side's damage and their champions' average, percent, whole; null until a game page is read. */
  share: { player: number; champion: number } | null;
  /** (kills + assists) / deaths over all the games, one decimal. */
  kda: number;
  /** buildBand. */
  build: number | null;
}

/** A player's score from their games; null under MIN_GAMES games. */
export function scoreGames(games: readonly RecentGame[], catalog: RoleCatalog | null): TeammateScore | null {
  if (games.length < MIN_GAMES) return null;
  const baseline = catalog?.baseline ?? { front: 0, damage: 0, support: 0, cc: 0 };
  const measures = games.map((game) => gameMeasures(game, catalog?.byId.get(game.championId), baseline));
  const wins = games.filter((game) => game.win).length;
  const winRate = wins / games.length;
  const damage = mean(measures.flatMap((measure) => (measure.damage === null ? [] : [measure.damage])));
  const kda = mean(measures.flatMap((measure) => (measure.kda === null ? [] : [measure.kda])));
  // A measure the games cannot give leaves its weight to the others.
  const parts = [
    [WEIGHTS.damage, damage],
    [WEIGHTS.kda, kda],
    [WEIGHTS.win, 2 * (winRate - 0.5)],
  ].filter((part): part is [number, number] => part[1] !== null);
  const weight = parts.reduce((sum, [w]) => sum + w, 0);
  const index = parts.reduce((sum, [w, value]) => sum + w * value, 0) / weight;
  const raw = 50 + 50 * Math.tanh(index / SCALE);
  const shrunk = 50 + (raw - 50) * (games.length / (games.length + SHRINK_GAMES));

  const shared = games.flatMap((game) => {
    const share = damageShare(game);
    const average = catalog?.byId.get(game.championId)?.share;
    return share !== null && average ? [{ share, average }] : [];
  });
  const totals = games.reduce(
    (sum, game) => ({ ka: sum.ka + game.kills + game.assists, deaths: sum.deaths + game.deaths }),
    { ka: 0, deaths: 0 },
  );
  return {
    score: Math.round(shrunk * 10) / 10,
    games: games.length,
    winRate: Math.round(winRate * 100),
    recent: games.slice(0, DOTS).map((game) => game.win),
    share: shared.length
      ? {
          player: Math.round(mean(shared.map((row) => row.share))!),
          champion: Math.round(mean(shared.map((row) => row.average))!),
        }
      : null,
    kda: Math.round((totals.ka / Math.max(1, totals.deaths)) * 10) / 10,
    build: buildBand(games, catalog),
  };
}

/** The in-team labels, best first: 大哥, 上等馬, 中等馬, 混子, 下等馬. */
export const LABEL_COUNT = 5;
/** With fewer scored players than this, labels come from the score alone, so the third of three is not 下等馬. */
export const RANK_MIN_PLAYERS = 4;
/** Score floors of 大哥, 上等馬, 中等馬 and 混子 when labels come from the score alone. */
export const LABEL_FLOORS = [65, 55, 45, 35] as const;

export const labelForScore = (score: number) => {
  const index = LABEL_FLOORS.findIndex((floor) => score >= floor);
  return index === -1 ? LABEL_COUNT - 1 : index;
};

/**
 * Each scored player's label index within the team (0 best … 4 worst). With
 * RANK_MIN_PLAYERS or more scored, by rank: the best is always 0 and the
 * worst 4, the rest spread between. With fewer, from each score alone.
 */
export function teamLabels(scores: ReadonlyMap<number, TeammateScore>): Map<number, number> {
  const ranked = [...scores.entries()].sort((a, b) => b[1].score - a[1].score || a[0] - b[0]);
  const labels = new Map<number, number>();
  if (ranked.length < RANK_MIN_PLAYERS) {
    for (const [cellId, score] of ranked) labels.set(cellId, labelForScore(score.score));
    return labels;
  }
  ranked.forEach(([cellId], index) => {
    labels.set(cellId, Math.round((index * (LABEL_COUNT - 1)) / (ranked.length - 1)));
  });
  return labels;
}

export interface TeammateRow {
  record: TeammateRecord;
  score: TeammateScore | null;
  /** 0 best … 4 worst; null without a score. */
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
