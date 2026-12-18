import { describe, expect, test } from "vitest";
import { handleReplayStats, type ReplayStatsDeps } from "../api/telemetry-replay";
import { parseReplayStats, type ReplayStatsGame } from "../telemetry/replay-stats";
import { storedGameHash } from "../telemetry/game-id";

const HASH = "ab12cd34".repeat(8);
const OTHER = "fe98dc76".repeat(8);
const CHAMPIONS = ["fiora", "jayce", "tristana", "ekko", "gangplank", "aatrox", "akshan", "shaco", "ryze", "locke"];

function game(hash = HASH, overrides: (player: Record<string, unknown>, index: number) => void = () => {}) {
  return {
    gameHash: hash,
    players: CHAMPIONS.map((championSlug, index) => {
      const player: Record<string, unknown> = {
        championSlug,
        team: index < 5 ? 200 : 100,
        healsOnTeammates: index * 100,
        damageShieldedOnTeammates: index * 10,
        augmentDamage: index,
      };
      overrides(player, index);
      return player;
    }),
  };
}

function request(body: unknown, token = "good") {
  return new Request("https://wasfun.lol/api/telemetry/replay-stats", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function deps(overrides: Partial<ReplayStatsDeps> = {}) {
  const filled: ReplayStatsGame[] = [];
  const value: ReplayStatsDeps = {
    resolveDeviceToken: async (token) => (token === "good" ? { deviceId: "device-1", userId: null } : null),
    gameIdKey: () => null,
    ownGames: async (_device, hashes) => new Set(hashes.filter((hash) => hash === HASH)),
    storedGames: async (hashes) => new Set(hashes),
    fillReplayStats: async (stats) => {
      filled.push(stats);
      return 10;
    },
    ...overrides,
  };
  return { value, filled };
}

describe("parseReplayStats", () => {
  test("accepts ten players with the replay numbers", () => {
    const result = parseReplayStats({ games: [game()] });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.games[0].players[1]).toEqual({
      championSlug: "jayce", team: 200, healsOnTeammates: 100, damageShieldedOnTeammates: 10, augmentDamage: 1,
    });
  });

  test("an absent augment damage stays absent, never zero", () => {
    const result = parseReplayStats({ games: [game(HASH, (player) => delete player.augmentDamage)] });
    expect(result.ok && "augmentDamage" in result.games[0].players[0]).toBe(false);
  });

  test("a game whose ten augment damage counts are all zero is unknown, never stored as zero", () => {
    // Riot's 16.24 replays still carry the counter but fill it with 0 for every
    // player (measured on 24 replays); 0 there means "no data".
    const result = parseReplayStats({ games: [game(HASH, (player) => (player.augmentDamage = 0))] });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.games[0].players.some((player) => "augmentDamage" in player)).toBe(false);
      expect(result.games[0].players[3]).toEqual({
        championSlug: "ekko", team: 200, healsOnTeammates: 300, damageShieldedOnTeammates: 30,
      });
    }
  });

  test("a zero among real augment damage counts stays a real zero", () => {
    const result = parseReplayStats({ games: [game()] });
    expect(result.ok && result.games[0].players[0].augmentDamage).toBe(0);
  });

  test("refuses any field besides champion, side and the three numbers", () => {
    expect(parseReplayStats({ games: [game(HASH, (player, i) => i === 3 && (player.puuid = "x"))] }))
      .toEqual({ ok: false, error: "unexpected player field" });
    expect(parseReplayStats({ games: [{ ...game(), gameId: "123" }] }))
      .toEqual({ ok: false, error: "unexpected game field" });
  });

  test("refuses a game that is not ten different champions in two teams of five", () => {
    expect(parseReplayStats({ games: [game(HASH, (player, i) => i === 1 && (player.championSlug = "fiora"))] }))
      .toEqual({ ok: false, error: "repeated champion" });
    expect(parseReplayStats({ games: [game(HASH, (player, i) => i === 7 && (player.team = 200))] }))
      .toEqual({ ok: false, error: "teams of five" });
    expect(parseReplayStats({ games: [{ gameHash: HASH, players: game().players.slice(0, 9) }] }))
      .toEqual({ ok: false, error: "a game has ten players" });
  });

  test("refuses negative, fractional or impossible numbers and a bad hash", () => {
    for (const bad of [-1, 1.5, 20_000_000, "5"]) {
      expect(parseReplayStats({ games: [game(HASH, (player) => (player.healsOnTeammates = bad))] }).ok).toBe(false);
    }
    expect(parseReplayStats({ games: [game("not-a-hash")] })).toEqual({ ok: false, error: "bad game hash" });
    expect(parseReplayStats({ games: [] })).toEqual({ ok: false, error: "bad game count" });
  });
});

describe("handleReplayStats", () => {
  test("an unknown device is refused", async () => {
    const response = await handleReplayStats(request({ games: [game()] }, "bad"), deps().value);
    expect(response.status).toBe(401);
  });

  test("fills only games this device uploaded; asks again for the rest", async () => {
    const { value, filled } = deps();
    const response = await handleReplayStats(request({ games: [game(), game(OTHER)] }), value);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ done: [HASH], retry: [OTHER], rows: 10 });
    expect(filled.map((stats) => stats.gameHash)).toEqual([HASH]);
  });

  test("a game not in the match store yet is sent again later, not written", async () => {
    const { value, filled } = deps({ storedGames: async () => new Set() });
    const response = await handleReplayStats(request({ games: [game()] }), value);
    expect(await response.json()).toEqual({ done: [], retry: [HASH], rows: 0 });
    expect(filled).toEqual([]);
  });

  test("re-keys the game hash the way uploads are stored and answers in the sent hash", async () => {
    const key = "k".repeat(40);
    const stored = storedGameHash(HASH, key);
    const { value, filled } = deps({
      gameIdKey: () => key,
      ownGames: async (_device, hashes) => new Set(hashes.filter((hash) => hash === stored)),
    });
    const response = await handleReplayStats(request({ games: [game()] }), value);
    expect(await response.json()).toEqual({ done: [HASH], retry: [], rows: 10 });
    expect(filled[0].gameHash).toBe(stored);
  });

  test("a storage failure answers 503 so the overlay keeps the replay for later", async () => {
    const { value } = deps({ ownGames: async () => { throw new Error("down"); } });
    const response = await handleReplayStats(request({ games: [game()] }), value);
    expect(response.status).toBe(503);
  });
});
