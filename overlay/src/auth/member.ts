import { invoke } from "@tauri-apps/api/core";
import type { DecisionModelConfig } from "../decision/model-config";

export interface MemberSnapshot {
  enabled: boolean;
  /** the server's entitlement kind for this device: vip | member | trial, or trial-lease for one free game */
  accessKind?: "vip" | "member" | "trial" | "trial-lease";
  manifest?: {
    modelVersion: string;
    engineVersion: string;
    dataVersion: string;
    createdAt: string;
    configSha256: string;
    signature: string;
  };
  modelConfig?: DecisionModelConfig;
  lease?: {
    kind: string;
    gameHash: string;
    expiresAt: string;
  };
  error?: string;
}

export type OverlayTier = "free" | "member" | "vip";

/**
 * The plan a linked device holds (monetization phase M6). The server sends the
 * tier as the entitlement kind, because shipped builds refuse new keys in that
 * reply. A trial lease is one free game, not a plan.
 */
export function overlayTier(member: Pick<MemberSnapshot, "enabled" | "accessKind"> | null): OverlayTier {
  if (member?.enabled !== true) return "free";
  if (member.accessKind === "vip") return "vip";
  return member.accessKind === "member" || member.accessKind === "trial" ? "member" : "free";
}

export function memberRecommendationsVisible(
  collectorEnabled: boolean,
  member: Pick<MemberSnapshot, "enabled"> | null,
): boolean {
  return collectorEnabled && member?.enabled === true;
}

export function shouldVerifyGameStart(
  previousGameHash: string | null,
  currentGameHash: string | null,
): boolean {
  return currentGameHash !== null && previousGameHash !== currentGameHash;
}

export function disabledMember(error: string): MemberSnapshot {
  return { enabled: false, error };
}

export function bootstrapMember(): Promise<MemberSnapshot> {
  return invoke<MemberSnapshot>("member_bootstrap");
}

export function verifyMemberGameStart(gameHash: string): Promise<MemberSnapshot> {
  return invoke<MemberSnapshot>("member_game_start", { gameHash });
}
