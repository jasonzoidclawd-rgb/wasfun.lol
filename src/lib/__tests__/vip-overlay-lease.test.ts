/**
 * Monetization phase M6 (docs/plans/2026-12-06-monetization-and-tiered-plans.md):
 * a linked device's lease says which tier it holds. The tier travels in the
 * existing `kind` field ("vip" | "member" | "trial"), because shipped overlays
 * parse these replies with serde `deny_unknown_fields`
 * (overlay/src-tauri/src/member.rs): any new key would switch every installed
 * overlay off.
 */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { handleGameSession, handleOverlayBootstrap, type OverlayApiDeps } from "@/lib/api/overlay";
import type { EntitlementRow } from "@/lib/entitlements/core";
import { requireActiveEntitlement, type EntitlementClient } from "@/lib/entitlements/server";

const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString();
const row = (kind: string, expiresInDays: number): EntitlementRow => ({ kind, status: "active", starts_at: iso(-10), expires_at: iso(expiresInDays) });

function client(rows: EntitlementRow[]): EntitlementClient {
  return {
    auth: { getUser: async () => ({ data: { user: null } }) },
    from: () => ({ select: () => ({ eq: async () => ({ data: rows, error: null }) }) }),
  };
}

function deps(rows: EntitlementRow[], overrides: Partial<OverlayApiDeps> = {}): OverlayApiDeps {
  return {
    requireEntitlement: (bearerToken) =>
      requireActiveEntitlement({ client: client(rows), bearerToken, resolveDeviceToken: async () => ({ userId: "u1" }) }),
    getUserId: async () => "u1",
    getActiveRelease: async () => ({
      model_version: "m1", engine_version: "1", data_version: "26.23", config_sha256: "abc", signature: "sig", package_url: "https://example.test/m.json",
    }),
    findActiveLease: async () => null,
    reserveTrialCredit: async () => null,
    ...overrides,
  };
}

const device = (init: RequestInit = {}) => new Request("http://test.local/api/overlay", { ...init, headers: { authorization: "Bearer device-token" } });
const session = () => device({ method: "POST", body: JSON.stringify({ gameHash: "game-hash-1" }) });

async function kinds(rows: EntitlementRow[]) {
  const boot = await (await handleOverlayBootstrap(device(), deps(rows))).json();
  const lease = await (await handleGameSession(session(), deps(rows))).json();
  return { boot, lease };
}

describe("the lease names the tier", () => {
  test("an active VIP device leases as vip, even while it also holds Member", async () => {
    const { boot, lease } = await kinds([row("member", 20), row("vip", 5)]);
    expect(boot.access.kind).toBe("vip");
    expect(lease.lease.kind).toBe("vip");
  });

  test("a Member-only account leases as member", async () => {
    const { boot, lease } = await kinds([row("member", 20)]);
    expect(boot.access.kind).toBe("member");
    expect(lease.lease.kind).toBe("member");
  });

  test("an expired VIP falls back to Member, and to nothing without one", async () => {
    expect((await kinds([row("vip", -1), row("member", 20)])).boot.access.kind).toBe("member");
    const res = await handleOverlayBootstrap(device(), deps([row("vip", -1)]));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "expired" });
  });

  test("the kill switch closes bootstrap for every tier", async () => {
    process.env.WASFUN_AUGMENT_STATS = "off";
    try {
      expect((await handleOverlayBootstrap(device(), deps([row("vip", 5)]))).status).toBe(503);
    } finally {
      delete process.env.WASFUN_AUGMENT_STATS;
    }
  });
});

describe("replies stay inside what shipped overlays parse", () => {
  const rust = readFileSync("overlay/src-tauri/src/member.rs", "utf8");

  test("member.rs still refuses unknown keys on access and lease", () => {
    expect(rust).toMatch(/#\[serde\(deny_unknown_fields\)\]\s*pub struct Access \{\s*pub kind: String,\s*\}/);
    expect(rust).toMatch(/deny_unknown_fields\)\]\s*pub struct Lease \{\s*pub kind: String,\s*pub game_hash: String,\s*pub expires_at: String,\s*\}/);
  });

  test("bootstrap access is {kind} for members, VIPs and trial leases alike", async () => {
    expect(Object.keys((await kinds([row("vip", 5)])).boot.access)).toEqual(["kind"]);
    const trial = await handleOverlayBootstrap(
      device(),
      deps([], { findActiveLease: async () => ({ gameHash: "game-hash-1", expiresAt: iso(0.02) }) }),
    );
    expect(trial.status).toBe(200);
    expect(Object.keys((await trial.json()).access)).toEqual(["kind"]);
  });

  test("a game-session lease is {kind, gameHash, expiresAt}", async () => {
    expect(Object.keys((await kinds([row("vip", 5)])).lease.lease).sort()).toEqual(["expiresAt", "gameHash", "kind"]);
  });
});
