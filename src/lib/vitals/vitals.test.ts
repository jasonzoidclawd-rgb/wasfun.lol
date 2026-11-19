import { describe, expect, it } from "vitest";
import type { User } from "@supabase/supabase-js";
import { canViewVitals } from "./access";
import { readReports } from "./reports";

const owner = "d51341a0-36cb-4b68-9e2c-d7b2020fe483";
const user: User = {
  id: owner, aud: "authenticated", created_at: "2026-11-01",
  app_metadata: { role: "admin" }, user_metadata: { email_verified: true },
};

describe("owner dashboard access", () => {
  it("requires the configured account even for admins", () => {
    expect(canViewVitals(user, owner.toUpperCase())).toBe(true);
    expect(canViewVitals(user, "")).toBe(false);
    expect(canViewVitals(null, owner)).toBe(false);
    expect(canViewVitals({ ...user, id: "other" }, owner)).toBe(false);
  });

  it("requires a verified Google identity for an email selector", () => {
    const email = "owner@example.com";
    const confirmed = { ...user, email, email_confirmed_at: user.created_at };
    expect(canViewVitals(confirmed, email)).toBe(false);
    const google = { id: "google-owner", user_id: owner, identity_id: owner, provider: "google" };
    expect(canViewVitals({ ...confirmed, identities: [{ ...google, identity_data: { email, email_verified: false } }] }, email)).toBe(false);
    expect(canViewVitals({ ...confirmed, identities: [{ ...google, identity_data: { email, email_verified: true } }] }, email)).toBe(true);
  });
});

describe("overlay and traffic reports", () => {
  it("keeps actual zeros, flags capped history, and ignores human comments", () => {
    const comment = (day: number, data: object, body: string, login = "github-actions[bot]") => ({
      user: { login, type: "Bot" },
      body: `${body}\n<!-- traffic-report-state ${JSON.stringify({ generated_at: `2026-11-${day}T17:00:00Z`, ...data })} -->`,
    });
    const report = readReports([
      comment(18, {}, "上傳對局：過去 24 小時 0 場，過去 7 天 1000+ 場"),
      comment(19, { clarity: { sessions: 0 }, overlay_activity: { games: 27, uploaders_7d: 3 } }, ""),
      comment(20, { clarity: { sessions: 999 } }, "", "someone"),
    ]);
    expect(report.series.games.get("2026-11-19")).toMatchObject({ value: 0, capped: true });
    expect(report.series.sessions.get("2026-11-20")?.value).toBe(0);
    expect(report.latest).toMatchObject({ games24h: 27, uploaders: 3, repeatDevices: null });
  });
});
