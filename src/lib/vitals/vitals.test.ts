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

describe("traffic source coverage", () => {
  const author = { login: "github-actions[bot]", type: "Bot" };

  it("reads the Clarity and Search Console breakdowns and Bing property error from existing reports", () => {
    const report = readReports([{ user: author, body: [
      "### 網站造訪（Microsoft Clarity）",
      "- 來源（工作階段）",
      "  - bing 3",
      "  - chatgpt.com 3",
      "- 熱門頁面（工作階段）",
      "  - `/ko/tier-list/prismatic?utm_source=chatgpt.com` 2",
      "### Google 搜尋（Search Console）",
      "- 國家（曝光）：TUR 5、USA 58",
      "- 搜尋字詞（曝光）：「aram crimson」2、「spell、item 2」1",
      "### Bing 搜尋（也供應 ChatGPT 搜尋與 Copilot）",
      "- ⚠️ 讀取失敗：這把金鑰的帳號裡找不到已驗證的 wasfun.lol 網站",
      '<!-- traffic-report-state {"generated_at":"2026-11-18T22:54:52Z","clarity":{"bots":0}} -->',
    ].join("\n") }]);
    expect(report.latest?.breakdowns).toMatchObject({
      referrers: [{ label: "bing", value: 3 }, { label: "chatgpt.com", value: 3 }],
      pages: [{ label: "/ko/tier-list/prismatic?utm_source=chatgpt.com", value: 2 }],
      googleCountries: [{ label: "TUR", value: 5 }, { label: "USA", value: 58 }],
      googleQueries: [{ label: "aram crimson", value: 2 }, { label: "spell、item 2", value: 1 }],
      bingStatus: "property",
    });
    expect(report.series.bots.get("2026-11-19")?.value).toBe(0);
    expect(report.series.bingClicks.size).toBe(0);
  });

  it("charts a successful zero-click Bing reading and preserves page/query impressions and clicks", () => {
    const report = readReports([{ user: author, body: [
      "### Bing 搜尋",
      "- 過去 7 天（Bing 最新資料到 2026-11-19）：點擊 0，曝光 4",
      "- 搜尋字詞（近 14 天，曝光／點擊）",
      "  - 「aram mayhem」4／0",
      "- 頁面（近 14 天，曝光／點擊）",
      "  - `/augments` 4／0",
      '<!-- traffic-report-state {"generated_at":"2026-11-19T22:54:52Z","bing":{"clicks_7d":0,"impressions_7d":4}} -->',
    ].join("\n") }]);
    expect(report.latest?.bingReported).toBe(true);
    expect(report.latest?.breakdowns).toMatchObject({
      bingDay: "2026-11-19",
      bingQueries: [{ label: "aram mayhem", value: 4, clicks: 0 }],
      bingPages: [{ label: "/augments", value: 4, clicks: 0 }],
    });
    expect(report.series.bingClicks.get("2026-11-20")?.value).toBe(0);
    expect(report.series.bingImpressions.get("2026-11-20")?.value).toBe(4);
  });
});

it("keeps intraday traffic outside the daily series and ignores non-runner comments", () => {
  const user = { login: "github-actions[bot]", type: "Bot" };
  const at = "2026-11-20T02:15:00Z";
  const body = '<!-- traffic-vitals-reading ' + JSON.stringify({ at, clarity: { sessions: 4,
    visitors: 2, bots: 0, pages: [], referrers: [], devices: [], countries: [] }, google: null, bing: null, bingStatus: "property" }) + ' -->';
  const malformed = body.replace(at, "2026-11-21T02:15:00Z").replace('"pages":[]', '"missing":[]');
  const history = readReports([{ user, body }, { user, body: malformed }, { user: { login: "other", type: "User" }, body: body.replace(at, "2026-11-21T03:00:00Z") }]);
  expect(history.traffic?.clarity?.sessions).toBe(4);
  expect(history.traffic?.at).toBe(at);
  expect(history.series.sessions.size).toBe(0);
});
