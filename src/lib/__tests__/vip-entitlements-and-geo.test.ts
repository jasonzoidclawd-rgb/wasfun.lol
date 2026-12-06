/**
 * Monetization phase M1 (docs/plans/2026-12-06-monetization-and-tiered-plans.md):
 * a `vip` entitlement kind, VIP prepaid codes, the visitor's country on
 * /api/me/plan (never through headers() on a static page) and Email OTP.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";

vi.mock("@/lib/entitlements/server", () => ({ requireActiveEntitlement: vi.fn() }));

import {
  pickActiveEntitlement,
  pickActiveMemberEntitlement,
  pickActiveOverlayDownloadEntitlement,
  pickActiveVipEntitlement,
  type EntitlementRow,
} from "@/lib/entitlements/core";
import { requireActiveEntitlement } from "@/lib/entitlements/server";
import { countryFromHeaders } from "@/lib/geo/country";
import { planFromEntitlement } from "@/lib/plans/plan";
import { GET as planApi } from "@/app/api/me/plan/route";
import { mintPrepaidCodes } from "../../../scripts/mint_prepaid_codes";

const now = new Date("2026-12-06T12:00:00Z");
const row = (kind: string, expires: string | null, status = "active"): EntitlementRow => ({
  kind,
  status,
  starts_at: "2026-11-01T00:00:00Z",
  expires_at: expires,
});
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

describe("vip entitlement", () => {
  test("an active vip wins over member and trial", () => {
    const rows = [row("trial", null), row("member", null), row("vip", "2027-01-01T00:00:00Z")];
    for (const pick of [pickActiveEntitlement, pickActiveMemberEntitlement, pickActiveOverlayDownloadEntitlement]) {
      const v = pick(rows, now);
      expect(v.active && v.entitlement.kind).toBe("vip");
    }
  });

  test("an expired vip falls back to the active member row", () => {
    const rows = [row("vip", "2026-12-01T00:00:00Z"), row("member", null)];
    const v = pickActiveMemberEntitlement(rows, now);
    expect(v.active && v.entitlement.kind).toBe("member");
    expect(pickActiveVipEntitlement(rows, now)).toEqual({ active: false, reason: "expired" });
  });

  test("pickActiveVipEntitlement accepts only vip", () => {
    expect(pickActiveVipEntitlement([row("member", null), row("trial", null)], now).active).toBe(false);
    const v = pickActiveVipEntitlement([row("vip", null)], now);
    expect(v.active && v.entitlement.kind).toBe("vip");
  });

  test("plan mapping: vip is VIP, member and trial are Member, the rest free", () => {
    expect(planFromEntitlement("vip")).toBe("vip");
    expect(planFromEntitlement("member")).toBe("member");
    expect(planFromEntitlement("trial")).toBe("member");
    expect(planFromEntitlement("overlay_tester")).toBe("free");
    expect(planFromEntitlement(null)).toBe("free");
  });
});

describe("visitor country", () => {
  const h = (init: Record<string, string>) => new Headers(init);

  test("reads Cloudflare's header first, then Vercel's, upper-cased", () => {
    expect(countryFromHeaders(h({ "cf-ipcountry": "kr" }))).toBe("KR");
    expect(countryFromHeaders(h({ "x-vercel-ip-country": "TW" }))).toBe("TW");
    expect(countryFromHeaders(h({ "cf-ipcountry": "CN", "x-vercel-ip-country": "US" }))).toBe("CN");
  });

  test("unknown, Tor and malformed values are null, never a guessed default", () => {
    expect(countryFromHeaders(h({}))).toBeNull();
    expect(countryFromHeaders(h({ "cf-ipcountry": "XX" }))).toBeNull();
    expect(countryFromHeaders(h({ "cf-ipcountry": "T1" }))).toBeNull();
    expect(countryFromHeaders(h({ "cf-ipcountry": "USA" }))).toBeNull();
    expect(countryFromHeaders(h({ "cf-ipcountry": "" }))).toBeNull();
  });

  test("/api/me/plan returns the country with the plan, never cached", async () => {
    vi.mocked(requireActiveEntitlement).mockResolvedValueOnce({ ok: true, user: { id: "u" }, entitlement: { kind: "vip" } });
    const res = await planApi(new Request("https://wasfun.lol/api/me/plan", { headers: { "cf-ipcountry": "kr" } }));
    expect(await res.json()).toEqual({ plan: "vip", signedIn: true, country: "KR" });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");

    vi.mocked(requireActiveEntitlement).mockResolvedValueOnce({ ok: false, status: 401, reason: "unauthenticated" });
    const anon = await planApi(new Request("https://wasfun.lol/api/me/plan", { headers: { "cf-ipcountry": "XX" } }));
    expect(await anon.json()).toEqual({ plan: "free", signedIn: false, country: null });
  });

  test("static pages never read request headers to learn the country", () => {
    // the hook rides the one /api/me/plan fetch the page already makes
    const hook = read("src/lib/plans/usePlan.ts");
    expect(hook).toContain("export function useCountry");
    expect(hook).not.toMatch(/fetch\([^)]*country/);
  });
});

describe("vip prepaid codes and redemption", () => {
  const sql = read("supabase/migrations/20261206_vip_tier_and_prepaid_codes.sql").replace(/--.*$/gm, "");

  test("the migration admits vip on entitlements and invite codes, and tiers on subscriptions", () => {
    expect(sql).toMatch(/entitlements_kind_check\s+check \(kind in \('member', 'vip', 'trial', 'overlay_tester'\)\)/);
    expect(sql).toMatch(/invite_codes_kind_check\s+check \(kind in \('member', 'vip', 'trial', 'overlay_tester'\)\)/);
    expect(sql).toMatch(/add column if not exists plan_tier text not null default 'member'/);
    expect(sql).toMatch(/check \(plan_tier in \('member', 'vip'\)\)/);
  });

  test("redeem_invite grants a vip entitlement and stays closed to anon", () => {
    expect(sql).toMatch(/v_invite\.kind in \('member', 'vip'\)/);
    expect(sql).toMatch(/values \(v_user, v_invite\.kind, now\(\), v_expires/);
    expect(sql).toContain("revoke execute on function public.redeem_invite(text, uuid) from public, anon");
    expect(sql).toContain("grant execute on function public.redeem_invite(text, uuid) to authenticated");
  });

  test("minted codes print once and only their sha-256 reaches SQL", () => {
    const { codes, sql: insert } = mintPrepaidCodes({ kind: "vip", days: 30, count: 3 });
    expect(codes).toHaveLength(3);
    for (const code of codes) {
      expect(code).toMatch(/^WASFUN-VIP-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
      expect(insert).not.toContain(code);
    }
    expect(new Set(codes).size).toBe(3);
    expect(insert).toMatch(/insert into public\.invite_codes \(code_hash, kind, member_duration_days, max_redemptions\)/);
    expect(insert.match(/'[0-9a-f]{64}', 'vip', 30, 1\)/g)).toHaveLength(3);
  });

  test("minting refuses kinds and counts that are not prepaid plans", () => {
    expect(() => mintPrepaidCodes({ kind: "trial" as never, days: 30, count: 1 })).toThrow();
    expect(() => mintPrepaidCodes({ kind: "member", days: 0, count: 1 })).toThrow();
    expect(() => mintPrepaidCodes({ kind: "member", days: 30, count: 0 })).toThrow();
  });

  test("admins can issue and grant vip", () => {
    const route = read("src/app/api/admin/entitlements/route.ts");
    expect(route).toMatch(/"vip"/);
  });
});

describe("email OTP sign-in", () => {
  const component = read("src/components/auth/EmailOtpSignIn.tsx");

  test("sends a 6-digit email code and verifies it with Supabase", () => {
    expect(component).toContain("signInWithOtp");
    expect(component).toMatch(/verifyOtp\(\{[^}]*type: "email"/);
    expect(component).toContain("refreshPlan()");
  });

  test("leads for Mainland China visitors, where Google sign-in is unreachable", async () => {
    const { emailOtpFirst } = await import("@/components/auth/sign-in-order");
    expect(emailOtpFirst("CN", "en")).toBe(true);
    expect(emailOtpFirst(null, "zh-CN")).toBe(true);
    expect(emailOtpFirst("KR", "ko")).toBe(false);
    expect(emailOtpFirst(null, "en")).toBe(false);
  });
});
