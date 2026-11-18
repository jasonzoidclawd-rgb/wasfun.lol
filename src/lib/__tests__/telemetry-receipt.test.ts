import { beforeEach, describe, expect, test, vi } from "vitest";

/**
 * recordBatch is the only place a stored R2 batch becomes findable: the drain
 * lists `telemetry_batches` receipts. A write that failed must surface, so the
 * upload answers 503 and the overlay keeps its copy, instead of returning
 * normally with nothing recorded.
 */
const results: Record<string, { data?: unknown; error: { message: string } | null }> = {};
const deleted: Array<[string, string, unknown]> = [];

function table(name: string) {
  const read = results[`${name}.select`] ?? { data: [], error: null };
  const chain = {
    delete: () => ({
      eq: async (column: string, value: unknown) => {
        deleted.push([name, column, value]);
        return results[`${name}.delete`] ?? { error: null };
      },
    }),
    insert: () => chain,
    select: () => chain,
    eq: () => chain,
    gte: async () => read,
    in: async () => read,
    single: async () => results[`${name}.insert`],
    upsert: async () => results[`${name}.upsert`],
  };
  return chain;
}

vi.mock("../entitlements/server", () => ({ createServiceClient: () => ({ from: table }) }));
vi.mock("../supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("../telemetry/r2", () => ({ createR2Storage: () => ({ put: async () => {} }) }));
vi.mock("../devices/server", () => ({ resolveDeviceToken: async () => null }));

const { createTelemetryDeps } = await import("../api/telemetry-deps");
const meta = { deviceId: "d1", userId: null, r2Key: "batches/d1/1.json", gameHashes: ["g1"] };

describe("recordBatch", () => {
  beforeEach(() => {
    results["telemetry_batches.insert"] = { data: { id: "b1" }, error: null };
    results["ingested_games.upsert"] = { error: null };
    deleted.length = 0;
  });

  test("records the receipt and the dedupe rows", async () => {
    await expect(createTelemetryDeps().recordBatch(meta)).resolves.toBeUndefined();
  });

  test("throws when the receipt insert fails", async () => {
    results["telemetry_batches.insert"] = { data: null, error: { message: "timeout" } };
    await expect(createTelemetryDeps().recordBatch(meta)).rejects.toThrow(/telemetry_batches insert failed: timeout/);
  });

  test("throws when the dedupe write fails", async () => {
    results["ingested_games.upsert"] = { error: { message: "conflict storm" } };
    await expect(createTelemetryDeps().recordBatch(meta)).rejects.toThrow(/ingested_games write failed: conflict storm/);
  });

  // The overlay retries a 503 with the same games: a receipt left behind would
  // count them twice toward the device's daily cap (gamesInLastDay sums them).
  test("a failed dedupe write removes the receipt it just inserted", async () => {
    results["ingested_games.upsert"] = { error: { message: "conflict storm" } };
    await expect(createTelemetryDeps().recordBatch(meta)).rejects.toThrow(/ingested_games write failed/);
    expect(deleted).toEqual([["telemetry_batches", "id", "b1"]]);
  });

  test("a receipt that could not be removed is named in the error", async () => {
    results["ingested_games.upsert"] = { error: { message: "conflict storm" } };
    results["telemetry_batches.delete"] = { error: { message: "timeout" } };
    await expect(createTelemetryDeps().recordBatch(meta)).rejects.toThrow(
      /ingested_games write failed: conflict storm; receipt b1 left in place: timeout/,
    );
    delete results["telemetry_batches.delete"];
  });

  test("a successful upload removes nothing", async () => {
    await createTelemetryDeps().recordBatch(meta);
    expect(deleted).toEqual([]);
  });
});

describe("upload lookups", () => {
  test("the daily-cap read throws instead of counting zero", async () => {
    results["telemetry_batches.select"] = { data: null, error: { message: "timeout" } };
    await expect(createTelemetryDeps().gamesInLastDay("d1")).rejects.toThrow(/telemetry_batches read failed: timeout/);
    delete results["telemetry_batches.select"];
  });

  test("the dedupe read throws instead of reporting nothing seen", async () => {
    results["ingested_games.select"] = { data: null, error: { message: "timeout" } };
    await expect(createTelemetryDeps().knownGameHashes(["g1"])).rejects.toThrow(/ingested_games read failed: timeout/);
    delete results["ingested_games.select"];
  });
});
