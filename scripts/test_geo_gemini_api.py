#!/usr/bin/env python3
"""The Gemini API answer-share run over fake API answers."""

import io
import json
import unittest
import urllib.error

import geo_gemini_api as geo

# The shape of a generateContent answer with Google Search grounding, as the
# API reference documents it. Not recorded from our key: the first scheduled
# run is what checks it, and an answer without groundingMetadata is reported
# as "no web sources", never as "not cited".
GROUNDED = {
    "candidates": [{
        "content": {"parts": [{"text": "Weapon of Destiny gives ... see wasfun.lol for builds."}]},
        "groundingMetadata": {
            "webSearchQueries": ["weapon of destiny aram mayhem"],
            "groundingChunks": [
                {"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/a", "title": "lazyelo.com"}},
                {"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/b", "title": "wasfun.lol"}},
                {"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/c", "title": "lazyelo.com"}},
            ],
        },
    }],
    "modelVersion": "gemini-test-001",
}
UNGROUNDED = {"candidates": [{"content": {"parts": [{"text": "It is a prismatic augment."}]}}]}

QUESTIONS = [
    {"id": "en02", "lang": "en", "q": "what does Weapon of Destiny do in ARAM Mayhem"},
    {"id": "tw10", "lang": "zh-TW", "q": "大混戰 海克斯 查詢 網站 推薦"},
]


def fake_post(answers):
    calls = []

    def post(url, body, headers):
        calls.append((url, body, headers))
        answer = answers[len(calls) - 1]
        if isinstance(answer, Exception):
            raise answer
        return answer

    post.calls = calls
    return post


class GeminiAnswerShareTests(unittest.TestCase):
    def test_row_reads_grounding_sources_in_order_without_duplicates(self):
        row = geo.row_from_answer(QUESTIONS[0], GROUNDED, run=1, at="2026-11-27T10:00:00Z")
        self.assertEqual(row["sites"], ["lazyelo.com", "wasfun.lol"])
        self.assertTrue(row["searched"])
        self.assertTrue(row["wasfun"])
        self.assertEqual(row["rank"], 2)
        self.assertTrue(row["wasfunInAnswerText"])
        self.assertEqual(row["model"], "gemini-test-001")

    def test_answer_without_web_sources_is_not_searched(self):
        row = geo.row_from_answer(QUESTIONS[0], UNGROUNDED, run=1, at="t")
        self.assertEqual((row["searched"], row["wasfun"], row["rank"], row["sites"]), (False, False, None, []))

    def test_run_asks_each_question_with_search_and_key_in_header(self):
        post = fake_post([GROUNDED, UNGROUNDED])
        rows = geo.run(QUESTIONS, "k", runs=1, post=post, sleep=lambda s: None)
        self.assertEqual(len(post.calls), 2)
        url, body, headers = post.calls[0]
        self.assertNotIn("k", url.split("?")[-1] if "?" in url else "")
        self.assertEqual(headers["x-goog-api-key"], "k")
        self.assertEqual(json.loads(body)["tools"], [{"google_search": {}}])
        self.assertEqual([r["id"] for r in rows], ["en02", "tw10"])

    def test_a_failed_question_is_a_gap_not_a_no(self):
        err = urllib.error.HTTPError("u", 429, "Too Many Requests", None, None)
        rows = geo.run(QUESTIONS, "k", runs=1, post=fake_post([err, GROUNDED]), sleep=lambda s: None)
        self.assertEqual(rows[0]["error"], "HTTP 429")
        self.assertIsNone(rows[0]["wasfun"])
        body = geo.render(rows, model="m")
        self.assertIn("引用 wasfun.lol 1/1", body)
        self.assertIn("沒答到（不算進分母）：1 題次", body)
        self.assertIn("  - HTTP 429：en02", body)

    def test_quota_refusals_keep_the_apis_reason_and_stop_after_three_in_a_row(self):
        # The first live run (2026-11-22) got 60 × HTTP 429 and the comment could not say which quota.
        reason = b'{"error": {"code": 429, "message": "Quota exceeded for metric: free_tier_requests, limit: 0, model: m"}}'

        def refused():
            return urllib.error.HTTPError("u", 429, "Too Many Requests", None, io.BytesIO(reason))

        post = fake_post([refused(), refused(), refused()])
        questions = QUESTIONS + [{"id": "cn01", "lang": "zh-CN", "q": "x"}]
        rows = geo.run(questions, "k", runs=2, post=post, sleep=lambda s: None)
        self.assertEqual(len(post.calls), 3)
        self.assertEqual(len(rows), 6)
        self.assertEqual(rows[0]["error"], "HTTP 429 (Quota exceeded for metric: free_tier_requests, limit: 0, model: m)")
        self.assertEqual(rows[3]["error"], "not asked after 3 HTTP 429 in a row")
        body = geo.render(rows, model="m")
        self.assertIn("沒答到（不算進分母）：6 題次", body)
        self.assertIn("  - not asked after 3 HTTP 429 in a row：en02 tw10 cn01", body)

    def test_missing_key_reports_a_gap_without_calls(self):
        body = geo.render([], model=None, missing_key=True)
        self.assertIn("尚未設定 `GEMINI_API_KEY`", body)

    def test_render_counts_by_language_and_keeps_rows_for_later_runs(self):
        rows = geo.run(QUESTIONS, "k", runs=1, post=fake_post([GROUNDED, UNGROUNDED]), sleep=lambda s: None)
        body = geo.render(rows, model="gemini-test-001")
        self.assertIn("- 全部：引用 wasfun.lol 1/2，正文點名 1，第一個來源 0", body)
        self.assertIn("- zh-TW：引用 wasfun.lol 0/1", body)
        self.assertIn("沒上網查：tw10", body)
        self.assertIn("lazyelo.com 1", body)
        marker = body.split("<!-- geo-api-rows ")[1].split(" -->")[0]
        self.assertEqual(len(json.loads(marker)), 2)


if __name__ == "__main__":
    unittest.main()
