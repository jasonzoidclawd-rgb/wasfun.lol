import { createHmac } from "node:crypto";

/**
 * The id a match is stored under.
 *
 * The overlay and the crawler send the SHA-256 of Riot's game id (sanitize.rs
 * game_hash). Game ids are sequential numbers, so anyone holding the stored
 * rows could hash candidate ids and recover the game, and from it every
 * player's Riot ID through Riot's own match API (outside audit, 2026-11-18).
 * The server re-keys that digest with a secret before anything is stored
 * (R2 batch, ingested_games, the match tables, BigQuery): the same game still
 * gets the same id from every uploader, so dedupe keeps working, but the id
 * cannot be recomputed without the key.
 *
 * The key lives only in the host's environment (TELEMETRY_GAME_ID_KEY, at least
 * 32 characters). Without it the client's digest is stored as before, and every
 * upload says so in the log: a gap, never a silent default.
 */
export const GAME_ID_KEY_ENV = "TELEMETRY_GAME_ID_KEY";
const MIN_KEY_LENGTH = 32;

export function gameIdKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = env[GAME_ID_KEY_ENV];
  return typeof key === "string" && key.length >= MIN_KEY_LENGTH ? key : null;
}

export function storedGameHash(clientHash: string, key: string): string {
  return createHmac("sha256", key).update(clientHash).digest("hex");
}
