import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { handleTelemetryUpload, type TelemetryDeps } from "../api/telemetry";
import { gameIdKey, storedGameHash } from "../telemetry/game-id";

// The client sends SHA-256(game id). Game ids are sequential, so that digest
// alone could be reversed by hashing candidates; stored ids are keyed.
const KEY = "k".repeat(40);
const clientHash = createHash("sha256").update("7564301234").digest("hex");

function match(gameHash: string) {
  return {
    schemaVersion: 1,
    gameHash,
    patch: "26.23",
    queueId: 2400,
    durationSeconds: 1180,
    collectedAt: "2026-11-18T12:00:00Z",
    source: "owned-history",
    participants: Array.from({ length: 10 }, (_, i) => ({
      slot: `s${i}`,
      team: i < 5 ? 100 : 200,
      championSlug: "brand",
      augmentSlugs: ["chain-reaction"],
      itemIds: ["3020"],
      won: i < 5,
      stats: { kills: 1, deaths: 2, assists: 3, damageToChampions: 1000 },
    })),
  };
}

function upload(key: string | null, seen: Set<string> = new Set()) {
  const asked: string[][] = [];
  const bodies: string[] = [];
  const recorded: string[][] = [];
  const deps = {
    resolveDeviceToken: async () => ({ deviceId: "d1", userId: "u1" }),
    gameIdKey: () => key,
    knownGameHashes: async (hashes: string[]) => (asked.push(hashes), seen),
    putBatch: async (_key: string, body: string | ArrayBuffer) => void bodies.push(String(body)),
    recordBatch: async ({ gameHashes }: { gameHashes: string[] }) => void recorded.push(gameHashes),
    gamesInLastDay: async () => 0,
  } as unknown as TelemetryDeps;
  const request = new Request("http://test.local", {
    method: "POST",
    headers: { authorization: "Bearer t" },
    body: JSON.stringify([match(clientHash)]),
  });
  return handleTelemetryUpload(request, deps).then(async (response) => ({ response: await response.json(), asked, bodies, recorded }));
}

describe("stored game ids are keyed", () => {
  test("HMAC-SHA256 of the client's digest, deterministic per key", () => {
    const expected = createHmac("sha256", KEY).update(clientHash).digest("hex");
    expect(storedGameHash(clientHash, KEY)).toBe(expected);
    expect(storedGameHash(clientHash, KEY)).toBe(storedGameHash(clientHash, KEY));
    expect(storedGameHash(clientHash, "x".repeat(40))).not.toBe(expected);
  });

  test("the key comes from the environment and must be long enough", () => {
    expect(gameIdKey({ TELEMETRY_GAME_ID_KEY: KEY })).toBe(KEY);
    expect(gameIdKey({ TELEMETRY_GAME_ID_KEY: "short" })).toBeNull();
    expect(gameIdKey({})).toBeNull();
  });

  test("with a key, nothing stored or looked up carries the client's digest", async () => {
    const keyed = storedGameHash(clientHash, KEY);
    const { response, asked, bodies, recorded } = await upload(KEY);
    expect(response).toEqual({ accepted: 1, duplicates: 0 });
    expect(asked).toEqual([[keyed]]);
    expect(recorded).toEqual([[keyed]]);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain(keyed);
    expect(bodies[0]).not.toContain(clientHash);
  });

  test("two uploads of the same game still dedupe", async () => {
    const { response } = await upload(KEY, new Set([storedGameHash(clientHash, KEY)]));
    expect(response).toEqual({ accepted: 0, duplicates: 1 });
  });

  test("without a key the client's digest is stored as before", async () => {
    const { recorded } = await upload(null);
    expect(recorded).toEqual([[clientHash]]);
  });
});

describe("re-keying rows stored before the key", () => {
  const sql = readFileSync(path.join(process.cwd(), "supabase/migrations/20261119_telemetry_rekey_game_ids.sql"), "utf8");

  test("children follow their match, so one update moves a game everywhere", () => {
    for (const table of ["telemetry_participants", "telemetry_round_choices"]) {
      expect(sql).toMatch(new RegExp(`alter table public\\.${table}[\\s\\S]*?on delete cascade on update cascade;`));
    }
  });

  test("uses the same HMAC as the upload route, refuses while old batches wait, and runs once per batch", () => {
    expect(sql).toContain("encode(hmac(game_hash, p_key, 'sha256'), 'hex')");
    expect(sql).toMatch(/created_at < p_cutoff and status = 'stored'[\s\S]*?raise exception/);
    expect(sql).toContain("not exists (select 1 from telemetry_game_id_rekeys r where r.batch_id = b.id)");
    expect(sql).toMatch(/revoke execute on function public\.rekey_telemetry_game_hashes\(text, timestamptz\) from public, anon, authenticated/);
  });
});

// Checked against a real Postgres 16 on 2026-12-09: the 20261119 function fails
// on a game uploaded again after the key went live; this one keeps the first
// upload and re-keys it.
describe("re-keying when a game came in again after the key went live", () => {
  const sql = readFileSync(path.join(process.cwd(), "supabase/migrations/20261209_telemetry_rekey_dedupe.sql"), "utf8");

  test("drops the later keyed copy before the update, then re-keys as before", () => {
    const dropMatches = sql.indexOf("delete from telemetry_matches dup");
    const dropIngested = sql.indexOf("delete from ingested_games dup");
    const update = sql.indexOf("update telemetry_matches");
    expect(dropMatches).toBeGreaterThan(-1);
    expect(dropIngested).toBeGreaterThan(-1);
    expect(dropMatches).toBeLessThan(update);
    expect(dropIngested).toBeLessThan(update);
    expect(sql).toContain("dup.game_hash = encode(hmac(old.game_hash, p_key, 'sha256'), 'hex')");
    expect(sql).toMatch(/created_at < p_cutoff and status = 'stored'[\s\S]*?raise exception/);
    expect(sql).toMatch(/revoke execute on function public\.rekey_telemetry_game_hashes\(text, timestamptz\) from public, anon, authenticated/);
  });
});
