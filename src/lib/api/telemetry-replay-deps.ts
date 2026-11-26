import { createServiceClient } from "../entitlements/server";
import { resolveDeviceToken } from "../devices/server";
import type { ReplayStatsDeps } from "./telemetry-replay";

export function createReplayStatsDeps(): ReplayStatsDeps {
  return {
    resolveDeviceToken,

    ownGames: async (deviceId, gameHashes) => {
      const service = createServiceClient();
      const { data, error } = await service
        .from("ingested_games")
        .select("game_hash, telemetry_batches!inner(device_id)")
        .in("game_hash", gameHashes)
        .eq("telemetry_batches.device_id", deviceId);
      if (error) throw new Error(`ingested_games read failed: ${error.message}`);
      return new Set((data ?? []).map((row) => row.game_hash as string));
    },

    storedGames: async (gameHashes) => {
      if (gameHashes.length === 0) return new Set();
      const service = createServiceClient();
      const { data, error } = await service.from("telemetry_matches").select("game_hash").in("game_hash", gameHashes);
      if (error) throw new Error(`telemetry_matches read failed: ${error.message}`);
      return new Set((data ?? []).map((row) => row.game_hash as string));
    },

    fillReplayStats: async (game) => {
      const service = createServiceClient();
      let written = 0;
      for (const player of game.players) {
        // Only a row with none of these numbers yet: a stored number is never replaced.
        const { data, error } = await service
          .from("telemetry_participants")
          .update({
            heals_on_teammates: player.healsOnTeammates,
            damage_shielded_on_teammates: player.damageShieldedOnTeammates,
            augment_damage: player.augmentDamage ?? null,
          })
          .eq("game_hash", game.gameHash)
          .eq("champion_slug", player.championSlug)
          .eq("team", player.team)
          .is("heals_on_teammates", null)
          .is("damage_shielded_on_teammates", null)
          .is("augment_damage", null)
          .select("slot");
        if (error) throw new Error(`telemetry_participants update failed: ${error.message}`);
        written += data?.length ?? 0;
      }
      return written;
    },
  };
}
