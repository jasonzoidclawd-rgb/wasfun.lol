import type { EntitlementKind } from "@/lib/entitlements/core";
import type { PlanId } from "./config";

/**
 * The plan an active entitlement maps to (owner decision 2026-12-06): vip is
 * VIP; member and trial get Member's benefits; overlay_tester is a download
 * permission, not a membership.
 */
export function planFromEntitlement(kind: EntitlementKind | null): PlanId {
  if (kind === "vip") return "vip";
  return kind === "member" || kind === "trial" ? "member" : "free";
}
