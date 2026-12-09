import { describe, expect, test } from "vitest";
import { entitlementSource, summarizeAccount, type AccountRow } from "@/lib/membership/account-state";

const NOW = new Date("2026-12-09T09:00:00Z");
const FLAGS = { memberExtras: false, memberPick: false, augmentStats: true };
const row = (over: Partial<AccountRow>): AccountRow => ({
  kind: "member",
  status: "active",
  starts_at: "2026-01-01T00:00:00Z",
  expires_at: null,
  note: null,
  ...over,
});

describe("where an entitlement came from", () => {
  test("a Stripe or Paddle note is a subscription, an invite note is a code, anything else was granted", () => {
    expect(entitlementSource("stripe:sub_1")).toBe("subscription");
    expect(entitlementSource("paddle:sub_1")).toBe("subscription");
    expect(entitlementSource("invite:d84c6b2d")).toBe("code");
    expect(entitlementSource("master-account-bootstrap")).toBe("granted");
    expect(entitlementSource(null)).toBe("granted");
  });
});

/** Every account state that exists in production data on 2026-12-09, plus the ones the code can produce. */
describe("account summary per state", () => {
  test("owner: admin with a granted, never-expiring Member row and an expired tester row (production today)", () => {
    const s = summarizeAccount({
      rows: [
        row({ note: "master-account-bootstrap" }),
        row({ kind: "overlay_tester", expires_at: "2026-07-13T00:00:00Z", note: "invite:x" }),
      ],
      admin: true,
      now: NOW,
      flags: FLAGS,
    });
    expect(s).toMatchObject({ tier: "member", kind: "member", source: "granted", admin: true, expiresAt: null, lapsed: null, pitch: false });
    expect(s.benefits).toContain("memberPage.memberPlans");
    expect(s.benefits).toContain("plans.features.noAds");
    expect(s.benefits).not.toContain("plans.features.overlayFull");
  });

  test("a signed-in account with no entitlement is free, sees the pitch, and lists no member benefits", () => {
    const s = summarizeAccount({ rows: [], admin: false, now: NOW, flags: FLAGS });
    expect(s).toMatchObject({ tier: "free", kind: null, source: null, lapsed: null, pitch: true, benefits: [] });
  });

  test("an expired tester row only (production today) is free and says what lapsed and when", () => {
    const s = summarizeAccount({
      rows: [row({ kind: "overlay_tester", expires_at: "2026-07-13T00:00:00Z", note: "invite:x" })],
      admin: false,
      now: NOW,
      flags: FLAGS,
    });
    expect(s).toMatchObject({ tier: "free", kind: null, pitch: true, lapsed: { kind: "overlay_tester", at: "2026-07-13T00:00:00Z" } });
  });

  test("a revoked row is not announced as expired", () => {
    const s = summarizeAccount({ rows: [row({ status: "revoked" })], admin: false, now: NOW, flags: FLAGS });
    expect(s).toMatchObject({ tier: "free", lapsed: null });
  });

  test("a paid Member is a subscription with an end date and no pitch", () => {
    const s = summarizeAccount({
      rows: [row({ note: "paddle:sub_1", expires_at: "2027-01-09T00:00:00Z" })],
      admin: false,
      now: NOW,
      flags: FLAGS,
    });
    expect(s).toMatchObject({ tier: "member", source: "subscription", expiresAt: "2027-01-09T00:00:00Z", pitch: false });
  });

  test("VIP gets every Member benefit plus the full overlay", () => {
    const s = summarizeAccount({ rows: [row({ kind: "vip", note: "paddle:sub_2" })], admin: false, now: NOW, flags: FLAGS });
    expect(s).toMatchObject({ tier: "vip", kind: "vip", pitch: false });
    expect(s.benefits).toContain("memberPage.memberPlans");
    expect(s.benefits).toContain("plans.features.overlayFull");
  });

  test("a code trial holds Member benefits but still sees the pitch (it can subscribe to keep them)", () => {
    const s = summarizeAccount({
      rows: [row({ kind: "trial", note: "invite:t", expires_at: "2026-12-16T00:00:00Z" })],
      admin: false,
      now: NOW,
      flags: FLAGS,
    });
    expect(s).toMatchObject({ tier: "member", kind: "trial", source: "code", pitch: true });
    expect(s.benefits).toContain("plans.features.noAds");
  });

  test("an active tester is free with tester download rights, no member benefits", () => {
    const s = summarizeAccount({
      rows: [row({ kind: "overlay_tester", expires_at: "2027-01-01T00:00:00Z", note: "invite:x" })],
      admin: false,
      now: NOW,
      flags: FLAGS,
    });
    expect(s).toMatchObject({ tier: "free", kind: "overlay_tester", pitch: true, benefits: [] });
  });

  test("benefits follow the live switches: flag-off extras are never listed, the stats kill switch hides stat depth", () => {
    const off = summarizeAccount({ rows: [row({})], admin: false, now: NOW, flags: { memberExtras: false, memberPick: false, augmentStats: false } });
    expect(off.benefits).not.toContain("plans.features.highRank");
    expect(off.benefits).not.toContain("plans.features.following");
    expect(off.benefits).not.toContain("plans.features.thisGame");
    const on = summarizeAccount({ rows: [row({})], admin: false, now: NOW, flags: { memberExtras: true, memberPick: true, augmentStats: true } });
    expect(on.benefits).toEqual(expect.arrayContaining([
      "plans.features.highRank",
      "plans.features.pickRounds",
      "plans.features.allCombos",
      "plans.features.following",
      "plans.features.history",
      "plans.features.thisGame",
      "plans.features.rerollOdds",
      "plans.features.pandora",
    ]));
  });
});
