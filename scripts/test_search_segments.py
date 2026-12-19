#!/usr/bin/env python3
"""search_segments over a fake Search Console that answers by dimension."""

import json
import unittest
from datetime import date, timedelta

import search_segments as ss


def fake_query(body):
    dims = body["dimensions"]
    if dims == ["page"]:
        return [
            {"page": "https://wasfun.lol/augments/weapon-of-destiny", "clicks": 2, "impressions": 100, "position": 9.0},
            {"page": "https://wasfun.lol/ko/augments/one-hit-wonder", "clicks": 6, "impressions": 300, "position": 5.0},
            {"page": "https://wasfun.lol/ko", "clicks": 0, "impressions": 100, "position": 13.0},
        ]
    if dims == ["country"]:
        return [{"country": "kor", "clicks": 6, "impressions": 400, "position": 7.0}]
    if dims in (["query"], ["page"]) and body.get("dimensionFilterGroups"):
        key = dims[0]
        return [{key: "a", "clicks": 1, "impressions": 2, "position": 3.0},
                {key: "b", "clicks": 0, "impressions": 90, "position": 9.0}]
    if dims == ["date", "country"]:
        return [{"date": "2026-11-28", "country": "usa", "clicks": 1, "impressions": 50, "position": 9.0}]
    return []


class SearchSegments(unittest.TestCase):
    def test_windows_are_two_adjacent_28_day_spans_ending_at_the_lag(self):
        spans = ss.windows(date(2026, 12, 2))
        self.assertEqual(spans["current"], (date(2026, 11, 2), date(2026, 11, 29)))
        self.assertEqual(spans["previous"], (date(2026, 10, 5), date(2026, 11, 1)))

    def test_site_language_reads_the_locale_prefix_and_defaults_to_english(self):
        self.assertEqual(ss.site_language("https://wasfun.lol/ko/augments/x"), "ko")
        self.assertEqual(ss.site_language("https://wasfun.lol/zh-CN"), "zh-CN")
        self.assertEqual(ss.site_language("https://wasfun.lol/augments/x"), "en")
        self.assertEqual(ss.site_language("https://wasfun.lol/"), "en")

    def test_position_is_impression_weighted(self):
        self.assertEqual(ss.total([{"clicks": 1, "impressions": 100, "position": 4},
                                   {"clicks": 0, "impressions": 300, "position": 8}]),
                         {"clicks": 1, "impressions": 400, "position": 7.0})
        self.assertIsNone(ss.total([])["position"])

    def test_languages_group_pages_and_render_lists_them(self):
        gsc = ss.collect_gsc(fake_query, date(2026, 12, 2), date(2026, 11, 1))
        self.assertEqual(gsc["current"]["languages"]["ko"], {"clicks": 6, "impressions": 400, "position": 7.0})
        self.assertEqual(gsc["current"]["languages"]["en"], {"clicks": 2, "impressions": 100, "position": 9.0})
        text = ss.render(gsc, None)
        self.assertIn("- ko: 6 / 400 / 7.0 | 6 / 400 / 7.0", text)
        self.assertIn("- 2026-11-28: 1/50/9.0 | 1/50/9.0 | 0/0", text)
        # a country's queries and pages rank by impressions, not by Search Console's click order
        self.assertEqual([r["query"] for r in gsc["current"]["focus"]["usa"]["query"]], ["b", "a"])
        self.assertIn("## USA top queries (current)\n\n- b: 0 / 90 / 9.0", text)

    def test_bing_sums_each_key_over_the_28_days_before_its_latest_day(self):
        def fetch(url, headers):
            if "GetUserSites" in url:
                return {"d": [{"Url": "https://wasfun.lol/", "IsVerified": True}]}
            day = lambda ms: f"/Date({ms})/"
            return {"d": [
                {"Query": "aram mayhem", "Date": day(1795996800000), "Clicks": 1, "Impressions": 30, "AvgImpressionPosition": 6},
                {"Query": "aram mayhem", "Date": day(1795910400000), "Clicks": 0, "Impressions": 10, "AvgImpressionPosition": 10},
                {"Query": "old", "Date": day(1790812800000), "Clicks": 5, "Impressions": 5, "AvgImpressionPosition": 1},
            ]}
        bing = ss.collect_bing("key", date(2026, 12, 2), fetch)
        block = bing["GetQueryStats"]
        self.assertEqual(block["latest_day"], "2026-11-30")
        self.assertEqual(block["current"]["rows"], [{"key": "aram mayhem", "clicks": 1, "impressions": 40, "position": 7.0}])

    def test_split_compares_the_same_page_and_query_by_language(self):
        def query(body):
            after = body["startDate"] >= "2026-12-04"
            if body["dimensions"] == ["date", "page"]:
                return [
                    {"date": body["startDate"], "page": "https://wasfun.lol/augments/bees", "clicks": 5, "impressions": 200, "position": 8.0},
                    {"date": body["startDate"], "page": "https://wasfun.lol/ko/augments/bees", "clicks": 8, "impressions": 200, "position": 5.0},
                ]
            return [
                {"page": "https://wasfun.lol/augments/bees", "query": "bees", "clicks": 1 if after else 4, "impressions": 100, "position": 6.0},
                {"page": "https://wasfun.lol/ko/augments/bees", "query": "벌", "clicks": 3, "impressions": 100, "position": 6.0},
            ]
        split = ss.collect_split(query, date(2026, 12, 4), 14, date(2026, 12, 10))
        self.assertEqual(split["windows"]["after"], ["2026-12-04", "2026-12-09"])
        self.assertEqual(split["windows"]["before"], ["2026-11-20", "2026-12-03"])
        text = ss.render_split(split)
        # Google's page totals include clicks for which it omits the search term.
        self.assertEqual(text.count("- en: 5 / 200 / 2.50% / 8.0"), 2)
        self.assertEqual(text.count("- ko: 8 / 200 / 4.00% / 5.0"), 2)
        self.assertIn("- en (1 pairs): 4 / 100 / 4.00% / 6.0 | 1 / 100 / 1.00% / 6.0", text)
        self.assertIn("- ko (1 pairs): 3 / 100 / 3.00% / 6.0 | 3 / 100 / 3.00% / 6.0", text)
        self.assertIn("## Pages that lost or gained the most impressions", text)


class KeptBySearch(unittest.TestCase):
    def test_clicked_template_pages_keep_their_path_in_every_language(self):
        seen = []

        def query(body):
            seen.append(body)
            return [
                {"page": "https://wasfun.lol/ko/augments/surge-field", "clicks": 1, "impressions": 40, "position": 6.0},
                {"page": "https://wasfun.lol/augments/surge-field", "clicks": 2, "impressions": 90, "position": 8.0},
                {"page": "https://wasfun.lol/augments/overloaded", "clicks": 0, "impressions": 61, "position": 9.4},
                {"page": "https://wasfun.lol/zh-TW/champions/yasuo/plan", "clicks": 1, "impressions": 5, "position": 4.0},
                {"page": "https://wasfun.lol/items/3031", "clicks": 3, "impressions": 30, "position": 5.0},
                {"page": "https://wasfun.lol/champions/yasuo", "clicks": 9, "impressions": 99, "position": 5.0},
                {"page": "https://wasfun.lol/augments", "clicks": 9, "impressions": 99, "position": 5.0},
                {"page": "https://wasfun.lol/augments/surge-field?utm_source=x", "clicks": 1, "impressions": 1, "position": 1.0},
            ]

        kept = ss.collect_kept(query, date(2026, 10, 12), date(2026, 12, 19))
        self.assertEqual(kept["paths"], ["/augments/surge-field", "/champions/yasuo/plan", "/items/3031"])
        self.assertEqual(kept["window"], ["2026-10-12", "2026-12-19"])
        self.assertEqual(seen[0]["dataState"], "final")
        self.assertEqual(seen[0]["dimensions"], ["page"])


class TitleComparison(unittest.TestCase):
    def setUp(self):
        self.calls = []

    def query(self, body):
        self.calls.append(body)
        start = date.fromisoformat(body["startDate"])
        after = start > date(2026, 12, 10)
        if body["dimensions"] == ["date"]:
            return [{"date": (start + timedelta(days=i)).isoformat(), "clicks": int(i == 0),
                     "impressions": 10, "position": 7 if after else 8} for i in range(7)]
        return [{"query": "private query", "country": country, "device": device, "position": rank,
                 "clicks": 1, "impressions": shown} for country, device, rank, shown in [
                     ("usa", "MOBILE", 7 if after else 8, 20),
                     ("usa", "DESKTOP", 12 if after else 4, 18),
                     ("can" if after else "fra", "MOBILE", 7, 8),
                     ("deu", "MOBILE" if after else "DESKTOP", 7, 6)]]

    def collect(self, fn=None):
        return ss.collect_title_test(fn or self.query, date(2026, 12, 10), date(2026, 12, 14), 7)

    def test_equal_final_windows_exact_canonicals_and_matched_slices(self):
        result = self.collect()
        self.assertTrue(result["complete"])
        self.assertEqual(len(self.calls), 12)
        self.assertEqual({(b["startDate"], b["endDate"]) for b in self.calls},
                         {("2026-12-03", "2026-12-09"), ("2026-12-15", "2026-12-21")})
        pages = ["weapon-of-destiny", "tickle-monster", "jeweled-gauntlet"]
        for body in self.calls:
            self.assertEqual(body["dataState"], "final")
            self.assertIn(body["dimensions"], (["date"], ["query", "country", "device"]))
            rule, = body["dimensionFilterGroups"][0]["filters"]
            self.assertEqual(rule["dimension"], "page")
            self.assertEqual(rule["operator"], "equals")
            self.assertIn(rule["expression"], ["https://wasfun.lol/augments/" + p for p in pages])
        self.assertEqual([row["path"] for row in result["pages"]], ["/augments/" + p for p in pages])
        for page in result["pages"]:
            self.assertEqual(page["before"]["impressions"], 70)
            self.assertEqual(page["after"]["clicks"], 1)
            self.assertEqual(page["matched"]["before"]["impressions"], 20)
            self.assertEqual(page["matched"]["pairs"], 1)
        self.assertNotIn("private query", json.dumps(result))
        text = ss.render_title_test(result)
        self.assertIn("1.43%", text)
        self.assertIn("Control", text)
        self.assertNotIn("private query", text)

    def test_missing_date_and_suppressed_query_data_are_gaps(self):
        def incomplete(body):
            return self.query(body)[:-1] if body["dimensions"] == ["date"] else []
        report = self.collect(incomplete)
        self.assertFalse(report["complete"])
        self.assertIsNone(report["pages"][0]["before"])
        self.assertIsNone(report["pages"][0]["matched"])
        self.assertIn("Incomplete", ss.render_title_test(report))
        self.assertNotIn("0.00%", ss.render_title_test(report))

    def test_noncomparable_or_reversed_windows_do_not_query(self):
        for observed, days in [(date(2026, 12, 9), 14), (date(2026, 12, 15), 0), (date(2026, 12, 15), 6)]:
            with self.assertRaises(ValueError):
                ss.collect_title_test(self.query, date(2026, 12, 10), observed, days)
        self.assertFalse(self.calls)


if __name__ == "__main__":
    unittest.main()
