#!/usr/bin/env python3
"""The daily traffic report over fake Clarity, GitHub and Supabase answers."""

import json
import unittest
import urllib.error
from datetime import datetime, timedelta, timezone

import traffic_report as tr

NOW = datetime(2026, 10, 29, 16, 7, tzinfo=timezone.utc)


# The Source answer: one row per visit source, with each metric broken out by
# source (the 11/22 live report showed EngagementTime and ScrollDepth rows per
# source; this fixture leaves EngagementTime out to exercise the gap line).
SOURCE_ONLY = [
    {"metricName": "Traffic", "information": [
        {"totalSessionCount": str(s), "totalBotSessionCount": str(b), "distinctUserCount": str(u),
         "pagesPerSessionPercentage": p, "Source": src}
        for src, s, b, u, p in [
            ("google", 25, 0, 18, 2.0), ("", 18, 10, 9, 1.0),
            ("chatgpt.com", 6, 0, 6, 2.0), ("perplexity.ai", 1, 0, 1, 1.0),
        ]
    ]},
    {"metricName": "ScrollDepth", "information": [
        {"averageScrollDepth": 16.0, "Source": "chatgpt.com"}, {"averageScrollDepth": 99.0, "Source": "google"},
    ]},
]

# Country x Device rows with both labels on each row: our assumption about the
# two-dimension answer, like SOURCE_BY_URL below, not a recorded one.
COUNTRY_BY_DEVICE = [
    {"metricName": "Traffic", "information": [
        {"totalSessionCount": str(s), "totalBotSessionCount": str(b), "distantUserCount": str(u), "Country": c, "Device": d}
        for c, d, s, b, u in [
            ("Germany", "PC", 25, 4, 17), ("Germany", "Mobile", 5, 0, 3),
            ("Taiwan", "PC", 12, 0, 2), ("United States", "Mobile", 8, 6, 5),
        ]
    ]},
]

# Source x URL rows in the shape the single-dimension answers have, with both
# labels on each row. This is our assumption about the two-dimension answer,
# not a recorded one: the first nightly run is what verifies it.
SOURCE_BY_URL = [
    {"metricName": "Traffic", "information": [
        {"totalSessionCount": "4", "totalBotSessionCount": "0", "distinctUserCount": "4", "pagesPerSessionPercentage": 1.5,
         "Source": "chatgpt.com", "Url": "https://wasfun.lol/augments/weapon-of-destiny"},
        {"totalSessionCount": "2", "totalBotSessionCount": "0", "distinctUserCount": "2", "pagesPerSessionPercentage": 3.0,
         "Source": "chatgpt.com", "Url": "https://wasfun.lol/"},
        {"totalSessionCount": "1", "totalBotSessionCount": "0", "distinctUserCount": "1", "pagesPerSessionPercentage": 1.0,
         "Source": "perplexity.ai", "Url": "https://wasfun.lol/augments/weapon-of-destiny"},
        {"totalSessionCount": "5", "totalBotSessionCount": "0", "distinctUserCount": "5", "pagesPerSessionPercentage": 2.0,
         "Source": "google", "Url": "https://wasfun.lol/zh-TW/augments/bees"},
        {"totalSessionCount": "9", "totalBotSessionCount": "3", "distinctUserCount": "4", "pagesPerSessionPercentage": 1.0,
         "Source": "", "Url": "https://wasfun.lol/"},
        {"totalSessionCount": "9", "totalBotSessionCount": "0", "distinctUserCount": "6", "pagesPerSessionPercentage": 1.0,
         "Source": "", "Url": "https://www.wasfun.lol/de/augments/%E2%9C%A8"},
    ]},
    {"metricName": "ScrollDepth", "information": [{"averageScrollDepth": 40.0}]},
]

RELEASES = [
    {"tag_name": "overlay-v0.3.0", "draft": False, "assets": [
        {"name": "latest.json", "download_count": 3},
        {"name": "wasfun.lol_0.3.0_x64-setup.exe", "download_count": 1},
        {"name": "wasfun.lol_0.3.0_x64-setup.exe.sig", "download_count": 1},
        {"name": "wasfun.lol_x64-setup.exe", "download_count": 1},
    ]},
    {"tag_name": "overlay-v0.2.1", "draft": False, "assets": [
        {"name": "latest.json", "download_count": 7},
        {"name": "wasfun.lol_0.2.1_x64-setup.exe", "download_count": 3},
    ]},
    {"tag_name": "overlay-v0.4.0", "draft": True, "assets": [{"name": "x-setup.exe", "download_count": 99}]},
]

USERS = {"users": [
    {"created_at": "2026-07-03T00:37:04Z", "last_sign_in_at": "2026-10-29T11:57:41Z"},
    {"created_at": "2026-10-29T04:44:43Z", "last_sign_in_at": "2026-10-29T04:44:43Z"},
]}


def fake_fetch(fail=()):
    calls = []

    def fetch(url, headers):
        calls.append((url, headers))
        for fragment in fail:
            if fragment in url:
                raise urllib.error.HTTPError(url, 403, "Forbidden", None, None)
        if url.startswith(tr.CLARITY_URL) and "dimension2=URL" in url:
            return SOURCE_BY_URL
        if url.startswith(tr.CLARITY_URL) and "dimension1=Country&dimension2=Device" in url:
            return COUNTRY_BY_DEVICE
        if url.startswith(tr.CLARITY_URL) and url.endswith("dimension1=Source"):
            return SOURCE_ONLY
        if url.startswith(tr.CLARITY_URL):
            raise AssertionError(url)
        if "api.github.com" in url:
            return RELEASES
        if "/auth/v1/admin/users" in url:
            return USERS
        if "/rest/v1/devices" in url:
            return [
                {"id": "m", "kind": "member", "linked_at": "2026-08-28T07:07:23Z", "last_seen_at": "2026-10-29T10:00:00Z"},
                {"id": "a", "kind": "anonymous", "linked_at": "2026-10-29T08:00:00Z", "last_seen_at": "2026-10-29T11:00:00Z"},
                {"id": "b", "kind": "anonymous", "linked_at": "2026-10-20T08:00:00Z", "last_seen_at": "2026-10-21T11:00:00Z"},
            ]
        if "/rest/v1/telemetry_batches" in url:
            return [{"device_id": device, "created_at": when} for device, when in [
                ("b", "2026-10-29T08:00:00Z"), ("b", "2026-10-29T09:00:00Z"),
                ("m", "2026-10-29T09:00:00Z"), ("a", "2026-10-25T09:00:00Z"),
            ]]
        if "/rest/v1/telemetry_round_choices" in url:
            return [{"game_hash": game, "shown_tiers": tiers,
                     "telemetry_matches": {"telemetry_batches": {"device_id": device}}}
                    for game, tiers, device in [("1", ["A"], "a"), ("1", ["B"], "a"),
                                                ("2", ["S"], "a"), ("3", [""], "b")]]
        if "/rest/v1/ingested_games" in url:
            return [{"ingested_at": "2026-10-29T12:00:00Z"}, {"ingested_at": "2026-10-25T12:00:00Z"}]
        raise AssertionError(url)

    fetch.calls = calls
    return fetch


ENV = {
    "CLARITY_API_TOKEN": "clarity-token",
    "GH_TOKEN": "gh-token",
    "SUPABASE_URL": "https://example.supabase.co/",
    "SUPABASE_SERVICE_ROLE_KEY": "service-key",
}


# Shapes as Bing Webmaster's JSON API answers them: a "d" list, .NET dates.
def bing_day(day):
    ms = int(datetime(2026, 10, day, tzinfo=timezone.utc).timestamp() * 1000)
    return f"/Date({ms}-0700)/"


BING = {
    "GetUserSites": {"d": [
        {"Url": "https://example.com/", "IsVerified": True},
        {"Url": "https://www.wasfun.lol/", "IsVerified": True},
        {"Url": "https://wasfun.lol/", "IsVerified": True},
    ]},
    "GetRankAndTrafficStats": {"d": [
        {"Date": bing_day(20), "Clicks": 9, "Impressions": 90},
        {"Date": bing_day(23), "Clicks": 1, "Impressions": 10},
        {"Date": bing_day(28), "Clicks": 2, "Impressions": 30},
    ]},
    "GetQueryStats": {"d": [
        {"Date": bing_day(1), "Query": "old query", "Clicks": 50, "Impressions": 500},
        {"Date": bing_day(20), "Query": "bees aram mayhem", "Clicks": 1, "Impressions": 12},
        {"Date": bing_day(27), "Query": "bees aram mayhem", "Clicks": 0, "Impressions": 8},
        {"Date": bing_day(27), "Query": "aram chaos augmentierung", "Clicks": 2, "Impressions": 5},
    ]},
    "GetPageStats": {"d": [
        {"Date": bing_day(27), "Query": "https://wasfun.lol/de/augments/bees", "Clicks": 2, "Impressions": 7},
    ]},
}


def bing_fetch(answers=BING):
    calls = []

    def fetch(url, headers):
        calls.append(url)
        if not url.startswith(tr.BING_API):
            raise AssertionError(url)
        method = url[len(tr.BING_API):].split("?")[0]
        return answers[method]

    fetch.calls = calls
    return fetch


class TrafficReportTests(unittest.TestCase):
    def test_clarity_spends_three_requests_and_sums_two_dimension_rows(self):
        fetch = fake_fetch()
        result = tr.collect_clarity("clarity-token", fetch)
        queries = [url.split("?", 1)[1] for url, _ in fetch.calls]
        self.assertEqual(queries, [
            "numOfDays=1&dimension1=Country&dimension2=Device",
            "numOfDays=1&dimension1=Source",
            "numOfDays=1&dimension1=Source&dimension2=URL",
        ])
        self.assertTrue(all(h["Authorization"] == "Bearer clarity-token" for _, h in fetch.calls))
        self.assertEqual((result["sessions"], result["bots"], result["users"]), (50, 10, 27))
        rows = result["breakdowns"]
        self.assertEqual([(r["key"], r["sessions"]) for r in rows["Country/Region"]["rows"]],
                         [("Germany", 30), ("Taiwan", 12), ("United States", 8)])
        self.assertEqual([(r["key"], r["sessions"]) for r in rows["Device"]["rows"]], [("PC", 37), ("Mobile", 13)])
        self.assertEqual([(r["key"], r["sessions"]) for r in rows["Source"]["rows"]], [("google", 25), ("(直接／未標示)", 18), ("chatgpt.com", 6), ("perplexity.ai", 1)])
        # Pages are summed over visit sources (one source per session).
        self.assertEqual(rows["URL"]["rows"][0], {"key": "https://wasfun.lol/", "sessions": 11, "bots": 3, "users": 6})

    def test_daily_report_stays_within_the_rolling_clarity_budget(self):
        # Two daily reports and a midday refresh can fall in one 24-hour
        # window; Clarity allows 10 requests in it.
        fetch = fake_fetch()
        tr.build_report(ENV, NOW, fetch)
        daily = sum(url.startswith(tr.CLARITY_URL) for url, _ in fetch.calls)
        refresh = fake_fetch()
        tr.collect_clarity("t", refresh)  # all that the midday --vitals-only run asks Clarity
        midday = len(refresh.calls)
        self.assertEqual(daily, 3)
        self.assertLessEqual(2 * daily + midday, 10)

    def test_clarity_budget_counts_requests_of_the_last_24_hours(self):
        # 12/16: GitHub started four scheduled runs inside 24 hours (3 requests
        # each), so the fourth asked Clarity for its 10th-12th and got HTTP 429.
        def reading(hours_ago, requests=None):
            at = (NOW - timedelta(hours=hours_ago)).isoformat(timespec="seconds")
            state = {"at": at, **({} if requests is None else {"clarityRequests": requests})}
            return f"<!-- traffic-vitals-reading {json.dumps(state)} -->"
        recent = "\n".join([reading(23, 3), reading(15, 3), reading(8, 3), reading(25, 3)])
        self.assertEqual(tr.clarity_budget(recent, NOW), 1)
        # A reading from before requests were recorded counts as a full run.
        self.assertEqual(tr.clarity_budget(reading(2), NOW), 7)
        self.assertEqual(tr.clarity_budget(None, NOW), 10)
        self.assertEqual(tr.clarity_budget("\n".join(reading(h, 3) for h in (1, 2, 3, 4)), NOW), 0)

    def test_clarity_over_budget_asks_only_for_the_session_totals(self):
        fetch = fake_fetch()
        result = tr.collect_clarity("t", fetch, budget=1)
        self.assertEqual(len(fetch.calls), 1)
        self.assertEqual(result["requests"], 1)
        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["sessions"], 50)
        self.assertIn("24 hours", result["breakdowns"]["URL"]["error"])
        none = fake_fetch()
        self.assertEqual(tr.collect_clarity("t", none, budget=0)["status"], "error")
        self.assertEqual(none.calls, [])

    def test_vitals_reading_records_the_clarity_requests_it_spent(self):
        marker = tr.vitals_reading(NOW, {"status": "error", "requests": 2}, {}, {})
        payload = json.loads(marker.removeprefix("<!-- traffic-vitals-reading ").removesuffix(" -->"))
        self.assertEqual(payload["clarityRequests"], 2)

    def test_row_label_matches_the_apis_own_column_names(self):
        self.assertEqual(tr.row_label({"Country": "Taiwan", "totalSessionCount": "3"}, "Country/Region"), "Taiwan")
        self.assertEqual(tr.row_label({"Url": "https://www.wasfun.lol/", "totalSessionCount": "3"}, "URL"), "https://www.wasfun.lol/")
        # An unexpected single label column is still taken; ambiguity is shown, not guessed.
        self.assertEqual(tr.row_label({"Region": "TW", "totalSessionCount": "3"}, "Country/Region"), "TW")
        self.assertEqual(tr.row_label({"A": "x", "B": "y", "totalSessionCount": "3"}, "URL"), "(欄位 A,B,totalSessionCount)")
        # An aggregate row with no label column (the API ignored the dimension) is not mistaken for a label.
        self.assertEqual(tr.row_label({"pagesPerSessionPercentage": 6.47, "totalSessionCount": "21"}, "Country/Region"), "(整體，未分類)")
        # A visit source with no value (direct traffic) is named, not dumped as column names.
        self.assertEqual(
            tr.row_label({"Source": "", "distinctUserCount": "4", "pagesPerSessionPercentage": 2.5, "totalSessionCount": "9"}, "Source"),
            "(直接／未標示)",
        )

    def test_ai_quality_groups_ai_sources_with_one_request(self):
        fetch = fake_fetch()
        ai = tr.collect_ai_quality(tr.collect_clarity("t", fetch))
        # No request of its own: it reads the Source x URL answer.
        self.assertEqual(len(fetch.calls), 3)
        self.assertEqual(ai["groups"]["AI"]["sessions"], 7)
        # Sessions per source come from the Source answer, not summed over pages.
        self.assertEqual(ai["groups"]["Google"]["sessions"], 25)
        self.assertNotIn("Bing", ai["groups"])
        # (6*2.0 + 1*1.0) / 7
        self.assertEqual(ai["groups"]["AI"]["pages_per_session"], 1.86)
        self.assertEqual(ai["ai_sources"][0], {"key": "chatgpt.com", "sessions": 6})
        self.assertEqual(ai["ai_pages"][0], {"key": "https://wasfun.lol/augments/weapon-of-destiny", "sessions": 5})

    def test_ai_quality_reports_a_gap_when_time_is_not_per_source(self):
        body = "\n".join(tr.render_ai_quality(tr.collect_ai_quality(tr.collect_clarity("t", fake_fetch())), {"ai_visits": {"sessions": 4}}))
        self.assertIn("AI 助手帶來的工作階段 7（前一天 4，+3，+75%）（chatgpt.com 6、perplexity.ai 1）", body)
        self.assertIn("每工作階段頁數（Clarity 原值）：AI 1.86、Google 2.0", body)
        self.assertIn("停留時間：缺口，Clarity 沒有按來源回傳 EngagementTime（這次回傳的指標：ScrollDepth、Traffic）", body)
        self.assertIn("捲動深度（Clarity 原值，單位未驗證）：chatgpt.com averageScrollDepth 16；google averageScrollDepth 99", body)
        self.assertIn("`/augments/weapon-of-destiny` 5", body)
        self.assertNotIn(" 0 秒", body)

    def test_ai_quality_failure_or_missing_token_never_sinks_the_report(self):
        self.assertEqual(tr.collect_ai_quality(tr.collect_clarity(None, fake_fetch())), {"status": "missing_secret"})
        report = tr.build_report(ENV, NOW, fake_fetch(fail=("dimension2=URL",)))
        self.assertEqual(report["ai_quality"]["groups"]["AI"]["sessions"], 7)
        self.assertIn("- AI 訪客看過的頁面：⚠️ HTTP 403", tr.render(report, {}))
        report = tr.build_report(ENV, NOW, fake_fetch(fail=("dimension1=Source",)))
        self.assertEqual(report["ai_quality"], {"status": "error", "error": "HTTP 403"})
        self.assertEqual(report["clarity"]["sessions"], 50)
        self.assertIn("### AI 來源訪客（GEO）\n- ⚠️ 讀取失敗：HTTP 403", tr.render(report, {}))

    def test_missing_token_skips_clarity_without_calls(self):
        fetch = fake_fetch()
        self.assertEqual(tr.collect_clarity(None, fetch), {"status": "missing_secret"})
        self.assertEqual(fetch.calls, [])

    def test_one_failing_dimension_keeps_the_rest(self):
        result = tr.collect_clarity("t", fake_fetch(fail=("dimension1=Source",)))
        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["breakdowns"]["Source"], {"error": "HTTP 403"})
        self.assertEqual(result["sessions"], 50)

    def test_failing_country_dimension_is_an_error(self):
        result = tr.collect_clarity("t", fake_fetch(fail=("clarity.ms",)))
        self.assertEqual(result["status"], "error")
        self.assertEqual(result["error"], "HTTP 403")

    def test_downloads_count_installers_not_signatures_or_drafts(self):
        result = tr.summarize_releases(RELEASES)
        self.assertEqual(result["installers"], 5)
        self.assertEqual(result["update_checks"], 10)
        self.assertEqual([r["tag"] for r in result["releases"]], ["overlay-v0.3.0", "overlay-v0.2.1"])

    def test_releases_list_newest_published_first(self):
        # GitHub returns 0.3.9 before 0.3.17; the report shows the newest four
        releases = [
            {"tag_name": "overlay-v0.3.9", "published_at": "2026-11-16T12:06:24Z", "assets": []},
            {"tag_name": "overlay-v0.3.17", "published_at": "2026-12-02T00:34:09Z", "assets": []},
            {"tag_name": "overlay-v0.3.16", "published_at": "2026-12-01T06:27:44Z", "assets": []},
        ]
        result = tr.summarize_releases(releases)
        self.assertEqual([r["tag"] for r in result["releases"]], ["overlay-v0.3.17", "overlay-v0.3.16", "overlay-v0.3.9"])

    def test_accounts_count_the_last_24_hours(self):
        result = tr.collect_accounts("https://example.supabase.co/", "k", NOW, fake_fetch())
        self.assertEqual(result["users"], 2)
        self.assertEqual(result["new_users"], 1)
        self.assertEqual(result["signed_in"], 2)
        self.assertEqual((result["devices"], result["new_devices"], result["uploading_linked_devices_24h"]), (1, 0, 1))
        self.assertEqual(
            (result["anonymous_devices"], result["new_anonymous_devices"], result["uploading_anonymous_devices_24h"]), (2, 1, 1)
        )
        self.assertEqual((result["games"], result["games_7d"], result["uploaders_7d"]), (1, 2, 3))

        self.assertEqual(result["badges_7d"], {"devices": 1, "games": 2, "repeat_devices": 1})

    def test_day_count_includes_rows_after_the_server_limit(self):
        default = fake_fetch()

        def fetch(url, headers):
            if "/rest/v1/ingested_games" in url:
                offset = int(url.split("offset=")[1])
                dates = ["2026-10-25T12:00:00Z"] * 1000 + ["2026-10-29T12:00:00Z"]
                return [{"ingested_at": date} for date in dates[offset:offset + tr.REPORT_PAGE_SIZE]]
            return default(url, headers)

        report = tr.collect_accounts("https://example.supabase.co", "k", NOW, fetch)
        self.assertEqual((report["games"], report["games_7d"]), (1, 1001))

    def test_games_query_encodes_the_timestamp_offset(self):
        # A raw "+00:00" reaches PostgREST as a space and is refused with HTTP 400.
        fetch = fake_fetch()
        tr.collect_accounts("https://example.supabase.co/", "k", NOW, fetch)
        games_url = next(url for url, _ in fetch.calls if "/rest/v1/ingested_games" in url)
        self.assertIn("ingested_at=gte.2026-10-22T16%3A07%3A00%2B00%3A00", games_url)
        self.assertNotIn("+", games_url)

    def test_report_round_trips_state_and_shows_changes(self):
        first = tr.render(tr.build_report(ENV, NOW, fake_fetch()), {})
        state = tr.load_previous_state(first)
        self.assertEqual(state["clarity"], {"sessions": 50, "bots": 10, "users": 27})
        self.assertEqual(state["downloads"], {"installers": 5, "update_checks": 10})
        self.assertNotIn("search_console", state)

        state["clarity"] = {"sessions": 30, "bots": 10, "users": 20}
        state["downloads"] = {"installers": 3, "update_checks": 10}
        second = tr.render(tr.build_report(ENV, NOW, fake_fetch()), state)
        self.assertIn("工作階段 50（前一天 30，+20，+67%），另有被 Clarity 判定為機器人的 10", second)
        self.assertIn("安裝檔 5 次，比上次報告多 2", second)
        self.assertIn("匿名安裝（對局分享）共 2 個，新增 1、過去 24 小時有上傳 1", second)
        self.assertIn("過去 24 小時 1 場，過去 7 天 2 場", second)
        self.assertIn("`/de/augments/✨` 9", second)
        self.assertIn("10/30 00:07 台北（16:07Z）", second)
        self.assertIn("尚未設定 `GSC_SERVICE_ACCOUNT_JSON`", second)

    def test_report_without_secrets_still_renders(self):
        body = tr.render(tr.build_report({}, NOW, fake_fetch()), {})
        self.assertIn("尚未設定 `CLARITY_API_TOKEN`", body)
        self.assertIn("尚未設定 `SUPABASE_URL`", body)
        self.assertIn("安裝檔 5 次", body)

    def test_bing_reads_the_apex_property_and_recent_rows(self):
        fetch = bing_fetch()
        bing = tr.collect_bing("bing-key", NOW.date(), fetch)
        self.assertEqual(bing["status"], "ok")
        self.assertEqual(bing["site"], "https://wasfun.lol/")
        self.assertEqual(len(fetch.calls), 4)
        self.assertIn("siteUrl=https%3A%2F%2Fwasfun.lol%2F", fetch.calls[1])
        # Oct 20 is outside the 7 days before Oct 29; Oct 23 and 28 are inside.
        self.assertEqual((bing["clicks_7d"], bing["impressions_7d"]), (3, 40))
        self.assertEqual(bing["latest_day"], "2026-10-28")
        # Weekly buckets sum within 14 days; the Oct 1 row is too old.
        self.assertEqual(bing["queries"][0], {"key": "bees aram mayhem", "clicks": 1, "impressions": 20})
        self.assertNotIn("old query", [row["key"] for row in bing["queries"]])

        body = tr.render({**tr.build_report({}, NOW, fake_fetch()), "bing": bing}, {"bing": {"clicks_7d": 1, "impressions_7d": 40}})
        self.assertIn("點擊 3（前一天 1，+2，+200%），曝光 40（前一天 40，+0，+0%）", body)
        self.assertIn("「bees aram mayhem」20／1", body)
        self.assertIn("`/de/augments/bees` 7／2", body)
        self.assertEqual(tr.load_previous_state(body)["bing"], {"clicks_7d": 3, "impressions_7d": 40})

    def test_bing_without_key_or_site_says_why(self):
        self.assertEqual(tr.collect_bing(None, NOW.date(), bing_fetch())["status"], "missing_secret")
        other = {**BING, "GetUserSites": {"d": [{"Url": "https://example.com/", "IsVerified": True}]}}
        self.assertEqual(tr.collect_bing("k", NOW.date(), bing_fetch(other))["status"], "error")
        body = tr.render(tr.build_report({}, NOW, fake_fetch()), {})
        self.assertIn("尚未設定 `BING_WEBMASTER_API_KEY`", body)

    def test_bing_site_without_scheme_still_matches(self):
        self.assertEqual(tr.bing_site([{"Url": "wasfun.lol", "IsVerified": True}]), "wasfun.lol")
        self.assertIsNone(tr.bing_site([{"Url": "https://wasfun.lol/", "IsVerified": False}]))

    def test_bing_missing_site_error_lists_what_the_key_sees(self):
        other = {**BING, "GetUserSites": {"d": [
            {"Url": "https://example.com/", "IsVerified": True},
            {"Url": "https://wasfun.lol/", "IsVerified": False},
        ]}}
        error = tr.collect_bing("k", NOW.date(), bing_fetch(other))["error"]
        self.assertIn("https://example.com/", error)
        self.assertIn("https://wasfun.lol/（未驗證）", error)
        empty = {**BING, "GetUserSites": {"d": []}}
        self.assertIn("沒有任何網站", tr.collect_bing("k", NOW.date(), bing_fetch(empty))["error"])

    def test_previous_state_tolerates_garbage(self):
        self.assertEqual(tr.load_previous_state(None), {})
        self.assertEqual(tr.load_previous_state("no marker"), {})
        self.assertEqual(tr.load_previous_state("<!-- traffic-report-state {broken -->"), {})

    def test_vitals_reading_includes_gsc_pages_top_queries_and_daily_series(self):
        pages = tr.summarize_gsc_pages(
            [
                {"keys": ["https://wasfun.lol/en/augments/jeweled-gauntlet"], "clicks": 1, "impressions": 535, "position": 9.14},
                {"keys": ["https://wasfun.lol/ko/augments/bouncing-bees"], "clicks": 12, "impressions": 643, "position": 5.28},
            ],
            [
                {"keys": ["https://wasfun.lol/en/augments/jeweled-gauntlet", "jeweled gauntlet"], "clicks": 1, "impressions": 410, "position": 8.9},
                {"keys": ["https://wasfun.lol/en/augments/jeweled-gauntlet", "does forged by the master work with jeweled gauntlet"], "clicks": 0, "impressions": 6, "position": 10.0},
            ],
        )
        self.assertEqual(pages[0]["key"], "/ko/augments/bouncing-bees")
        self.assertEqual(pages[0]["position"], 5.3)
        self.assertEqual(pages[1]["topQueries"][1]["query"], "does forged by the master work with jeweled gauntlet")
        google = {
            "status": "ok",
            "day": "2026-12-03",
            "provisional": False,
            "clicks": 18,
            "impressions": 920,
            "countries": [{"key": "usa", "clicks": 5, "impressions": 300}],
            "queries": [{"key": "jeweled gauntlet", "clicks": 1, "impressions": 40}],
            "pages": pages,
            "daily": [{"day": "2026-12-02", "clicks": 15, "impressions": 880}, {"day": "2026-12-03", "clicks": 18, "impressions": 920}],
        }
        import json
        marker = tr.vitals_reading(NOW, {"status": "missing_secret"}, google, {"status": "missing_secret"})
        payload = json.loads(marker.removeprefix("<!-- traffic-vitals-reading ").removesuffix(" -->"))
        self.assertEqual(payload["google"]["pages"][1]["label"], "/en/augments/jeweled-gauntlet")
        self.assertEqual(payload["google"]["pages"][1]["position"], 9.1)
        self.assertEqual(len(payload["google"]["pages"][1]["topQueries"]), 2)
        self.assertEqual(payload["google"]["daily"][0], {"day": "2026-12-02", "clicks": 15, "impressions": 880})


if __name__ == "__main__":
    unittest.main()
