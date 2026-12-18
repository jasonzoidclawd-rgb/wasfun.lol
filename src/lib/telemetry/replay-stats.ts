/**
 * Numbers the client's game page does not have, read by the overlay from a
 * replay file the player saved of their own game: healing and shielding on
 * teammates, and the damage Riot counts as dealt by augments.
 *
 * The client's match history has no teammate healing or shielding at all (its
 * only healing fields are totalHeal and totalUnitsHealed, read on the Mac mini
 * 2026-11-26), so before this every heals_on_teammates and
 * damage_shielded_on_teammates was null. A replay's end-of-game stats have
 * both, and a per-player augment damage count.
 *
 * Players are named by champion and side only: a Mayhem game never has the
 * same champion twice, and a player's name or id never leaves their machine.
 */

export const MAX_REPLAY_GAMES = 20;
const MAX_NUMBER = 10_000_000;
const GAME_HASH = /^[0-9a-f]{64}$/;
const CHAMPION_SLUG = /^[a-z0-9]{1,32}$/;
const GAME_KEYS = new Set(["gameHash", "players"]);
const PLAYER_KEYS = new Set([
  "championSlug",
  "team",
  "healsOnTeammates",
  "damageShieldedOnTeammates",
  "augmentDamage",
]);

export interface ReplayPlayerStats {
  championSlug: string;
  team: 100 | 200;
  healsOnTeammates: number;
  damageShieldedOnTeammates: number;
  /** Absent when the replay has no augment damage count. Unknown, never zero. */
  augmentDamage?: number;
}

export interface ReplayStatsGame {
  gameHash: string;
  players: ReplayPlayerStats[];
}

export type ReplayStatsParse = { ok: true; games: ReplayStatsGame[] } | { ok: false; error: string };

function wholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_NUMBER;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePlayer(raw: unknown): ReplayPlayerStats | string {
  if (!isRecord(raw)) return "player is not an object";
  // Only the listed fields: anything else (a name, an id) refuses the request.
  if (Object.keys(raw).some((key) => !PLAYER_KEYS.has(key))) return "unexpected player field";
  const { championSlug, team, healsOnTeammates, damageShieldedOnTeammates, augmentDamage } = raw;
  if (typeof championSlug !== "string" || !CHAMPION_SLUG.test(championSlug)) return "bad champion";
  if (team !== 100 && team !== 200) return "bad team";
  if (!wholeNumber(healsOnTeammates) || !wholeNumber(damageShieldedOnTeammates)) return "bad number";
  if (augmentDamage !== undefined && !wholeNumber(augmentDamage)) return "bad number";
  return {
    championSlug,
    team,
    healsOnTeammates,
    damageShieldedOnTeammates,
    ...(augmentDamage === undefined ? {} : { augmentDamage }),
  };
}

/**
 * Riot's 16.24 replays still carry the augment damage counter but fill it with 0
 * for every player (measured on 24 replays, 240 players), so a game whose ten
 * counts are all zero has no data: unknown, never stored as zero. The overlay
 * does the same; this keeps installs that predate it from writing the zeros.
 */
function withoutEmptyAugmentDamage(players: ReplayPlayerStats[]): ReplayPlayerStats[] {
  if (!players.every((player) => player.augmentDamage === 0)) return players;
  return players.map((player) => {
    const rest = { ...player };
    delete rest.augmentDamage;
    return rest;
  });
}

/** The request body `{ games: [...] }`, checked field by field. */
export function parseReplayStats(raw: unknown): ReplayStatsParse {
  if (!isRecord(raw) || !Array.isArray(raw.games)) return { ok: false, error: "games missing" };
  if (raw.games.length === 0 || raw.games.length > MAX_REPLAY_GAMES) return { ok: false, error: "bad game count" };
  const games: ReplayStatsGame[] = [];
  for (const game of raw.games) {
    if (!isRecord(game) || Object.keys(game).some((key) => !GAME_KEYS.has(key))) {
      return { ok: false, error: "unexpected game field" };
    }
    if (typeof game.gameHash !== "string" || !GAME_HASH.test(game.gameHash)) return { ok: false, error: "bad game hash" };
    if (!Array.isArray(game.players) || game.players.length !== 10) return { ok: false, error: "a game has ten players" };
    const players: ReplayPlayerStats[] = [];
    for (const rawPlayer of game.players) {
      const player = parsePlayer(rawPlayer);
      if (typeof player === "string") return { ok: false, error: player };
      players.push(player);
    }
    if (new Set(players.map((player) => player.championSlug)).size !== 10) {
      return { ok: false, error: "repeated champion" };
    }
    if (players.filter((player) => player.team === 100).length !== 5) return { ok: false, error: "teams of five" };
    games.push({ gameHash: game.gameHash, players: withoutEmptyAugmentDamage(players) });
  }
  return { ok: true, games };
}
