import { readdirSync, readFileSync } from "node:fs";
import { placeFromHeaders } from "@/lib/geo/country";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { resetRateLimits } from "../api/rate-limit";
import { parseBatch } from "../telemetry/validate";
import {
  ANONYMOUS_DAILY_GAMES,
  handleDeviceCode,
  handleDeviceExchange,
  handleDeviceLink,
  handleDeviceRegister,
  normalizeDeviceCode,
  handleTelemetryUpload,
  type TelemetryDeps,
} from "../api/telemetry";

// The overlay and the crawler send the lowercase SHA-256 hex of the game id.
const GAME_HASH = "ab12cd34".repeat(8);
const SEEN_HASH = "fe98dc76".repeat(8);

function validMatch(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    gameHash: GAME_HASH,
    patch: "26.12",
    queueId: 2400,
    durationSeconds: 1180,
    collectedAt: "2026-06-13T12:00:00Z",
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
    ...overrides,
  };
}

describe("parseBatch (server-side allowlist re-validation)", () => {
  test("accepts a clean batch and returns typed matches", () => {
    const result = parseBatch([validMatch()]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.matches).toHaveLength(1);
      expect(result.matches[0].queueId).toBe(2400);
      expect(result.matches[0].participants).toHaveLength(10);
    }
  });

  test("rejects a PUUID anywhere in the graph", () => {
    const dirty = validMatch();
    (dirty.participants[0] as Record<string, unknown>).puuid = "leaked-puuid";
    expect(parseBatch([dirty])).toEqual({ ok: false, error: "identity field present" });
  });

  test("rejects Riot ID / summoner name / chat keys", () => {
    for (const key of ["riotId", "summonerName", "chat", "displayName", "accountId"]) {
      const dirty = validMatch({ [key]: "x" });
      expect(parseBatch([dirty]).ok, key).toBe(false);
    }
  });

  test("rejects non-2400 queues", () => {
    expect(parseBatch([validMatch({ queueId: 450 })])).toMatchObject({ ok: false });
  });

  test("rejects the wrong schema version", () => {
    expect(parseBatch([validMatch({ schemaVersion: 2 })])).toMatchObject({ ok: false });
  });

  test("rejects malformed participants", () => {
    const bad = validMatch();
    (bad.participants[0] as Record<string, unknown>).team = 999;
    expect(parseBatch([bad])).toMatchObject({ ok: false });
  });

  test("strips unknown non-identity fields by rebuilding from the allowlist", () => {
    const result = parseBatch([validMatch({ extra: "ignored", debugNote: 42 })]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect("extra" in result.matches[0]).toBe(false);
      expect("debugNote" in result.matches[0]).toBe(false);
    }
  });

  test("accepts contributor rounds and drops ambiguous selections", () => {
    const withRounds = validMatch({
      contributorRounds: [
        { round: 1, offeredAugmentSlugs: ["a", "b", "c"], selectedAugmentSlug: "b", offsetSeconds: 180, ocrConfidence: 0.9 },
        { round: 2, offeredAugmentSlugs: ["d", "e", "f"], offsetSeconds: 420, ocrConfidence: 0.4 },
      ],
    });
    const result = parseBatch([withRounds]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const rounds = result.matches[0].contributorRounds!;
      expect(rounds[0].selectedAugmentSlug).toBe("b");
      expect(rounds[1].selectedAugmentSlug).toBeUndefined();
    }
  });

  test("accepts a fifth contributor round (26.21 K/DA Headliner extra augment)", () => {
    const withFifth = validMatch({
      contributorRounds: [1, 2, 3, 4, 5].map((round) => ({
        round,
        offeredAugmentSlugs: ["a", "b", "c"],
        selectedAugmentSlug: "a",
        offsetSeconds: round * 120,
        ocrConfidence: 0.9,
      })),
    });
    const result = parseBatch([withFifth]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.matches[0].contributorRounds!.map((r) => r.round)).toEqual([1, 2, 3, 4, 5]);
    }
    const seventh = validMatch({
      contributorRounds: [{ round: 7, offeredAugmentSlugs: ["a", "b", "c"], offsetSeconds: 900, ocrConfidence: 0.9 }],
    });
    expect(parseBatch([seventh]).ok).toBe(false);
  });

  test("accepts a sixth contributor round (a second photocard reward screen)", () => {
    const withSixth = validMatch({
      contributorRounds: [1, 2, 3, 4, 5, 6].map((round) => ({
        round,
        offeredAugmentSlugs: ["a", "b", "c"],
        selectedAugmentSlug: "a",
        offsetSeconds: round * 120,
        ocrConfidence: 0.9,
      })),
    });
    const result = parseBatch([withSixth]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.matches[0].contributorRounds!.map((r) => r.round)).toEqual([1, 2, 3, 4, 5, 6]);
    }
  });

  test("rejects a game that could not have been played", () => {
    const nine = validMatch();
    nine.participants.pop();
    const lopsided = validMatch();
    lopsided.participants[5].team = 100;
    const nobodyWon = validMatch();
    nobodyWon.participants.forEach((p) => (p.won = false));
    const mixed = validMatch();
    mixed.participants[0].won = false;
    const sameSlot = validMatch();
    sameSlot.participants[1].slot = sameSlot.participants[0].slot;
    const absurd = validMatch();
    absurd.participants[0].stats.kills = 5000;
    const tooLong = validMatch({ durationSeconds: 3 * 3600 });
    for (const match of [nine, lopsided, nobodyWon, mixed, sameSlot, absurd, tooLong]) {
      expect(parseBatch([match]).ok).toBe(false);
    }
  });

  test("keeps the overlay's card order, one unread card, rerolls and the contributor's slot", () => {
    const withRounds = validMatch({
      contributorSlot: "s0",
      contributorRounds: [
        {
          round: 1,
          offeredAugmentSlugs: ["a", null, "c"],
          rerolledFrom: [["a", "b", "c"]],
          selectedAugmentSlug: "a",
          offsetSeconds: 180,
          ocrConfidence: 0.67,
        },
      ],
    });
    const result = parseBatch([withRounds]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.matches[0].contributorSlot).toBe("s0");
      expect(result.matches[0].contributorRounds![0]).toEqual({
        round: 1,
        offeredAugmentSlugs: ["a", null, "c"],
        rerolledFrom: [["a", "b", "c"]],
        selectedAugmentSlug: "a",
        offsetSeconds: 180,
        ocrConfidence: 0.67,
      });
    }
  });

  test("rejects rounds that do not fit the game", () => {
    const round = { round: 1, offeredAugmentSlugs: ["a", "b", "c"], offsetSeconds: 180, ocrConfidence: 0.9 };
    const bad = [
      { ...round, offeredAugmentSlugs: ["a", null, null] },
      { ...round, offeredAugmentSlugs: ["a", "b"] },
      { ...round, selectedAugmentSlug: "z" },
      { ...round, offsetSeconds: 99_999 },
      { ...round, ocrConfidence: 2 },
      { ...round, rerolledFrom: [["a", "b"]] },
    ];
    for (const entry of bad) {
      expect(parseBatch([validMatch({ contributorRounds: [entry] })]).ok, JSON.stringify(entry)).toBe(false);
    }
    expect(parseBatch([validMatch({ contributorRounds: [round, round] })]).ok).toBe(false);
    // A contributor slot must be one of the game's rows (member-games.test.ts
    // covers a slot sent without rounds).
    expect(parseBatch([validMatch({ contributorSlot: "nobody", contributorRounds: [round] })]).ok).toBe(false);
  });

  test("keeps each player's two summoner spells and drops a bad pair without losing the game", () => {
    const withSpells = (spellIds: unknown) => {
      const raw = validMatch();
      (raw.participants as Array<Record<string, unknown>>)[0].spellIds = spellIds;
      return raw;
    };
    const kept = parseBatch([withSpells([4, 32])]);
    expect(kept.ok).toBe(true);
    if (kept.ok) {
      expect(kept.matches[0].participants[0].spellIds).toEqual([4, 32]);
      expect("spellIds" in kept.matches[0].participants[1]).toBe(false);
    }
    for (const spellIds of [[4], [4, 32, 3], [4, "32"], [0, 4], [4, 1.5], "4,32", null]) {
      const result = parseBatch([withSpells(spellIds)]);
      expect(result.ok, JSON.stringify(spellIds)).toBe(true);
      if (result.ok) expect("spellIds" in result.matches[0].participants[0], JSON.stringify(spellIds)).toBe(false);
    }
  });

  test("keeps the level a screen was seen at and drops a bad one without losing the round", () => {
    const round = { round: 1, offeredAugmentSlugs: ["a", "b", "c"], offsetSeconds: 180, ocrConfidence: 0.9 };
    const kept = parseBatch([validMatch({ contributorSlot: "s0", contributorRounds: [{ ...round, champLevel: 3 }] })]);
    expect(kept.ok).toBe(true);
    if (kept.ok) expect(kept.matches[0].contributorRounds?.[0].champLevel).toBe(3);
    for (const champLevel of [0, 31, 2.5, "3", null]) {
      const result = parseBatch([validMatch({ contributorSlot: "s0", contributorRounds: [{ ...round, champLevel }] })]);
      expect(result.ok, JSON.stringify(champLevel)).toBe(true);
      if (result.ok) expect("champLevel" in result.matches[0].contributorRounds![0], JSON.stringify(champLevel)).toBe(false);
    }
  });

  test("keeps the stat panel readings and drops a bad one without losing the round or the game", () => {
    const round = { round: 1, offeredAugmentSlugs: ["a", "b", "c"], offsetSeconds: 180, ocrConfidence: 0.9 };
    const reading = {
      champLevel: 16,
      gameSeconds: 912,
      itemIds: [3031, 3036],
      runeIds: [8008, 5005],
      stats: { critChance: 1, critDamage: 230, attackDamage: 301.1235 },
    };
    const kept = parseBatch([
      validMatch({
        contributorSlot: "s0",
        contributorRounds: [{ ...round, liveStats: reading }],
        contributorFinalStats: { ...reading, gameSeconds: 1170, extra: "dropped" },
      }),
    ]);
    expect(kept.ok).toBe(true);
    if (kept.ok) {
      expect(kept.matches[0].contributorRounds?.[0].liveStats).toEqual(reading);
      expect(kept.matches[0].contributorFinalStats).toEqual({ ...reading, gameSeconds: 1170 });
    }
    const bad = [
      { ...reading, champLevel: 31 },
      { ...reading, gameSeconds: -1 },
      { ...reading, gameSeconds: 1180 + 601 },
      { ...reading, itemIds: [3031, "3036"] },
      { ...reading, itemIds: Array.from({ length: 9 }, () => 3031) },
      { ...reading, runeIds: [0] },
      { ...reading, stats: {} },
      { ...reading, stats: { critChance: "1" } },
      { ...reading, stats: { critChance: Number.NaN } },
      { ...reading, stats: { "crit chance": 1 } },
      { ...reading, stats: Object.fromEntries(Array.from({ length: 49 }, (_, i) => [`stat${i}`, 1])) },
      "reading",
      null,
    ];
    for (const liveStats of bad) {
      const result = parseBatch([
        validMatch({ contributorSlot: "s0", contributorRounds: [{ ...round, liveStats }], contributorFinalStats: liveStats }),
      ]);
      expect(result.ok, JSON.stringify(liveStats)).toBe(true);
      if (result.ok) {
        expect("liveStats" in result.matches[0].contributorRounds![0], JSON.stringify(liveStats)).toBe(false);
        expect("contributorFinalStats" in result.matches[0], JSON.stringify(liveStats)).toBe(false);
      }
    }
    // A last reading with no row of the uploader's to join is not kept.
    const unowned = parseBatch([validMatch({ contributorFinalStats: reading })]);
    expect(unowned.ok).toBe(true);
    if (unowned.ok) expect("contributorFinalStats" in unowned.matches[0]).toBe(false);
  });

  test("keeps a server code and drops a bad one without losing the game", () => {
    const kept = parseBatch([validMatch({ platformId: "TW2" })]);
    expect(kept.ok).toBe(true);
    if (kept.ok) expect(kept.matches[0].platformId).toBe("TW2");
    for (const platformId of ["tw2", "TW2 Garena", "X", 7, "", "ABCDEFG"]) {
      const result = parseBatch([validMatch({ platformId })]);
      expect(result.ok, JSON.stringify(platformId)).toBe(true);
      if (result.ok) expect("platformId" in result.matches[0], JSON.stringify(platformId)).toBe(false);
    }
  });

  test("keeps the play-style numbers when sent and still accepts uploads without them", () => {
    const sent = validMatch();
    const extras = {
      damageTaken: 31000,
      damageSelfMitigated: 22000,
      healsOnTeammates: 9000,
      damageShieldedOnTeammates: 4000,
      timeCcingOthers: 41,
      goldEarned: 15500,
      champLevel: 18,
      largestCriticalStrike: 4794,
      doubleKills: 4,
      tripleKills: 1,
      quadraKills: 0,
      pentaKills: 0,
      physicalDamageToChampions: 3027,
      magicDamageToChampions: 47284,
      trueDamageToChampions: 0,
    };
    sent.participants[0].stats = { ...sent.participants[0].stats, ...extras };
    const result = parseBatch([sent]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.matches[0].participants[0].stats).toEqual({
        kills: 1,
        deaths: 2,
        assists: 3,
        damageToChampions: 1000,
        ...extras,
      });
      // A row without them stays exactly as before: no invented zeros.
      expect(result.matches[0].participants[1].stats).toEqual({
        kills: 1,
        deaths: 2,
        assists: 3,
        damageToChampions: 1000,
      });
    }
  });

  test("rejects play-style numbers no real game produces", () => {
    const bad: Array<Record<string, unknown>> = [
      { damageTaken: -1 },
      { goldEarned: "15500" },
      { healsOnTeammates: 1.5 },
      { damageSelfMitigated: 50_000_000 },
      { champLevel: 0 },
      { champLevel: 31 },
      { timeCcingOthers: 100_000 },
      { largestCriticalStrike: -1 },
      { largestCriticalStrike: 5_000_000 },
      { pentaKills: -1 },
      { doubleKills: 2.5 },
      { quadraKills: 5_000 },
      { magicDamageToChampions: 50_000_000 },
      { trueDamageToChampions: "0" },
    ];
    for (const extra of bad) {
      const sent = validMatch();
      sent.participants[0].stats = { ...sent.participants[0].stats, ...extra } as typeof sent.participants[0]["stats"];
      expect(parseBatch([sent]).ok, JSON.stringify(extra)).toBe(false);
    }
  });

  test("keeps the grade each card showed, lined up with the cards", () => {
    const round = {
      round: 1,
      offeredAugmentSlugs: ["a", null, "c"],
      selectedAugmentSlug: "a",
      offsetSeconds: 180,
      ocrConfidence: 0.67,
      shownTiers: ["S+", null, "C"],
      tierVersion: "aramkit:26.22:2026-11-14",
    };
    const result = parseBatch([validMatch({ contributorSlot: "s0", contributorRounds: [round] })]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.matches[0].contributorRounds![0]).toMatchObject({
        shownTiers: ["S+", null, "C"],
        tierVersion: "aramkit:26.22:2026-11-14",
      });
    }
    const bad = [
      { ...round, shownTiers: ["S+", null] },
      { ...round, shownTiers: ["S+", null, "D"] },
      { ...round, shownTiers: ["S+", "A", "C"] }, // a grade on the card that was never read
      { ...round, tierVersion: "x".repeat(81) },
      { ...round, tierVersion: "bad version!" },
      { ...round, shownTiers: undefined }, // a version without the grades it names
    ];
    for (const entry of bad) {
      expect(parseBatch([validMatch({ contributorSlot: "s0", contributorRounds: [entry] })]).ok, JSON.stringify(entry)).toBe(false);
    }
  });

  test("rejects a gameHash that is not a lowercase sha256 hex digest", () => {
    const bad = [
      "x/../../../../other-bucket/a.png#",
      "../../x".padEnd(64, "0"),
      "abc12345def",
      GAME_HASH.toUpperCase(),
      GAME_HASH.slice(1),
      `${GAME_HASH}0`,
      `${GAME_HASH.slice(0, 63)}/`,
    ];
    for (const gameHash of bad) {
      expect(parseBatch([validMatch({ gameHash })]).ok, gameHash).toBe(false);
    }
    expect(parseBatch([validMatch({ gameHash: GAME_HASH })]).ok).toBe(true);
  });

  test("rejects empty and oversized batches", () => {
    expect(parseBatch([])).toMatchObject({ ok: false, error: "empty batch" });
    expect(parseBatch(Array.from({ length: 101 }, () => validMatch()))).toMatchObject({
      ok: false,
      error: "batch exceeds 100 matches",
    });
  });
});

describe("telemetry upload handler", () => {
  function deps(overrides: Partial<TelemetryDeps> = {}): TelemetryDeps {
    const stored: string[] = [];
    return {
      resolveDeviceToken: async (token) => (token === "good-token" ? { deviceId: "d1", userId: "u1" } : null),
      knownGameHashes: async () => new Set<string>(),
      putBatch: async (key) => {
        stored.push(key);
      },
      recordBatch: async () => {},
      registerDevice: async () => ({ deviceToken: "anonymous-token" }),
      gamesInLastDay: async () => 0,
      createDeviceCode: async () => ({ code: "WXYZ-1234", expiresInSeconds: 600 }),
      linkDevice: async () => ({ approved: true }),
      exchangeDeviceCode: async () => ({ status: "issued", deviceToken: "issued-token" }),
      getUserId: async () => "u1",
      ...overrides,
    };
  }

  // devices.overlay_version was written once, at registration, so the vitals
  // version table showed the version each install first opted in with. The
  // User-Agent cannot carry the real version (it is built from Cargo.toml's
  // fixed 0.3.0), so an upload names its app version in its own header.
  describe("device seen refresh", () => {
    function upload(headerVersion: string | null, extra: Record<string, string> = {}, overrides: Partial<TelemetryDeps> = {}) {
      const seen: [string, string | null][] = [];
      const headers: Record<string, string> = {
        authorization: "Bearer good-token",
        "x-mayhem-schema-version": "1",
        "user-agent": "wasfun-overlay/0.3.0",
        ...extra,
      };
      if (headerVersion !== null) headers["x-wasfun-overlay-version"] = headerVersion;
      const request = new Request("http://test.local", { method: "POST", headers, body: JSON.stringify([validMatch()]) });
      const response = handleTelemetryUpload(
        request,
        deps({ recordDeviceSeen: async (deviceId, version) => void seen.push([deviceId, version]), ...overrides }),
      );
      return { response, seen };
    }

    test("records the version the upload's version header names", async () => {
      const { response, seen } = upload("0.3.15");
      expect((await response).status).toBe(200);
      expect(seen).toEqual([["d1", "0.3.15"]]);
    });

    test("never takes the version from the user agent", async () => {
      const { response, seen } = upload(null, { "user-agent": "wasfun-overlay/0.3.15" });
      expect((await response).status).toBe(200);
      // seen is recorded, the version is not: an old overlay sends no header.
      expect(seen).toEqual([["d1", null]]);
    });

    test("records it even when every game in the batch is already known", async () => {
      const { response, seen } = upload("0.3.14", {}, { knownGameHashes: async (hashes) => new Set(hashes) });
      expect((await response).status).toBe(200);
      expect(seen).toEqual([["d1", "0.3.14"]]);
    });

    test("a malformed version header is dropped but the device is still marked seen", async () => {
      for (const value of ["", "<script>", "9".repeat(40), "0.3.15 extra"]) {
        const { response, seen } = upload(value);
        expect((await response).status).toBe(200);
        expect(seen, value).toEqual([["d1", null]]);
      }
    });

    test("a failed write never fails the upload", async () => {
      const { response } = upload("0.3.15", {}, {
        recordDeviceSeen: async () => {
          throw new Error("devices update failed");
        },
      });
      expect((await response).status).toBe(200);
    });

    test("records the edge country of the upload, never a guessed one", async () => {
      const countries: (string | null)[] = [];
      const run = (extra: Record<string, string>) =>
        upload("0.3.17", extra, { recordDeviceSeen: async (_id, _version, country) => void countries.push(country) }).response;
      expect((await run({ "cf-ipcountry": "TW" })).status).toBe(200);
      expect((await run({ "cf-ipcountry": "kr" })).status).toBe(200);
      const unknowns: Record<string, string>[] = [{ "cf-ipcountry": "XX" }, { "cf-ipcountry": "T1" }, { "cf-ipcountry": "TWN" }, {}];
      for (const unknown of unknowns) {
        expect((await run(unknown)).status).toBe(200);
      }
      expect(countries).toEqual(["TW", "KR", null, null, null, null]);
    });

    test("records the edge region as an ISO 3166-2 code under its country, never a guessed one", async () => {
      const regions: (string | null)[] = [];
      const run = (extra: Record<string, string>) =>
        upload("0.3.17", extra, { recordDeviceSeen: async (_id, _version, _country, place) => void regions.push(place?.region ?? null) }).response;
      expect((await run({ "cf-ipcountry": "TW", "cf-region-code": "TPE" })).status).toBe(200);
      expect((await run({ "cf-ipcountry": "US", "cf-region-code": "tx" })).status).toBe(200);
      const unknowns: Record<string, string>[] = [
        { "cf-ipcountry": "XX", "cf-region-code": "TX" },
        { "cf-region-code": "TX" },
        { "cf-ipcountry": "US", "cf-region-code": "TEXAS" },
        { "cf-ipcountry": "US", "cf-region-code": "<b>" },
        { "cf-ipcountry": "US" },
      ];
      for (const unknown of unknowns) expect((await run(unknown)).status).toBe(200);
      expect(regions).toEqual(["TW-TPE", "US-TX", null, null, null, null, null]);
    });

    test("a device that fails authentication is not recorded", async () => {
      const seen: unknown[] = [];
      const request = new Request("http://test.local", {
        method: "POST",
        headers: { authorization: "Bearer bad", "x-wasfun-overlay-version": "0.3.15" },
        body: JSON.stringify([validMatch()]),
      });
      const response = await handleTelemetryUpload(request, deps({ recordDeviceSeen: async (_id, version) => void seen.push(version) }));
      expect(response.status).toBe(401);
      expect(seen).toEqual([]);
    });
  });

  test("rejects uploads without a valid device token (401)", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer bad" },
      body: JSON.stringify([validMatch()]),
    });
    const response = await handleTelemetryUpload(request, deps());
    expect(response.status).toBe(401);
  });

  test("accepts a clean batch from a linked device and stores it", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer good-token", "x-mayhem-schema-version": "1" },
      body: JSON.stringify([validMatch()]),
    });
    const response = await handleTelemetryUpload(request, deps());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.accepted).toBe(1);
  });

  test("rejects an identity-leaking batch with 422", async () => {
    const dirty = validMatch();
    (dirty as Record<string, unknown>).summonerName = "someone";
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer good-token", "x-mayhem-schema-version": "1" },
      body: JSON.stringify([dirty]),
    });
    const response = await handleTelemetryUpload(request, deps());
    expect(response.status).toBe(422);
  });

  test("deduplicates already-seen game hashes idempotently", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer good-token", "x-mayhem-schema-version": "1" },
      body: JSON.stringify([validMatch({ gameHash: SEEN_HASH })]),
    });
    const response = await handleTelemetryUpload(
      request,
      deps({ knownGameHashes: async () => new Set([SEEN_HASH]) }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.accepted).toBe(0);
    expect(body.duplicates).toBe(1);
  });

  test("stores a batch under its device, not an account", async () => {
    const keys: string[] = [];
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer good-token" },
      body: JSON.stringify([validMatch()]),
    });
    await handleTelemetryUpload(request, deps({ putBatch: async (key) => void keys.push(key) }));
    expect(keys[0]).toMatch(/^batches\/d1\//);
  });

  test("builds the object key from server-generated text, never the client's hash", async () => {
    const keys: string[] = [];
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer good-token" },
      body: JSON.stringify([validMatch()]),
    });
    await handleTelemetryUpload(request, deps({ putBatch: async (key) => void keys.push(key) }));
    expect(keys[0]).toMatch(/^batches\/d1\/\d+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/);
    expect(keys[0]).not.toContain(GAME_HASH);
  });

  test("never stores a path-traversal gameHash (400, nothing written)", async () => {
    const keys: string[] = [];
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer good-token" },
      body: JSON.stringify([validMatch({ gameHash: "x/../../../../other-bucket/a.png#" })]),
    });
    const response = await handleTelemetryUpload(request, deps({ putBatch: async (key) => void keys.push(key) }));
    expect(response.status).toBe(400);
    expect(keys).toEqual([]);
  });

  test("answers 503 with Retry-After when the object store refuses, without recording the batch", async () => {
    const recorded: unknown[] = [];
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const request = new Request("http://test.local", {
        method: "POST",
        headers: { authorization: "Bearer good-token" },
        body: JSON.stringify([validMatch()]),
      });
      const response = await handleTelemetryUpload(
        request,
        deps({
          putBatch: async () => {
            throw new Error("R2 put failed: 403 <Error>secret-looking body</Error>");
          },
          recordBatch: async (meta) => void recorded.push(meta),
        }),
      );
      expect(response.status).toBe(503);
      expect(response.headers.get("Retry-After")).toBe("3600");
      expect(await response.json()).toEqual({ error: "storage-unavailable" });
      expect(recorded).toEqual([]);
      // One concise line: no stack, none of the store's response body.
      expect(log).toHaveBeenCalledTimes(1);
      expect(log.mock.calls[0]).toHaveLength(1);
      expect(String(log.mock.calls[0][0])).toContain("403");
      expect(String(log.mock.calls[0][0])).not.toContain("secret-looking");
    } finally {
      log.mockRestore();
    }
  });

  test.each([
    ["dedupe", { knownGameHashes: async () => { throw new Error("ingested_games read failed: timeout"); } }],
    ["daily cap", { gamesInLastDay: async () => { throw new Error("telemetry_batches read failed: timeout"); } }],
  ] as const)("answers 503 and stores nothing when the %s lookup fails", async (_name, failing) => {
    // A failed read is neither "nothing seen" nor "no games today".
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const puts: string[] = [];
    try {
      const anonymous = { resolveDeviceToken: async () => ({ deviceId: "d1", userId: null }) };
      const request = new Request("http://test.local", {
        method: "POST",
        headers: { authorization: "Bearer good-token" },
        body: JSON.stringify([validMatch()]),
      });
      const response = await handleTelemetryUpload(
        request,
        deps({ ...anonymous, ...failing, putBatch: async (key) => { puts.push(key); } }),
      );
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: "storage-unavailable" });
      expect(puts).toEqual([]);
    } finally {
      log.mockRestore();
    }
  });

  test("answers 503 when the receipt is not saved, so the overlay keeps the batch", async () => {
    // Stored in R2 but without a receipt, a batch is never processed: an
    // "accepted" answer would make the overlay delete its only other copy.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const request = new Request("http://test.local", {
        method: "POST",
        headers: { authorization: "Bearer good-token" },
        body: JSON.stringify([validMatch()]),
      });
      const response = await handleTelemetryUpload(
        request,
        deps({
          recordBatch: async () => {
            throw new Error("telemetry_batches insert failed: timeout");
          },
        }),
      );
      expect(response.status).toBe(503);
      expect(response.headers.get("Retry-After")).toBe("3600");
      expect(await response.json()).toEqual({ error: "storage-unavailable" });
      expect(log).toHaveBeenCalledTimes(1);
    } finally {
      log.mockRestore();
    }
  });

  test("a device lookup that failed is 503, not an invalid token", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer good-token" },
      body: JSON.stringify([validMatch()]),
    });
    const response = await handleTelemetryUpload(request, deps({ resolveDeviceToken: async () => "lookup-failed" }));
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBeTruthy();
    expect(await response.json()).toEqual({ error: "lookup-failed" });
  });

  test("holds an anonymous install to its daily game limit", async () => {
    const anonymous = (gamesInLastDay: number) =>
      deps({
        resolveDeviceToken: async () => ({ deviceId: "anon-1", userId: null }),
        gamesInLastDay: async () => gamesInLastDay,
      });
    const upload = (token = "anonymous-token") =>
      new Request("http://test.local", {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify([validMatch()]),
      });
    expect((await handleTelemetryUpload(upload(), anonymous(ANONYMOUS_DAILY_GAMES - 1))).status).toBe(200);
    expect((await handleTelemetryUpload(upload(), anonymous(ANONYMOUS_DAILY_GAMES))).status).toBe(429);
    // A linked device (the TW crawler's alt) is not held to it.
    const linked = deps({ gamesInLastDay: async () => 10_000 });
    expect((await handleTelemetryUpload(upload("good-token"), linked)).status).toBe(200);
  });

  test("an anonymous install may send the overlay's three daily limits together", () => {
    const collector = readFileSync(path.join(process.cwd(), "overlay", "src-tauri", "src", "collector.rs"), "utf-8");
    const limit = (name: string) => Number(new RegExp(`pub const ${name}: u16 = (\\d+);`).exec(collector)?.[1]);
    expect(limit("DAILY_EXPORT_LIMIT") + limit("TEAMMATE_DAILY_LIMIT") + limit("WIDE_DAILY_LIMIT")).toBe(ANONYMOUS_DAILY_GAMES);
  });

  test("rejects an oversized body (413)", async () => {
    const huge = "x".repeat(5_000_001);
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer good-token", "content-length": String(huge.length) },
      body: huge,
    });
    const response = await handleTelemetryUpload(request, deps());
    expect(response.status).toBe(413);
  });

  test("streams uploads through the byte cap instead of using unbounded request.text()", async () => {
    const payload = JSON.stringify([validMatch()]);
    const request = {
      headers: new Headers({ authorization: "Bearer good-token" }),
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(payload));
          controller.close();
        },
      }),
      text: async () => {
        throw new Error("unbounded text read");
      },
    } as unknown as Request;

    const response = await handleTelemetryUpload(request, deps());
    expect(response.status).toBe(200);
  });

  // The overlay's upload queue (overlay/src-tauri/src/upload_queue.rs) sends
  // a gzip body with Content-Encoding: gzip and a {schemaVersion, matches}
  // envelope; every such upload used to fail JSON.parse with a 400.
  test("accepts the overlay's gzip envelope batch", async () => {
    const envelope = JSON.stringify({ schemaVersion: 1, matches: [validMatch()] });
    const request = new Request("http://test.local", {
      method: "POST",
      headers: {
        authorization: "Bearer good-token",
        "content-encoding": "gzip",
        "x-mayhem-schema-version": "1",
      },
      body: gzipSync(envelope),
    });
    const response = await handleTelemetryUpload(request, deps());
    expect(response.status).toBe(200);
    expect((await response.json()).accepted).toBe(1);
  });

  test("caps the decompressed size of a gzip upload (413)", async () => {
    const bomb = gzipSync(" ".repeat(5_000_001));
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer good-token", "content-encoding": "gzip" },
      body: bomb,
    });
    const response = await handleTelemetryUpload(request, deps());
    expect(response.status).toBe(413);
  });

  test("rejects a corrupt gzip body (400)", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer good-token", "content-encoding": "gzip" },
      body: "not gzip at all",
    });
    const response = await handleTelemetryUpload(request, deps());
    expect(response.status).toBe(400);
  });

  // scripts/lcu_crawler.py builds this file from an LCU-shaped game
  // (scripts/test_lcu_crawler.py pins it), so the crawler and the server agree.
  test("accepts the LCU crawler's export", async () => {
    const exported = JSON.parse(
      readFileSync(path.join(process.cwd(), "scripts/fixtures/lcu/expected-export.json"), "utf8"),
    );
    // The fixture pins every slot to one letter so the crawler's test is repeatable;
    // the crawler really draws a random slot per player, and the server wants ten different ones.
    exported.participants.forEach((player: { slot: string }, index: number) => {
      player.slot = `crawler-slot-${index}`;
    });
    const parsed = parseBatch([exported]);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.matches[0].platformId).toBe("TW2");
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer good-token", "content-encoding": "gzip" },
      body: gzipSync(JSON.stringify({ schemaVersion: 1, matches: [exported] })),
    });
    const response = await handleTelemetryUpload(request, deps());
    expect((await response.json()).accepted).toBe(1);
  });

  test("rejects an envelope with an unknown schema version", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      headers: { authorization: "Bearer good-token" },
      body: JSON.stringify({ schemaVersion: 2, matches: [validMatch()] }),
    });
    const response = await handleTelemetryUpload(request, deps());
    expect(response.status).toBe(400);
  });
});

describe("device code + link handlers", () => {
  beforeEach(() => resetRateLimits());

  function deps(overrides: Partial<TelemetryDeps> = {}): TelemetryDeps {
    return {
      resolveDeviceToken: async () => null,
      knownGameHashes: async () => new Set(),
      putBatch: async () => {},
      recordBatch: async () => {},
      registerDevice: async () => ({ deviceToken: "anonymous-token" }),
      gamesInLastDay: async () => 0,
      createDeviceCode: async () => ({ code: "WXYZ-1234", expiresInSeconds: 600 }),
      linkDevice: async (code) => (code === "WXYZ-1234" ? { approved: true } : null),
      exchangeDeviceCode: async (code) =>
        code === "WXYZ-1234" ? { status: "issued", deviceToken: "issued-token" } : null,
      getUserId: async () => "u1",
      ...overrides,
    };
  }

  test("device/register mints an anonymous key without sign-in", async () => {
    const seen: unknown[] = [];
    const register = (body: unknown) =>
      handleDeviceRegister(
        new Request("http://test.local", { method: "POST", body: JSON.stringify(body) }),
        deps({
          getUserId: async () => null,
          registerDevice: async (input) => {
            seen.push(input);
            return { deviceToken: "anonymous-token" };
          },
        }),
      );
    const ok = await register({ platform: "windows", overlayVersion: "0.3.0", consentVersion: 1 });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ deviceToken: "anonymous-token" });
    expect(seen).toEqual([{ platform: "windows", overlayVersion: "0.3.0", consentVersion: 1, country: null, place: null }]);
    for (const bad of [
      { platform: "linux", overlayVersion: "0.3.0", consentVersion: 1 },
      { platform: "windows", overlayVersion: "<script>", consentVersion: 1 },
      { platform: "windows", overlayVersion: "0.3.0", consentVersion: 0 },
      { platform: "windows", overlayVersion: "0.3.0" },
    ]) {
      expect((await register(bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(seen).toHaveLength(1);
  });

  test("device/register keeps the country Cloudflare reports, so an install that never uploads still has one", async () => {
    const seen: unknown[] = [];
    const response = await handleDeviceRegister(
      new Request("http://test.local", {
        method: "POST",
        headers: { "cf-ipcountry": "CN", "cf-region-code": "GD", "cf-iplatitude": "23.13", "cf-iplongitude": "113.26" },
        body: JSON.stringify({ platform: "windows", overlayVersion: "0.3.20", consentVersion: 4 }),
      }),
      deps({
        registerDevice: async (input) => {
          seen.push(input);
          return { deviceToken: "anonymous-token" };
        },
      }),
    );
    expect(response.status).toBe(200);
    expect(seen).toEqual([
      {
        platform: "windows",
        overlayVersion: "0.3.20",
        consentVersion: 4,
        country: "CN",
        place: { region: "CN-GD", city: null, lat: 23.1, lon: 113.3 },
      },
    ]);
  });

  test("a device code typed without its hyphen or in lower case still links", () => {
    for (const typed of ["WXYZ-1234", "wxyz1234", "WXYZ 1234", " wxyz-1234 "]) expect(normalizeDeviceCode(typed)).toBe("WXYZ-1234");
    expect(normalizeDeviceCode("short")).toBe("short");
  });

  test("the open device routes are rate-limited per address", async () => {
    const register = (ip: string) =>
      handleDeviceRegister(
        new Request("http://test.local", {
          method: "POST",
          headers: { "x-real-ip": ip },
          body: JSON.stringify({ platform: "windows", overlayVersion: "0.3.0", consentVersion: 1 }),
        }),
        deps(),
      );
    for (let i = 0; i < 5; i += 1) expect((await register("203.0.113.7")).status).toBe(200);
    const blocked = await register("203.0.113.7");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
    expect((await register("203.0.113.8")).status).toBe(200);

    const code = (ip: string) =>
      handleDeviceCode(new Request("http://test.local", { method: "POST", headers: { "x-real-ip": ip }, body: JSON.stringify({ platform: "macos" }) }), deps());
    for (let i = 0; i < 10; i += 1) expect((await code("198.51.100.1")).status).toBe(200);
    expect((await code("198.51.100.1")).status).toBe(429);
  });

  test("the open device routes refuse an oversized body (413), declared or chunked", async () => {
    const huge = JSON.stringify({ platform: "macos", pad: "x".repeat(20_000) });
    const chunked = (text: string) =>
      new Request("http://test.local", {
        method: "POST",
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(text));
            controller.close();
          },
        }),
        // @ts-expect-error duplex is required by Node for streamed request bodies
        duplex: "half",
      });
    const declared = new Request("http://test.local", {
      method: "POST",
      headers: { "content-length": String(huge.length) },
      body: huge,
    });
    expect((await handleDeviceCode(declared, deps())).status).toBe(413);
    expect((await handleDeviceCode(chunked(huge), deps())).status).toBe(413);
    expect((await handleDeviceRegister(chunked(huge), deps())).status).toBe(413);
    expect((await handleDeviceExchange(chunked(huge), deps())).status).toBe(413);
    expect((await handleDeviceLink(chunked(huge), deps())).status).toBe(413);
  });

  test("device/link and device/token cap guesses at about ten per ten minutes", async () => {
    const guess = (route: typeof handleDeviceLink, ip: string, getUserId: () => Promise<string | null>) =>
      route(
        new Request("http://test.local", {
          method: "POST",
          headers: { "x-real-ip": ip },
          body: JSON.stringify({ code: "NOPE-0000" }),
        }),
        deps({ getUserId }),
      );
    // Signed in: keyed by user, whatever address it comes from.
    for (let i = 0; i < 10; i += 1) expect((await guess(handleDeviceLink, `203.0.113.${i}`, async () => "u1")).status).toBe(400);
    const blocked = await guess(handleDeviceLink, "203.0.113.99", async () => "u1");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
    expect((await guess(handleDeviceLink, "203.0.113.99", async () => "u2")).status).toBe(400);
    // The desktop poll has no account: keyed by address (and polls often, so its budget is wider).
    let status = 0;
    for (let i = 0; i < 120; i += 1) status = (await guess(handleDeviceExchange, "198.51.100.1", async () => null)).status;
    expect(status).toBe(400);
    expect((await guess(handleDeviceExchange, "198.51.100.1", async () => null)).status).toBe(429);
    expect((await guess(handleDeviceExchange, "198.51.100.2", async () => null)).status).toBe(400);
  });

  test("device/code issues a short-lived code without auth", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      body: JSON.stringify({ platform: "macos" }),
    });
    const response = await handleDeviceCode(request, deps());
    expect(response.status).toBe(200);
    expect((await response.json()).code).toBe("WXYZ-1234");
  });

  test("device/link requires a signed-in user", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      body: JSON.stringify({ code: "WXYZ-1234" }),
    });
    const response = await handleDeviceLink(request, deps({ getUserId: async () => null }));
    expect(response.status).toBe(401);
  });

  test("device/link approves a valid code without ever returning the device token", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      body: JSON.stringify({ code: "WXYZ-1234" }),
    });
    const response = await handleDeviceLink(request, deps());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ approved: true });
    expect("deviceToken" in body).toBe(false);
  });

  test("device/link rejects an unknown code", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      body: JSON.stringify({ code: "NOPE-0000" }),
    });
    const response = await handleDeviceLink(request, deps());
    expect(response.status).toBe(400);
  });

  test("device/token requires no auth and reports pending before approval", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      body: JSON.stringify({ code: "WXYZ-1234" }),
    });
    const response = await handleDeviceExchange(
      request,
      deps({ exchangeDeviceCode: async () => ({ status: "pending" }) }),
    );
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: "pending" });
  });

  test("device/token returns the token exactly once the code is approved", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      body: JSON.stringify({ code: "WXYZ-1234" }),
    });
    const response = await handleDeviceExchange(request, deps());
    expect(response.status).toBe(200);
    expect((await response.json()).deviceToken).toBe("issued-token");
  });

  test("device/token rejects an unknown or expired code", async () => {
    const request = new Request("http://test.local", {
      method: "POST",
      body: JSON.stringify({ code: "NOPE-0000" }),
    });
    const response = await handleDeviceExchange(request, deps());
    expect(response.status).toBe(400);
  });
});

describe("telemetry dependency wiring", () => {
  test("the seen refresh always stamps last-seen and writes the version only when one is given", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/api/telemetry-deps.ts"), "utf-8");
    const block = source.slice(source.indexOf("recordDeviceSeen"));
    expect(block).toMatch(/\.from\("devices"\)[\s\S]*?\.update\(/);
    expect(block).toMatch(/last_seen_at: /);
    expect(block).toMatch(/if \(overlayVersion\) update\.overlay_version = overlayVersion/);
    expect(block).toMatch(/\.eq\("id", deviceId\)/);
  });

  test("the country is written apart from last-seen, only when known, so a missing column never stops last-seen", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/api/telemetry-deps.ts"), "utf-8");
    const block = source.slice(source.indexOf("recordDeviceSeen"), source.indexOf("gamesInLastDay"));
    expect(block).toMatch(/if \(country\)[\s\S]*?\.update\(\{ country, region_code: place\?\.region \?\? null, city: place\?\.city \?\? null, lat: place\?\.lat \?\? null, lon: place\?\.lon \?\? null \}\)/);
    expect(block.indexOf("last_seen_at")).toBeLessThan(block.indexOf("update({ country, region_code: place?.region"));
  });

  test("the city and its position are read from the edge, rounded to a tenth of a degree, and never guessed", () => {
    const place = (h: Record<string, string>) => placeFromHeaders(new Headers(h));
    expect(place({ "cf-ipcountry": "TW", "cf-region-code": "TPE", "cf-ipcity": "Taipei", "cf-iplatitude": "25.04776", "cf-iplongitude": "121.53185" }))
      .toEqual({ region: "TW-TPE", city: "Taipei", lat: 25, lon: 121.5 });
    // Cloudflare sends UTF-8 bytes; the Headers API hands them over as Latin-1.
    expect(place({ "cf-ipcountry": "TR", "cf-ipcity": Buffer.from("İstanbul", "utf8").toString("latin1") })?.city).toBe("İstanbul");
    expect(place({ "cf-ipcountry": "US", "cf-ipcity": "<script>", "cf-iplatitude": "91", "cf-iplongitude": "abc" }))
      .toEqual({ region: null, city: null, lat: null, lon: null });
    expect(place({ "cf-ipcity": "Taipei", "cf-iplatitude": "25" })).toBeNull();
    expect(place({ "cf-ipcountry": "US", "cf-iplatitude": "25.1" })).toEqual({ region: null, city: null, lat: null, lon: null });
  });

  test("the region is written with the country, only when known", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/api/telemetry-deps.ts"), "utf-8");
    const block = source.slice(source.indexOf("recordDeviceSeen"), source.indexOf("gamesInLastDay"));
    expect(block).toMatch(/if \(country\)[\s\S]*?\.update\(\{ country, region_code: place\?\.region \?\? null, city: place\?\.city \?\? null, lat: place\?\.lat \?\? null, lon: place\?\.lon \?\? null \}\)/);
  });

  test("a migration adds the city and a rounded position", () => {
    const dir = path.join(process.cwd(), "supabase/migrations");
    const sql = readdirSync(dir).map((f) => readFileSync(path.join(dir, f), "utf-8")).join("\n");
    expect(sql).toMatch(/add column if not exists city text/);
    expect(sql).toMatch(/add column if not exists lat numeric\(4,1\)/);
    expect(sql).toMatch(/add column if not exists lon numeric\(4,1\)/);
  });

  test("a migration adds devices.region_code as an ISO 3166-2 code", () => {
    const dir = path.join(process.cwd(), "supabase/migrations");
    const sql = readdirSync(dir).map((f) => readFileSync(path.join(dir, f), "utf-8")).join("\n");
    expect(sql).toMatch(/alter table public\.devices[\s\S]*?add column if not exists region_code text[\s\S]*?\^\[A-Z\]\{2\}-\[A-Z0-9\]\{1,3\}\$/);
  });

  test("a migration adds devices.country as a two-letter code", () => {
    const dir = path.join(process.cwd(), "supabase/migrations");
    const sql = readdirSync(dir).map((f) => readFileSync(path.join(dir, f), "utf-8")).join("\n");
    expect(sql).toMatch(/alter table public\.devices[\s\S]*?add column if not exists country text[\s\S]*?\^\[A-Z\]\{2\}\$/);
  });

  test("the overlay sends its app version in the header the server reads, not through the user agent", () => {
    const queue = readFileSync(path.join(process.cwd(), "overlay/src-tauri/src/upload_queue.rs"), "utf-8");
    const collector = readFileSync(path.join(process.cwd(), "overlay/src-tauri/src/collector.rs"), "utf-8");
    const server = readFileSync(path.join(process.cwd(), "src/lib/api/telemetry.ts"), "utf-8");
    expect(queue).toContain('OVERLAY_VERSION_HEADER: &str = "x-wasfun-overlay-version"');
    expect(server).toContain('OVERLAY_VERSION_HEADER = "x-wasfun-overlay-version"');
    expect(queue).toMatch(/\.header\(OVERLAY_VERSION_HEADER, app_version\)/);
    expect(collector).toMatch(/\.upload_due\(&endpoint, &token, &state\.app_version,/);
  });

  test("device code claims are conditional and clean up lost races", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/lib/api/telemetry-deps.ts"),
      "utf-8",
    );

    expect(source).toMatch(
      /\.update\(\{ status: "claimed"[\s\S]*?\.eq\("id", codeRow\.id\)[\s\S]*?\.eq\("status", "pending"\)/,
    );
    expect(source).toMatch(
      /\.from\("devices"\)[\s\S]*?\.delete\(\)[\s\S]*?\.eq\("id", device\.id\)/,
    );
  });

  test("device token exchange claims the pending token exactly once", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/lib/api/telemetry-deps.ts"),
      "utf-8",
    );

    // The exchange is a delete-and-return, gated on the token still being
    // present — two concurrent polls can never both receive the plaintext.
    expect(source).toMatch(
      /exchangeDeviceCode[\s\S]*?\.delete\(\)[\s\S]*?\.eq\("id", codeRow\.id\)[\s\S]*?\.not\("pending_device_token", "is", null\)/,
    );
  });

  test("device code claim re-checks expiry inside the UPDATE predicate, not just at read time", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/lib/api/telemetry-deps.ts"),
      "utf-8",
    );

    // A code expiring in the gap between the initial SELECT and this UPDATE
    // must fail to claim -- the expiry check has to live in the same
    // conditional UPDATE as the status check, not only in the earlier read.
    expect(source).toMatch(
      /\.update\(\{ status: "claimed"[\s\S]*?\.eq\("id", codeRow\.id\)[\s\S]*?\.eq\("status", "pending"\)[\s\S]*?\.gt\("expires_at", new Date\(\)\.toISOString\(\)\)/,
    );
  });

  test("device token exchange re-checks expiry inside the DELETE predicate, not just at read time", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/lib/api/telemetry-deps.ts"),
      "utf-8",
    );

    // Same boundary: a code expiring between the SELECT and this DELETE must
    // not hand back its token.
    expect(source).toMatch(
      /exchangeDeviceCode[\s\S]*?\.delete\(\)[\s\S]*?\.eq\("id", codeRow\.id\)[\s\S]*?\.not\("pending_device_token", "is", null\)[\s\S]*?\.gt\("expires_at", new Date\(\)\.toISOString\(\)\)/,
    );
  });
});
