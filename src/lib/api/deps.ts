import { loadInternalDecisionData } from "../data/internal-loader";
import { resolveMemberDeviceToken } from "../devices/server";
import { createServiceClient, requireActiveEntitlement } from "../entitlements/server";
import { createClient } from "../supabase/server";
import type { DecisionApiDeps } from "./decision";
import type { OverlayDownloadApiDeps, OverlayPlatform } from "./downloads";
import type { InviteApiDeps } from "./invites";
import { leaseExpiry, type OverlayApiDeps } from "./overlay";
import { currentInstaller, currentManifest, overlayFilesDir, releaseFile } from "./overlay-files";

type TrialReservationRpcResult = {
  game_hash?: unknown;
  reserved_at?: unknown;
};

export function createDecisionDeps(): DecisionApiDeps {
  return {
    requireEntitlement: () => requireActiveEntitlement(),
    loadData: (championSlug) => loadInternalDecisionData(championSlug),
    recordSession: async (record) => {
      // Server-only write, after requireEntitlement: accounts have no insert
      // policy (20261119_decision_writes_server_only.sql).
      const client = createServiceClient();
      await client.from("decision_sessions").insert({
        user_id: record.userId,
        model_version: record.modelVersion,
        mode: record.mode,
        champion_slug: record.championSlug,
        round: record.round,
        context: record.context,
        result_summary: record.resultSummary,
      });
    },
  };
}

export function createInviteDeps(): InviteApiDeps {
  return {
    getUserId: async () => {
      const client = await createClient();
      const {
        data: { user },
      } = await client.auth.getUser();
      return user?.id ?? null;
    },
    redeem: async (codeHash, deviceId) => {
      const client = await createClient();
      const { data, error } = await client.rpc("redeem_invite", {
        p_code_hash: codeHash,
        p_device_id: deviceId,
      });
      if (error) return { data: null, error: { message: error.message } };
      return {
        data: data as { kind: "vip" | "member" | "trial" | "overlay_tester"; expires_at?: string | null },
        error: null,
      };
    },
  };
}

/**
 * Each release of the app carries these version-free files (release-overlay.yml),
 * so the latest release is the download unless an env var pins another file.
 */
export const LATEST_RELEASE = "https://github.com/jasonzoidclawd-rgb/wasfun.lol-releases/releases/latest/download";
const LATEST_ARTIFACT: Record<OverlayPlatform, string> = {
  windows: `${LATEST_RELEASE}/wasfun.lol_x64-setup.exe`,
  mac: `${LATEST_RELEASE}/wasfun.lol_aarch64.zip`,
};

export function createOverlayDownloadDeps(): OverlayDownloadApiDeps {
  const root = overlayFilesDir();
  return {
    artifactUrl: (platform: OverlayPlatform) => {
      const pinned = platform === "windows" ? process.env.MAYHEM_OVERLAY_WINDOWS_URL : process.env.MAYHEM_OVERLAY_MAC_URL;
      return pinned || LATEST_ARTIFACT[platform];
    },
    // A pinned artifact wins over the site's own copy too.
    localInstaller: (platform: OverlayPlatform) => {
      const pinned = platform === "windows" ? process.env.MAYHEM_OVERLAY_WINDOWS_URL : process.env.MAYHEM_OVERLAY_MAC_URL;
      return pinned ? Promise.resolve(null) : currentInstaller(root, platform);
    },
    localManifest: () => currentManifest(root),
    localReleaseFile: (version, name) => releaseFile(root, version, name),
    countDownload: async (country, platform, kind) => {
      const { error } = await createServiceClient().rpc("count_overlay_download", {
        p_country: country,
        p_platform: platform,
        p_kind: kind,
      });
      if (error) throw new Error(error.message);
    },
  };
}

export function createOverlayDeps(): OverlayApiDeps {
  return {
    requireEntitlement: (bearerToken) =>
      requireActiveEntitlement({ bearerToken, resolveDeviceToken: resolveMemberDeviceToken }),
    getUserId: async (bearerToken) => {
      if (bearerToken) {
        const resolved = await resolveMemberDeviceToken(bearerToken);
        return resolved === "lookup-failed" ? null : (resolved?.userId ?? null);
      }
      const client = await createClient();
      const {
        data: { user },
      } = await client.auth.getUser();
      return user?.id ?? null;
    },
    getActiveRelease: async () => {
      const client = createServiceClient();
      const { data } = await client
        .from("model_releases")
        .select("model_version,engine_version,data_version,config_sha256,signature,package_url")
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data ?? null;
    },
    findActiveLease: async (userId) => {
      const service = createServiceClient();
      const cutoff = new Date(Date.now() - 40 * 60_000).toISOString();
      const { data } = await service
        .from("referral_progress")
        .select("reserved_game_hash,reserved_at")
        .eq("user_id", userId)
        .gte("reserved_at", cutoff)
        .not("reserved_game_hash", "is", null)
        .limit(1)
        .maybeSingle();
      if (!data?.reserved_game_hash || !data.reserved_at) return null;
      return {
        gameHash: data.reserved_game_hash,
        expiresAt: leaseExpiry(new Date(data.reserved_at)),
      };
    },
    reserveTrialCredit: async (userId, gameHash) => {
      const service = createServiceClient();
      const { data, error } = await service.rpc("reserve_trial_credit", {
        p_user_id: userId,
        p_game_hash: gameHash,
      });
      if (error || !data || typeof data !== "object") return null;

      const reservation = data as TrialReservationRpcResult;
      if (typeof reservation.reserved_at !== "string") return null;
      const reservedAt = new Date(reservation.reserved_at);
      if (Number.isNaN(reservedAt.getTime())) return null;

      return {
        gameHash: typeof reservation.game_hash === "string" ? reservation.game_hash : gameHash,
        expiresAt: leaseExpiry(reservedAt),
      };
    },
  };
}
