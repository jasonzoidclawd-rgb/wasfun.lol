import { gameIdKey, storedGameHash } from "../telemetry/game-id";
import { parseReplayStats, type ReplayStatsGame } from "../telemetry/replay-stats";
import { readJsonWithLimit } from "./request-body";

export interface ReplayStatsDeps {
  resolveDeviceToken(token: string): Promise<{ deviceId: string; userId: string | null } | "lookup-failed" | null>;
  /** The secret game ids are stored under (game-id.ts); null when unset. Defaults to the environment. */
  gameIdKey?(): string | null;
  /** Of these stored game hashes, the ones this device itself uploaded. */
  ownGames(deviceId: string, gameHashes: string[]): Promise<Set<string>>;
  /** Of these stored game hashes, the ones already in the match store. */
  storedGames(gameHashes: string[]): Promise<Set<string>>;
  /** Writes the numbers into the stored game's rows that have none yet; the rows written. */
  fillReplayStats(game: ReplayStatsGame): Promise<number>;
}

const MAX_BODY_BYTES = 200_000;

/**
 * POST /api/telemetry/replay-stats: an overlay adds the replay-only numbers
 * (telemetry/replay-stats.ts) to games it uploaded itself. Only the device
 * that uploaded a game can add to it, and only rows that have no such numbers
 * yet are written, so nothing already stored is ever replaced.
 *
 * Answers which games are done and which to send again later (uploaded by
 * this device but not in the match store yet), in the hashes the overlay sent.
 */
export async function handleReplayStats(request: Request, deps: ReplayStatsDeps): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const device = token ? await deps.resolveDeviceToken(token) : null;
  if (device === "lookup-failed") {
    return Response.json({ error: "lookup-failed" }, { status: 503, headers: { "Retry-After": "60" } });
  }
  if (!device) return Response.json({ error: "unauthenticated device" }, { status: 401 });

  const body = await readJsonWithLimit(request, MAX_BODY_BYTES);
  if (!body.ok) return Response.json({ error: body.error }, { status: body.status });
  const parsed = parseReplayStats(body.value);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });

  const key = deps.gameIdKey ? deps.gameIdKey() : gameIdKey();
  const games = parsed.games.map((game) => ({
    sent: game.gameHash,
    game: key ? { ...game, gameHash: storedGameHash(game.gameHash, key) } : game,
  }));
  const hashes = games.map(({ game }) => game.gameHash);

  const done: string[] = [];
  const retry: string[] = [];
  let rows = 0;
  try {
    const own = await deps.ownGames(device.deviceId, hashes);
    const stored = await deps.storedGames(hashes.filter((hash) => own.has(hash)));
    for (const { sent, game } of games) {
      if (!own.has(game.gameHash)) {
        // Not (yet) uploaded by this device: its upload may still be queued.
        retry.push(sent);
      } else if (!stored.has(game.gameHash)) {
        retry.push(sent); // uploaded, not sorted into the match store yet
      } else {
        rows += await deps.fillReplayStats(game);
        done.push(sent);
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    console.error(`telemetry: replay stats failed: ${message.slice(0, 80) || "unknown"}`);
    return Response.json({ error: "storage-unavailable" }, { status: 503, headers: { "Retry-After": "3600" } });
  }
  return Response.json({ done, retry, rows }, { status: 200 });
}
