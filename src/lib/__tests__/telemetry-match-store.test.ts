import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import type { SafeMatchExport } from "../contracts/telemetry";
import { DRAIN_RETRY_AFTER_MS, drainStoredBatches, telemetryDrainEnabled, type DrainDeps } from "../telemetry/drain";
import { toStoreRows, type StoreRows } from "../telemetry/store-rows";

const GAME_HASH = "ab12cd34".repeat(8);
const BATCH_ID = "0b0b0b0b-0000-4000-8000-000000000001";

function match(overrides: Partial<SafeMatchExport> = {}): SafeMatchExport {
  return {
    schemaVersion: 1,
    gameHash: GAME_HASH,
    patch: "26.22",
    queueId: 2400,
    durationSeconds: 1180,
    collectedAt: "2026-11-10T12:00:00Z",
    source: "owned-history",
    participants: Array.from({ length: 10 }, (_, i) => ({
      slot: `s${i}`,
      team: (i < 5 ? 100 : 200) as 100 | 200,
      championSlug: i === 0 ? "rumble" : "brand",
      augmentSlugs: ["bees"],
      itemIds: ["3020"],
      won: i < 5,
      stats: { kills: 1, deaths: 2, assists: 3, damageToChampions: 1000 },
    })),
    ...overrides,
  };
}

describe("toStoreRows", () => {
  test("names the server column only when the upload sent a server code", () => {
    expect(toStoreRows([match({ platformId: "NA1" })], BATCH_ID).matches[0].platform_id).toBe("NA1");
    expect("platform_id" in toStoreRows([match()], BATCH_ID).matches[0]).toBe(false);
  });

  test("names the spell and screen-level columns only when the upload sent them", () => {
    const sent = match({
      contributorSlot: "s0",
      contributorRounds: [{ round: 1, offeredAugmentSlugs: ["a", "b", "c"], offsetSeconds: 90, ocrConfidence: 1, champLevel: 3 }],
    });
    sent.participants[0].spellIds = [4, 32];
    const rows = toStoreRows([sent], BATCH_ID);
    expect(rows.participants[0].summoner_spell_ids).toEqual([4, 32]);
    expect("summoner_spell_ids" in rows.participants[1]).toBe(false);
    expect(rows.rounds[0].champ_level).toBe(3);
    const old = toStoreRows([match({ contributorSlot: "s0", contributorRounds: [{ round: 1, offeredAugmentSlugs: ["a", "b", "c"], offsetSeconds: 90, ocrConfidence: 1 }] })], BATCH_ID);
    expect("champ_level" in old.rounds[0]).toBe(false);
  });

  test("one match row and ten participant rows, tied to the batch", () => {
    const rows = toStoreRows([match()], BATCH_ID);
    expect(rows.matches).toEqual([
      {
        game_hash: GAME_HASH,
        batch_id: BATCH_ID,
        patch: "26.22",
        duration_seconds: 1180,
        source: "owned-history",
        collected_at: "2026-11-10T12:00:00.000Z",
        contributor_slot: null,
      },
    ]);
    expect(rows.participants).toHaveLength(10);
    expect(rows.participants[0]).toEqual({
      game_hash: GAME_HASH,
      slot: "s0",
      team: 100,
      champion_slug: "rumble",
      augment_slugs: ["bees"],
      item_ids: ["3020"],
      won: true,
      kills: 1,
      deaths: 2,
      assists: 3,
      damage_to_champions: 1000,
      // An overlay older than 0.3.8 sends none of the play-style numbers.
      damage_taken: null,
      damage_self_mitigated: null,
      heals_on_teammates: null,
      damage_shielded_on_teammates: null,
      time_ccing_others: null,
      gold_earned: null,
      champ_level: null,
    });
    expect(rows.rounds).toEqual([]);
  });

  test("keeps the play-style numbers a newer overlay sends", () => {
    const sent = match();
    sent.participants[0].stats = {
      ...sent.participants[0].stats,
      damageTaken: 31000,
      damageSelfMitigated: 22000,
      healsOnTeammates: 9000,
      damageShieldedOnTeammates: 4000,
      timeCcingOthers: 41,
      goldEarned: 15500,
      champLevel: 18,
    };
    expect(toStoreRows([sent], BATCH_ID).participants[0]).toMatchObject({
      damage_taken: 31000,
      damage_self_mitigated: 22000,
      heals_on_teammates: 9000,
      damage_shielded_on_teammates: 4000,
      time_ccing_others: 41,
      gold_earned: 15500,
      champ_level: 18,
    });
  });

  test("keeps the largest critical strike, and leaves its column out when no row sent it", () => {
    const sent = match();
    sent.participants[0].stats = { ...sent.participants[0].stats, largestCriticalStrike: 4794 };
    const rows = toStoreRows([sent], BATCH_ID).participants;
    expect(rows[0]).toMatchObject({ largest_critical_strike: 4794 });
    // Older overlays never send it: those rows must not name the column, so a
    // database without the 20261128 migration still takes their uploads.
    expect(rows[1]).not.toHaveProperty("largest_critical_strike");
    expect(toStoreRows([match()], BATCH_ID).participants[0]).not.toHaveProperty("largest_critical_strike");
  });

  test("keeps multikills and the damage split, and leaves their columns out when no row sent them", () => {
    const sent = match();
    const extras = {
      doubleKills: 4,
      tripleKills: 1,
      quadraKills: 0,
      pentaKills: 0,
      physicalDamageToChampions: 3027,
      magicDamageToChampions: 47284,
      trueDamageToChampions: 0,
    };
    sent.participants[0].stats = { ...sent.participants[0].stats, ...extras };
    const rows = toStoreRows([sent], BATCH_ID).participants;
    expect(rows[0]).toMatchObject({
      double_kills: 4,
      triple_kills: 1,
      quadra_kills: 0,
      penta_kills: 0,
      physical_damage_to_champions: 3027,
      magic_damage_to_champions: 47284,
      true_damage_to_champions: 0,
    });
    // Older overlays never send them: those rows must not name the columns, so
    // a database without the 20261130 migration still takes their uploads.
    for (const column of [
      "double_kills",
      "triple_kills",
      "quadra_kills",
      "penta_kills",
      "physical_damage_to_champions",
      "magic_damage_to_champions",
      "true_damage_to_champions",
    ]) {
      expect(rows[1]).not.toHaveProperty(column);
    }
  });

  test("keeps the grade each card showed and which grade table it came from", () => {
    const rows = toStoreRows(
      [
        match({
          contributorSlot: "s0",
          contributorRounds: [
            {
              round: 1,
              offeredAugmentSlugs: ["bees", null, "rise"],
              selectedAugmentSlug: "bees",
              offsetSeconds: 12,
              ocrConfidence: 0.67,
              shownTiers: ["S+", null, "B"],
              tierVersion: "aramkit:26.22:2026-11-14",
            },
          ],
        }),
      ],
      BATCH_ID,
    );
    expect(rows.rounds[0]).toMatchObject({
      shown_tiers: ["S+", "", "B"],
      tier_version: "aramkit:26.22:2026-11-14",
    });
  });

  test("keeps every augment screen, with rerolls and the unread card", () => {
    const rows = toStoreRows(
      [
        match({
          contributorSlot: "s0",
          contributorRounds: [
            {
              round: 1,
              offeredAugmentSlugs: ["bees", null, "rise"],
              rerolledFrom: [["a", "b", "c"]],
              selectedAugmentSlug: "bees",
              offsetSeconds: 12,
              ocrConfidence: 0.91,
            },
            { round: 2, offeredAugmentSlugs: ["x", "y", "z"], offsetSeconds: 300, ocrConfidence: 0.4 },
          ],
        }),
      ],
      BATCH_ID,
    );
    expect(rows.matches[0].contributor_slot).toBe("s0");
    expect(rows.rounds).toEqual([
      {
        game_hash: GAME_HASH,
        round: 1,
        offered_augment_slugs: ["bees", "", "rise"],
        rerolled_from: [["a", "b", "c"]],
        selected_augment_slug: "bees",
        offset_seconds: 12,
        ocr_confidence: 0.91,
        shown_tiers: null,
        tier_version: null,
      },
      {
        game_hash: GAME_HASH,
        round: 2,
        offered_augment_slugs: ["x", "y", "z"],
        rerolled_from: [],
        selected_augment_slug: null,
        offset_seconds: 300,
        ocr_confidence: 0.4,
        shown_tiers: null,
        tier_version: null,
      },
    ]);
  });

  test("a time the database cannot read is stored as unknown, not refused", () => {
    expect(toStoreRows([match({ collectedAt: "yesterday" })], BATCH_ID).matches[0].collected_at).toBeNull();
  });
});

function deps(overrides: Partial<DrainDeps> = {}): DrainDeps & { stored: StoreRows[]; marks: Array<[string, string]> } {
  const stored: StoreRows[] = [];
  const marks: Array<[string, string]> = [];
  return {
    stored,
    marks,
    listStoredBatches: vi.fn(async () => [{ id: BATCH_ID, r2Key: "batches/d/1.json", createdAt: "2026-12-01T00:00:00Z" }]),
    readBatch: vi.fn(async () => JSON.stringify([match()])),
    storeRows: vi.fn(async (rows: StoreRows) => {
      stored.push(rows);
    }),
    markBatch: vi.fn(async (id: string, status: string) => {
      marks.push([id, status]);
    }),
    ...overrides,
  };
}

describe("telemetryDrainEnabled", () => {
  test("is off unless WASFUN_TELEMETRY_DRAIN is exactly 1", () => {
    expect(telemetryDrainEnabled({})).toBe(false);
    expect(telemetryDrainEnabled({ WASFUN_TELEMETRY_DRAIN: "" })).toBe(false);
    expect(telemetryDrainEnabled({ WASFUN_TELEMETRY_DRAIN: "0" })).toBe(false);
    expect(telemetryDrainEnabled({ WASFUN_TELEMETRY_DRAIN: "true" })).toBe(false);
    expect(telemetryDrainEnabled({ WASFUN_TELEMETRY_DRAIN: "1" })).toBe(true);
  });
});

describe("drainStoredBatches", () => {
  test("a stored batch becomes rows and is marked processed", async () => {
    const d = deps();
    expect(await drainStoredBatches(d)).toEqual({ processed: 1, quarantined: 0, failed: 0 });
    expect(d.stored[0].matches[0].game_hash).toBe(GAME_HASH);
    expect(d.stored[0].participants).toHaveLength(10);
    expect(d.marks).toEqual([[BATCH_ID, "processed"]]);
  });

  test("a batch whose file is gone or unreadable is set aside, never retried forever", async () => {
    for (const body of [null, "not json", JSON.stringify([{ nope: true }])]) {
      const d = deps({ readBatch: vi.fn(async () => body) });
      expect(await drainStoredBatches(d)).toEqual({ processed: 0, quarantined: 1, failed: 0 });
      expect(d.stored).toEqual([]);
      expect(d.marks).toEqual([[BATCH_ID, "quarantined"]]);
    }
  });

  test("an identity field in a stored file never reaches the tables", async () => {
    const dirty = match() as unknown as Record<string, unknown>;
    dirty.summonerName = "someone";
    const d = deps({ readBatch: vi.fn(async () => JSON.stringify([dirty])) });
    expect(await drainStoredBatches(d)).toMatchObject({ quarantined: 1 });
    expect(d.stored).toEqual([]);
  });

  test("a storage or database failure leaves the batch stored for the next run", async () => {
    const down = deps({
      readBatch: vi.fn(async () => {
        throw new Error("R2 get failed: 503");
      }),
    });
    expect(await drainStoredBatches(down)).toEqual({
      processed: 0,
      quarantined: 0,
      failed: 1,
      firstError: "R2 get failed: 503",
    });
    expect(down.marks).toEqual([]);

    const refused = deps({
      storeRows: vi.fn(async () => {
        throw new Error("insert failed");
      }),
    });
    expect(await drainStoredBatches(refused)).toEqual({
      processed: 0,
      quarantined: 0,
      failed: 1,
      firstError: "insert failed",
    });
    expect(refused.marks).toEqual([]);
  });

  test("a failure says why, so the log is more than a count", async () => {
    const d = deps({
      storeRows: vi.fn(async () => {
        throw new Error(`telemetry_participants write failed: Could not find the 'double_kills' column ${"x".repeat(500)}`);
      }),
    });
    const result = await drainStoredBatches(d);
    expect(result.firstError).toMatch(/^telemetry_participants write failed: Could not find the 'double_kills' column/);
    expect(result.firstError!.length).toBeLessThanOrEqual(200);
  });

  test("batches that keep failing do not hold up the ones behind them", async () => {
    // Four stored batches, oldest first; the two oldest fail on every try (2026-12-01: a missing column).
    const table = ["old-1", "old-2", "new-1", "new-2"].map((id, i) => ({
      id,
      r2Key: `batches/d/${id}.json`,
      createdAt: `2026-12-01T00:00:0${i}Z`,
    }));
    const d = deps({
      listStoredBatches: vi.fn(async (limit: number, after?: string) =>
        table.filter((b) => after === undefined || b.createdAt > after).slice(0, limit),
      ),
      storeRows: vi.fn(async (rows: StoreRows) => {
        if (rows.matches[0].batch_id.startsWith("old")) throw new Error("telemetry_participants write failed");
      }),
      markBatch: vi.fn(async (id: string) => {
        table.splice(
          table.findIndex((b) => b.id === id),
          1,
        );
      }),
    });
    const failedAt = new Map<string, number>();
    const start = Date.parse("2026-12-01T01:00:00Z");

    expect(await drainStoredBatches(d, 2, failedAt, start)).toMatchObject({ processed: 0, failed: 2 });
    // The next run steps past the two that just failed.
    expect(await drainStoredBatches(d, 2, failedAt, start + 60_000)).toMatchObject({ processed: 2, failed: 0 });
    expect(table.map((b) => b.id)).toEqual(["old-1", "old-2"]);
    // An hour later they are tried again, so a fix (such as a migration) reaches them without a restart.
    expect(await drainStoredBatches(d, 2, failedAt, start + DRAIN_RETRY_AFTER_MS)).toMatchObject({ failed: 2 });
  });

  test("one bad batch does not stop the ones after it", async () => {
    const d = deps({
      listStoredBatches: vi.fn(async () => [
        { id: "bad", r2Key: "batches/d/0.json", createdAt: "2026-12-01T00:00:00Z" },
        { id: BATCH_ID, r2Key: "batches/d/1.json", createdAt: "2026-12-01T00:00:01Z" },
      ]),
      readBatch: vi.fn(async (key: string) => (key.endsWith("0.json") ? null : JSON.stringify([match()]))),
    });
    expect(await drainStoredBatches(d)).toEqual({ processed: 1, quarantined: 1, failed: 0 });
    expect(d.marks).toEqual([
      ["bad", "quarantined"],
      [BATCH_ID, "processed"],
    ]);
  });
});

describe("match store migration", () => {
  const sql = readFileSync(
    path.join(process.cwd(), "supabase", "migrations", "20261111_telemetry_match_store.sql"),
    "utf-8",
  );

  test("every table is service-role only: row level security on, no policy", () => {
    for (const table of ["telemetry_matches", "telemetry_participants", "telemetry_round_choices"]) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
    }
    expect(sql).not.toMatch(/create policy/i);
  });

  test("removing a batch removes its games' rows", () => {
    expect(sql).toMatch(/references public\.telemetry_batches\(id\) on delete cascade/);
    expect(sql.match(/references public\.telemetry_matches\(game_hash\) on delete cascade/g)).toHaveLength(2);
  });

  test("no identity column", () => {
    expect(sql).not.toMatch(/puuid|riot_id|summoner|device_id|user_id|contributor_id/i);
  });
});

describe("largest critical strike migration", () => {
  const sql = readFileSync(
    path.join(process.cwd(), "supabase", "migrations", "20261128_telemetry_largest_crit.sql"),
    "utf-8",
  );

  test("adds one nullable column and touches nothing else", () => {
    expect(sql).toMatch(/alter table public\.telemetry_participants\s+add column if not exists largest_critical_strike integer;/);
    expect(sql).not.toMatch(/not null|drop |delete |update /i);
  });
});

describe("multikill and damage split migration", () => {
  const sql = readFileSync(
    path.join(process.cwd(), "supabase", "migrations", "20261130_telemetry_multikills_damage_split.sql"),
    "utf-8",
  );

  test("adds seven nullable columns and touches nothing else", () => {
    for (const column of [
      "double_kills",
      "triple_kills",
      "quadra_kills",
      "penta_kills",
      "physical_damage_to_champions",
      "magic_damage_to_champions",
      "true_damage_to_champions",
    ]) {
      expect(sql).toMatch(new RegExp(`add column if not exists ${column} integer[,;]`));
    }
    expect(sql).toMatch(/alter table public\.telemetry_participants\s/);
    expect(sql).not.toMatch(/not null|drop |delete |update /i);
  });
});

describe("stat panel readings", () => {
  const reading = { champLevel: 16, gameSeconds: 912, itemIds: [3031], stats: { critChance: 1, critDamage: 230 } };

  test("a round and the uploader's own row name the column only when a reading was sent", () => {
    const round = { round: 1 as const, offeredAugmentSlugs: ["a", "b", "c"], offsetSeconds: 90, ocrConfidence: 1 };
    const sent = toStoreRows(
      [match({ contributorSlot: "s3", contributorRounds: [{ ...round, liveStats: reading }], contributorFinalStats: reading })],
      BATCH_ID,
    );
    expect(sent.rounds[0].live_stats).toEqual(reading);
    expect(sent.participants[3].live_stats).toEqual(reading);
    expect(sent.participants.filter((row) => "live_stats" in row)).toHaveLength(1);

    const old = toStoreRows([match({ contributorSlot: "s3", contributorRounds: [round] })], BATCH_ID);
    expect("live_stats" in old.rounds[0]).toBe(false);
    expect(old.participants.some((row) => "live_stats" in row)).toBe(false);
  });

  test("the migration adds both columns, nullable, and no policy or identity column", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "20261219_telemetry_live_stats.sql"),
      "utf-8",
    );
    expect(sql).toMatch(/alter table public\.telemetry_round_choices\s+add column if not exists live_stats jsonb/);
    expect(sql).toMatch(/alter table public\.telemetry_participants\s+add column if not exists live_stats jsonb/);
    expect(sql).not.toMatch(/add column[^,;]*not null/i);
    expect(sql).not.toMatch(/create policy|puuid|riot_id|summoner|device_id|user_id/i);
  });

  test("the BigQuery copy carries both columns, since Supabase keeps only the last days", () => {
    const mirror = readFileSync(path.join(process.cwd(), "scripts", "bigquery_mirror.py"), "utf-8");
    expect(mirror.match(/\("live_stats", "JSON", "NULLABLE"\)/g)).toHaveLength(2);
  });

  // Owner rule 2026-12-19: the readings and the rules derived from them stay
  // internal; only the written explanation is published.
  test("no page, route or component reads the readings", () => {
    const named = /live_stats|liveStats|contributorFinalStats/;
    const readers = ["app", "components"].flatMap((dir) =>
      (readdirSync(path.join(process.cwd(), "src", dir), { recursive: true }) as string[])
        .filter((file) => /\.(ts|tsx)$/.test(file))
        .filter((file) => named.test(readFileSync(path.join(process.cwd(), "src", dir, file), "utf-8")))
        .map((file) => `src/${dir}/${file}`),
    );
    expect(readers).toEqual([]);
  });
});

describe("play-style and shown-grade migration", () => {
  const sql = readFileSync(
    path.join(process.cwd(), "supabase", "migrations", "20261115_telemetry_play_style_and_grades.sql"),
    "utf-8",
  );

  test("adds every column the rows carry, nullable so older uploads still fit", () => {
    const columns = [
      "damage_taken",
      "damage_self_mitigated",
      "heals_on_teammates",
      "damage_shielded_on_teammates",
      "time_ccing_others",
      "gold_earned",
      "champ_level",
      "shown_tiers",
      "tier_version",
    ];
    for (const column of columns) {
      expect(sql).toMatch(new RegExp(`add column if not exists ${column} [a-z\\[\\]]+(,|;)`));
    }
    expect(sql).not.toMatch(/add column[^,;]*not null/i);
  });

  test("the offers view counts rerolled-away cards once per pick and stays service-role only", () => {
    expect(sql).toMatch(/create or replace view public\.telemetry_augment_offers\s+with \(security_invoker = true\)/);
    expect(sql).toContain("rerolled_from");
    expect(sql).toMatch(/revoke all on public\.telemetry_augment_offers from anon, authenticated/);
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).not.toMatch(/puuid|riot_id|summoner|device_id|user_id/i);
  });
});
