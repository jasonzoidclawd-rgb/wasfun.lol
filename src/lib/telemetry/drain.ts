import { toStoreRows, type StoreRows } from "./store-rows";
import { parseBatch } from "./validate";

// Sorts stored upload files into the match store. An upload only writes the
// file and its receipt (src/lib/api/telemetry.ts); this reads each receipt
// still marked "stored", so games uploaded before the store existed and games
// uploaded a moment ago take the same path. No I/O of its own: the caller
// passes the storage and database.

export interface DrainDeps {
  /** Receipts still marked "stored", oldest first. */
  listStoredBatches(limit: number): Promise<Array<{ id: string; r2Key: string }>>;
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
}

export const DRAIN_BATCH_LIMIT = 200;

export async function drainStoredBatches(deps: DrainDeps, limit = DRAIN_BATCH_LIMIT): Promise<DrainResult> {
  const result: DrainResult = { processed: 0, quarantined: 0, failed: 0 };
  for (const batch of await deps.listStoredBatches(limit)) {
    try {
      const text = await deps.readBatch(batch.r2Key);
      // The file was checked when it was uploaded; it is checked again here so
      // a file changed in storage cannot put an identity field in the tables.
      const parsed = text === null ? null : parseBatch(parseJson(text));
      if (!parsed || !parsed.ok) {
        // A missing or unreadable file never becomes readable: set it aside.
        await deps.markBatch(batch.id, "quarantined");
        result.quarantined += 1;
        continue;
      }
      await deps.storeRows(toStoreRows(parsed.matches, batch.id));
      await deps.markBatch(batch.id, "processed");
      result.processed += 1;
    } catch {
      // Storage or the database is down: the receipt stays "stored" for the next run.
      result.failed += 1;
    }
  }
  return result;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

let running = false;

/** One drain at a time in this server process; a second caller returns at once. */
export async function drainOnce(deps: DrainDeps): Promise<DrainResult | null> {
  if (running) return null;
  running = true;
  try {
    return await drainStoredBatches(deps);
  } finally {
    running = false;
  }
}
