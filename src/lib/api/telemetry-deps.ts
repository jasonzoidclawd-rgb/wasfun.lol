import { randomBytes, createHash } from "node:crypto";
import { createServiceClient } from "../entitlements/server";
import { createClient } from "../supabase/server";
import { createR2Storage } from "../telemetry/r2";
import { resolveDeviceToken as resolveDevice } from "../devices/server";
import type { TelemetryDeps } from "./telemetry";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

// Unambiguous code for the device-link flow (read aloud / typed on desktop).
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function shortCode(): string {
  const bytes = randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i += 1) {
    if (i === 4) code += "-";
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

export function createTelemetryDeps(): TelemetryDeps {
  const r2 = createR2Storage();

  return {
    resolveDeviceToken: resolveDevice,

    registerDevice: async ({ platform, overlayVersion, consentVersion, country, place }) => {
      const service = createServiceClient();
      const deviceToken = randomBytes(32).toString("base64url");
      const { error } = await service.from("devices").insert({
        user_id: null,
        device_token_hash: sha256(deviceToken),
        platform,
        kind: "anonymous",
        overlay_version: overlayVersion,
        consent_version: consentVersion,
        country,
        region_code: place?.region ?? null,
        city: place?.city ?? null,
        lat: place?.lat ?? null,
        lon: place?.lon ?? null,
      });
      if (error) throw new Error(`device register failed: ${error.message}`);
      return { deviceToken };
    },

    recordDeviceSeen: async (deviceId, overlayVersion, country, place) => {
      const service = createServiceClient();
      const update: { last_seen_at: string; overlay_version?: string } = { last_seen_at: new Date().toISOString() };
      if (overlayVersion) update.overlay_version = overlayVersion;
      const { error } = await service.from("devices").update(update).eq("id", deviceId);
      if (error) throw new Error(`device seen write failed: ${error.message}`);
      // Its own write, after last-seen: a failure here leaves last-seen and version intact.
      if (country) {
        const { error: countryError } = await service.from("devices").update({ country, region_code: place?.region ?? null, city: place?.city ?? null, lat: place?.lat ?? null, lon: place?.lon ?? null })
          .eq("id", deviceId);
        if (countryError) throw new Error(`device country write failed: ${countryError.message}`);
      }
    },

    gamesInLastDay: async (deviceId) => {
      const service = createServiceClient();
      const since = new Date(Date.now() - 24 * 3600_000).toISOString();
      const { data, error } = await service
        .from("telemetry_batches")
        .select("game_count")
        .eq("device_id", deviceId)
        .gte("created_at", since);
      // A failed read is not "no games today": the daily cap would not apply.
      if (error) throw new Error(`telemetry_batches read failed: ${error.message}`);
      return (data ?? []).reduce((sum, row) => sum + ((row.game_count as number) ?? 0), 0);
    },

    knownGameHashes: async (gameHashes) => {
      const service = createServiceClient();
      const { data, error } = await service
        .from("ingested_games")
        .select("game_hash")
        .in("game_hash", gameHashes);
      // A failed read is not "none seen": every match would be stored again.
      if (error) throw new Error(`ingested_games read failed: ${error.message}`);
      return new Set((data ?? []).map((row) => row.game_hash as string));
    },

    putBatch: async (key, body) => {
      await r2.put(key, body);
    },

    recordBatch: async ({ deviceId, userId, r2Key, gameHashes }) => {
      const service = createServiceClient();
      // Without this receipt the stored batch is never processed: a failed
      // write throws, the upload answers 503, and the overlay keeps its copy.
      const { data: batch, error } = await service
        .from("telemetry_batches")
        .insert({
          device_id: deviceId,
          user_id: userId,
          r2_key: r2Key,
          game_count: gameHashes.length,
          schema_version: 1,
        })
        .select("id")
        .single();
      if (error || !batch) throw new Error(`telemetry_batches insert failed: ${error?.message ?? "no row returned"}`);
      // Idempotent dedupe rows; ignore conflicts from a racing duplicate upload.
      const { error: dedupeError } = await service.from("ingested_games").upsert(
        gameHashes.map((hash) => ({
          game_hash: hash,
          batch_id: batch.id,
          contributor_id: userId,
        })),
        { onConflict: "game_hash", ignoreDuplicates: true },
      );
      if (dedupeError) {
        // The overlay retries the 503 with the same games; a receipt left here
        // would count them twice toward the device's daily cap.
        // Best effort: when Supabase is struggling the delete can fail too.
        const { error: rollbackError } = await service.from("telemetry_batches").delete().eq("id", batch.id);
        const left = rollbackError ? `; receipt ${batch.id} left in place: ${rollbackError.message}` : "";
        throw new Error(`ingested_games write failed: ${dedupeError.message}${left}`);
      }
    },

    saveMemberGames: async (rows) => {
      const service = createServiceClient();
      const { error } = await service
        .from("member_games")
        .upsert(rows as unknown as Array<Record<string, unknown>>, { onConflict: "user_id,game_hash", ignoreDuplicates: true });
      if (error) throw new Error(`member_games write failed: ${error.message}`);
    },

    createDeviceCode: async (platform) => {
      const service = createServiceClient();
      const code = shortCode();
      const expiresInSeconds = 600;
      const { error } = await service.from("device_codes").insert({
        code_hash: sha256(code),
        platform,
        expires_at: new Date(Date.now() + expiresInSeconds * 1000).toISOString(),
      });
      // a code that was never stored can never link
      if (error) throw new Error(`device_codes insert failed: ${error.message}`);
      return { code, expiresInSeconds };
    },

    linkDevice: async (code, userId, label) => {
      const service = createServiceClient();
      const { data: codeRow } = await service
        .from("device_codes")
        .select("id,platform,status,expires_at")
        .eq("code_hash", sha256(code))
        .maybeSingle();
      if (!codeRow || codeRow.status !== "pending" || new Date(codeRow.expires_at) <= new Date()) {
        return null;
      }

      const deviceToken = randomBytes(32).toString("base64url");
      const { data: device } = await service
        .from("devices")
        .insert({
          user_id: userId,
          device_token_hash: sha256(deviceToken),
          platform: codeRow.platform,
          label,
        })
        .select("id")
        .single();
      if (!device) return null;

      // The expiry predicate is evaluated by Postgres at UPDATE time, not at
      // the SELECT above -- a code that expires in the gap between the two
      // can no longer be claimed, closing the read/mutate race.
      const { data: claimedCode } = await service
        .from("device_codes")
        .update({ status: "claimed", claimed_by: userId, device_id: device.id, pending_device_token: deviceToken })
        .eq("id", codeRow.id)
        .eq("status", "pending")
        .gt("expires_at", new Date().toISOString())
        .select("id")
        .maybeSingle();
      if (!claimedCode) {
        await service.from("devices").delete().eq("id", device.id);
        return null;
      }

      // The device token itself never leaves this function -- the browser
      // caller only learns that approval succeeded. The desktop process
      // retrieves the token via exchangeDeviceCode's own poll.
      return { approved: true };
    },

    // The desktop process displayed the code and has no browser session, so
    // it exchanges the code itself for the token linkDevice minted. The
    // delete-and-return is an atomic single-retrieval claim: at most one
    // concurrent poll gets the plaintext token back, and it never persists
    // past that.
    exchangeDeviceCode: async (code) => {
      const service = createServiceClient();
      const { data: codeRow } = await service
        .from("device_codes")
        .select("id,status,expires_at,pending_device_token")
        .eq("code_hash", sha256(code))
        .maybeSingle();
      if (!codeRow || new Date(codeRow.expires_at) <= new Date()) return null;
      if (codeRow.status === "pending") return { status: "pending" };
      if (!codeRow.pending_device_token) return null;

      // Same race as linkDevice's claim: re-check expiry inside the DELETE's
      // own predicate so a code expiring in the gap since the SELECT above
      // can no longer hand back its token.
      const { data: claimed } = await service
        .from("device_codes")
        .delete()
        .eq("id", codeRow.id)
        .not("pending_device_token", "is", null)
        .gt("expires_at", new Date().toISOString())
        .select("pending_device_token")
        .maybeSingle();
      if (!claimed?.pending_device_token) return null;
      return { status: "issued", deviceToken: claimed.pending_device_token as string };
    },

    getUserId: async () => {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      return user?.id ?? null;
    },
  };
}
