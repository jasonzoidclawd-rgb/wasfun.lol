import { createHash } from "node:crypto";
import { createServiceClient } from "../entitlements/server";

export interface ResolvedDevice {
  deviceId: string;
  /** Null for an anonymous overlay install (POST /api/device/register). */
  userId: string | null;
}

export function hashDeviceToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** The store could not be asked: an outage, which is not a verdict on the token. */
export type DeviceLookupFailed = "lookup-failed";

/**
 * Resolve a device bearer token to its device and owner, if any. Null if
 * unknown or revoked; "lookup-failed" when the lookup itself errored, so an
 * outage is never reported as an invalid token (clients discard those).
 */
export async function resolveDeviceToken(token: string): Promise<ResolvedDevice | DeviceLookupFailed | null> {
  const service = createServiceClient();
  const { data, error } = await service
    .from("devices")
    .select("id,user_id,revoked")
    .eq("device_token_hash", hashDeviceToken(token))
    .maybeSingle();
  if (error) return "lookup-failed";
  if (!data || data.revoked) return null;
  return { deviceId: data.id, userId: data.user_id ?? null };
}

/**
 * A device linked to a member, for member surfaces (entitlement, coach). An
 * anonymous overlay install's key only uploads games and is refused here.
 */
export async function resolveMemberDeviceToken(
  token: string,
): Promise<{ deviceId: string; userId: string } | DeviceLookupFailed | null> {
  const device = await resolveDeviceToken(token);
  if (device === "lookup-failed") return device;
  return device?.userId ? { deviceId: device.deviceId, userId: device.userId } : null;
}
