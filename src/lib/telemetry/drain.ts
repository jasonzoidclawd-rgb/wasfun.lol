import { toStoreRows, type StoreRows } from "./store-rows";
import { parseBatch } from "./validate";

// Sorts stored upload files into the match store. An upload only writes the
// file and its receipt (src/lib/api/telemetry.ts); this reads each receipt
// still marked "stored", so games uploaded before the store existed and games
// uploaded a moment ago take the same path. No I/O of its own: the caller
// passes the storage and database.

export interface DrainDeps {
  /** Receipts still marked "stored", oldest first; only those created after `after` when it is given. */
  listStoredBatches(limit: number, after?: string): Promise<Array<{ id: string; r2Key: string; createdAt: string }>>;
  /** The file's text, or null when the file no longer exists. Throws when storage cannot be asked. */
  readBatch(r2Key: string): Promise<string | null>;
  /** Writes the rows; a row already there is left as it is. Throws when the database refuses. */
  storeRows(rows: StoreRows): Promise<void>;
  markBatch(id: string, status: "processed" | "quarantined"): Promise<void>;
}

export interface DrainResult {
  processed: number;
  quarantined: number;
  failed: number;
  /** Why the run's first failure failed, so the log says more than a count. */
  firstError?: string;
}

export const DRAIN_BATCH_LIMIT = 200;

/**
 * A batch that failed is skipped for this long, so batches that fail on every
 * try cannot fill each run and hold up the ones behind them (2026-12-01: 200
 * batches naming a missing column stopped ~3,000 behind them for two days).
 */
export const DRAIN_RETRY_AFTER_MS = 60 * 60 * 1000;

/** When each batch last failed, by batch id. */
export type FailedBatches = Map<string, number>;

export async function drainStoredBatches(
  deps: DrainDeps,
  limit = DRAIN_BATCH_LIMIT,
  failedAt: FailedBatches = new Map(),
  now = Date.now(),
): Promise<DrainResult> {
  const result: DrainResult = { processed: 0, quarantined: 0, failed: 0 };
  let tried = 0;
  // Page by creation time past batches that are waiting to be retried. Two
  // batches created at the same instant can split across a page boundary; the
  // second waits for the next run, which starts again from the oldest.
  let after: string | undefined;
  while (tried < limit) {
    const page = await deps.listStoredBatches(limit, after);
    for (const batch of page) {
      if (tried === limit) break;
      after = batch.createdAt;
      const lastFailed = failedAt.get(batch.id);
      if (lastFailed !== undefined && now - lastFailed < DRAIN_RETRY_AFTER_MS) continue;
      tried += 1;
      await drainBatch(deps, batch, result, failedAt, now);
    }
    if (page.length < limit) break;
  }
  return result;
}

async function drainBatch(
  deps: DrainDeps,
  batch: { id: string; r2Key: string },
  result: DrainResult,
  failedAt: FailedBatches,
  now: number,
): Promise<void> {
  try {
    const text = await deps.readBatch(batch.r2Key);
    // The file was checked when it was uploaded; it is checked again here so
    // a file changed in storage cannot put an identity field in the tables.
    const parsed = text === null ? null : parseBatch(parseJson(text));
    if (!parsed || !parsed.ok) {
      // A missing or unreadable file never becomes readable: set it aside.
      await deps.markBatch(batch.id, "quarantined");
      result.quarantined += 1;
    } else {
      await deps.storeRows(toStoreRows(parsed.matches, batch.id));
      await deps.markBatch(batch.id, "processed");
      result.processed += 1;
    }
    failedAt.delete(batch.id);
  } catch (error) {
    // Storage or the database is down, or refuses the rows: the receipt
    // stays "stored" and is tried again once DRAIN_RETRY_AFTER_MS has passed.
    failedAt.set(batch.id, now);
    result.failed += 1;
    result.firstError ??= (error instanceof Error ? error.message : String(error)).slice(0, 200);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * The upload route drains only when `WASFUN_TELEMETRY_DRAIN=1` (owner choice
 * 2026-12-09: the drain's steady random writes kept the free-plan Supabase
 * disk IO budget from recovering). Paused, uploads are still answered and kept
 * in R2 as "stored" receipts, so a later drain picks them all up.
 */
export function telemetryDrainEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.WASFUN_TELEMETRY_DRAIN === "1";
}

let running = false;
// Kept for the life of this server process; a restart retries every batch once.
const failedAt: FailedBatches = new Map();

/** One drain at a time in this server process; a second caller returns at once. */
export async function drainOnce(deps: DrainDeps): Promise<DrainResult | null> {
  if (running) return null;
  running = true;
  try {
    return await drainStoredBatches(deps, DRAIN_BATCH_LIMIT, failedAt);
  } finally {
    running = false;
  }
}
