import { createServiceClient } from "../entitlements/server";
import type { DrainDeps } from "./drain";
import { createR2Storage } from "./r2";

/** The drain's storage and database: R2 and the service-role Supabase client. Server-only. */
export function createDrainDeps(): DrainDeps {
  const r2 = createR2Storage();

  return {
    listStoredBatches: async (limit, after) => {
      const service = createServiceClient();
      let query = service.from("telemetry_batches").select("id,r2_key,created_at").eq("status", "stored");
      if (after !== undefined) query = query.gt("created_at", after);
      const { data, error } = await query.order("created_at", { ascending: true }).limit(limit);
      if (error) throw new Error(`stored batches lookup failed: ${error.message}`);
      return (data ?? []).map((row) => ({
        id: row.id as string,
        r2Key: row.r2_key as string,
        createdAt: row.created_at as string,
      }));
    },

    readBatch: (r2Key) => r2.get(r2Key),

    storeRows: async (rows) => {
      const service = createServiceClient();
      // Matches first: the other two tables point at them.
      const writes: Array<[string, Array<Record<string, unknown>>, string]> = [
        ["telemetry_matches", rows.matches as unknown as Array<Record<string, unknown>>, "game_hash"],
        ["telemetry_participants", rows.participants as unknown as Array<Record<string, unknown>>, "game_hash,slot"],
        ["telemetry_round_choices", rows.rounds as unknown as Array<Record<string, unknown>>, "game_hash,round"],
      ];
      for (const [table, tableRows, onConflict] of writes) {
        if (tableRows.length === 0) continue;
        const { error } = await service.from(table).upsert(tableRows, { onConflict, ignoreDuplicates: true });
        if (error) throw new Error(`${table} write failed: ${error.message}`);
      }
    },

    markBatch: async (id, status) => {
      const service = createServiceClient();
      const { error } = await service
        .from("telemetry_batches")
        .update({ status, processed_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw new Error(`batch ${status} mark failed: ${error.message}`);
    },
  };
}
