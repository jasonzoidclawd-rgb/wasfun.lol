/**
 * One-off: move game ids stored before TELEMETRY_GAME_ID_KEY was set to the
 * keyed form (supabase/migrations/20261119_telemetry_rekey_game_ids.sql).
 *
 *   npx tsx scripts/telemetry/rekey_game_ids.ts <cutoff ISO time>
 *
 * The cutoff is when the build with the key went live (deploy log). Reads
 * NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY and
 * TELEMETRY_GAME_ID_KEY from the environment (on the Mini: /etc/wasfun/web.env);
 * the key travels as an RPC parameter, never as SQL text. Safe to run again.
 */
import { supabaseServiceFetch } from "../../src/lib/supabase/service-auth";
import { createClient } from "@supabase/supabase-js";
import { gameIdKey } from "../../src/lib/telemetry/game-id";

async function main() {
  const cutoff = process.argv[2];
  if (!cutoff || Number.isNaN(new Date(cutoff).getTime())) {
    throw new Error("usage: rekey_game_ids.ts <cutoff ISO time, when the keyed build went live>");
  }
  const key = gameIdKey();
  if (!key) throw new Error("TELEMETRY_GAME_ID_KEY is missing or shorter than 32 characters");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) throw new Error("missing Supabase URL or service role key");

  const client = createClient(url, service, { auth: { persistSession: false }, global: { fetch: supabaseServiceFetch(service) } });
  const { data, error } = await client.rpc("rekey_telemetry_game_hashes", {
    p_key: key,
    p_cutoff: new Date(cutoff).toISOString(),
  });
  if (error) throw new Error(`re-key failed: ${error.message}`);
  console.log(`re-keyed ${data} stored matches from batches before ${cutoff}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
