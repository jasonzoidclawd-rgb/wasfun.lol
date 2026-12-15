#!/usr/bin/env python3
"""The Gemini API answer-share run over fake API answers."""

import copy
import io
import json
import os
import tempfile
import unittest
import urllib.error
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import geo_gemini_api as geo

# The shape of a generateContent answer with Google Search grounding, as the
# API reference documents it. Not recorded from our key: the first scheduled
# run is what checks it, and an answer without groundingMetadata is reported
# as "no web sources", never as "not cited".
GROUNDED = {
    "candidates": [{
        "finishReason": "STOP",
        "content": {"parts": [{"text": "Weapon of Destiny gives ... see wasfun.lol for builds."}]},
        "groundingMetadata": {
            "webSearchQueries": ["weapon of destiny aram mayhem"],
            "groundingChunks": [
                {"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/a", "title": "lazyelo.com"}},
                {"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/b", "title": "wasfun.lol"}},
                {"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/c", "title": "lazyelo.com"}},
            ],
            "groundingSupports": [
                {"segment": {"startIndex": 31, "endIndex": 41}, "groundingChunkIndices": [1]},
                {"segment": {"endIndex": 18}, "groundingChunkIndices": [2, 0]},
            ],
        },
    }],
    "modelVersion": "gemini-test-001",
}
UNGROUNDED = {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "It is a prismatic augment."}]}}]}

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
        self.assertEqual(row["citedSites"], ["lazyelo.com", "wasfun.lol"])
        self.assertTrue(row["wasfunCited"])
        self.assertTrue(row["wasfunInAnswerText"])
        self.assertEqual(row["model"], "gemini-test-001")

    def test_answer_without_web_sources_is_not_searched(self):
        row = geo.row_from_answer(QUESTIONS[0], UNGROUNDED, run=1, at="t")
        self.assertEqual((row["searched"], row["wasfun"], row["rank"], row["sites"]), (False, False, None, []))
        self.assertIsNone(row["wasfunCited"])

    def test_retrieved_web_source_is_not_a_citation_without_a_claim(self):
        answer = copy.deepcopy(GROUNDED)
        metadata = answer["candidates"][0]["groundingMetadata"]
        metadata["groundingSupports"] = [{"segment": {"endIndex": 18}, "groundingChunkIndices": [0]}]
        row = geo.row_from_answer(QUESTIONS[0], answer, run=1, at="t")
        self.assertTrue(row["wasfun"])  # historical list metric stays available in the marker
        self.assertFalse(row["wasfunCited"])
        self.assertEqual(row["citedSites"], ["lazyelo.com"])
        self.assertIn("引用 wasfun.lol 0/1", geo.render([row], model="m"))
        del metadata["groundingSupports"]
        row = geo.row_from_answer(QUESTIONS[0], answer, run=1, at="t")
        self.assertIsNone(row["wasfunCited"])
        self.assertIn("沒有可判讀的網頁引用", geo.render([row], model="m"))

    def test_repeated_opportunities_require_comparable_citations_in_every_round(self):
        other = copy.deepcopy(GROUNDED)
        other["candidates"][0]["groundingMetadata"]["groundingSupports"].pop(0)
        rows = geo.run(QUESTIONS, "k", post=fake_post([other, other, other, UNGROUNDED]), sleep=lambda _: None)
        body = geo.render(rows, model="m")
        self.assertIn("每輪都只引用其他網站的題號：en02\n", body)
        self.assertNotIn("每輪都只引用其他網站", geo.render(rows[:2], model="m"))
        rows[2] = geo.row_from_answer(QUESTIONS[0], GROUNDED, run=2, at="t")
        self.assertNotIn("每輪都只引用其他網站", geo.render(rows, model="m"))

    def test_ambiguous_web_attribution_is_not_scored_as_a_loss_or_a_first(self):
        answer = copy.deepcopy(GROUNDED)
        metadata = answer["candidates"][0]["groundingMetadata"]
        metadata["groundingChunks"][1]["web"]["title"] = "Unknown article title"
        row = geo.row_from_answer(QUESTIONS[0], answer, run=1, at="t")
        self.assertIsNone(row["wasfunCited"])
        self.assertFalse(row["wasfun"])
        metadata["groundingSupports"] = [{"groundingChunkIndices": [0]}]
        self.assertIsNone(geo.row_from_answer(QUESTIONS[0], answer, run=1, at="t")["wasfunCited"])

    def test_legacy_quota_rows_are_skips_and_never_score_as_zero(self):
        rows = [{"id": "en02", "error": "HTTP 429", "wasfun": None},
                {"id": "tw10", "error": "not asked after 3 HTTP 429 in a row", "wasfun": None}]
        body = geo.render(rows, model="m")
        self.assertIn("已送出 1 題次，未送出 1 題次", body)
        self.assertNotIn("0/0", body)

    def test_chunk_indices_address_original_array_and_order_follows_the_text(self):
        answer = copy.deepcopy(GROUNDED)
        metadata = answer["candidates"][0]["groundingMetadata"]
        metadata["groundingChunks"][0] = {"maps": {"title": "unrelated"}}
        metadata["groundingSupports"] = [
            {"segment": {"startIndex": 31, "endIndex": 41}, "groundingChunkIndices": [2]},
            {"segment": {"endIndex": 18}, "groundingChunkIndices": [0, 1, 1]},
        ]
        row = geo.row_from_answer(QUESTIONS[0], answer, run=1, at="t")
        self.assertEqual(row["sites"], ["wasfun.lol", "lazyelo.com"])
        self.assertEqual(row["citedSites"], ["wasfun.lol", "lazyelo.com"])
        self.assertIn("首個引用 1", geo.render([row], model="m"))
        metadata["groundingSupports"] = [{"groundingChunkIndices": [True, -2, "1", 3, 0]}]
        self.assertIsNone(geo.row_from_answer(QUESTIONS[0], answer, run=1, at="t")["wasfunCited"])

    def test_hosts_are_exact_and_direct_uris_take_precedence_over_misleading_titles(self):
        for web, expected in [
            ({"uri": "https://www.WASFUN.lol./augments/one", "title": "Some article"}, True),
            ({"uri": "https://elsewhere.test/path/wasfun.lol", "title": "wasfun.lol"}, False),
            ({"uri": "https://wasfun.lol.evil.test"}, False),
            ({"uri": "https://notwasfun.lol"}, False),
            ({"uri": "https://wasfun.lol@other.test/"}, False),
            ({"title": "WasFun.LOL"}, True),
            ({"title": "wasfun.lol review"}, None),
            ({"uri": "https://[bad", "title": "wasfun.lol"}, None),
            ({"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/xyz",
              "title": "Best wasfun.lol builds"}, None),
        ]:
            with self.subTest(web=web):
                answer = copy.deepcopy(GROUNDED)
                candidate = answer["candidates"][0]
                candidate["content"]["parts"][0]["text"] = "See notwasfun.lol or wasfun.lol.example."
                metadata = candidate["groundingMetadata"]
                metadata["groundingChunks"] = [{"web": web}]
                metadata["groundingSupports"] = [{"segment": {"endIndex": 15}, "groundingChunkIndices": [0]}]
                row = geo.row_from_answer(QUESTIONS[0], answer, run=1, at="t")
                self.assertIs(row["wasfunCited"], expected)
                self.assertFalse(row["wasfunInAnswerText"])

    def test_blocked_empty_thought_and_incomplete_answers_never_count(self):
        invalid = [
            {}, {"promptFeedback": {"blockReason": "SAFETY"}}, {"candidates": []},
            {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "  "}]}}]},
            {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"thought": True, "text": "wasfun.lol"}]}}]},
            {"candidates": [{"finishReason": "MAX_TOKENS", "content": {"parts": [{"text": "partial"}]}}]},
            {"candidates": [{"content": {"parts": [{"text": "no end marker"}]}}]},
        ]
        for answer in invalid:
            with self.subTest(answer=answer):
                row = geo.row_from_answer(QUESTIONS[0], answer, run=1, at="t")
                self.assertIsNone(row["wasfun"])
                self.assertTrue(row["error"])
                self.assertNotIn("answer", row)
                self.assertNotIn("0/0", geo.render([row], model="m"))

    def test_search_evidence_does_not_require_a_returned_source(self):
        answer = copy.deepcopy(UNGROUNDED)
        answer["candidates"][0]["groundingMetadata"] = {"webSearchQueries": ["q"]}
        row = geo.row_from_answer(QUESTIONS[0], answer, run=1, at="t")
        self.assertTrue(row["searched"])
        self.assertIsNone(row["wasfunCited"])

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

    def test_quota_refusals_stop_after_three_in_a_row_and_do_not_score_as_zero(self):
        # The first live run (2026-11-22) got 60 × HTTP 429 and the comment could not say which quota.
        reason = b'{"error": {"code": 429, "status": "RESOURCE_EXHAUSTED", "message": "DO_NOT_PUBLISH"}}'

        def refused():
            return urllib.error.HTTPError("u", 429, "Too Many Requests", None, io.BytesIO(reason))

        post = fake_post([refused(), refused(), refused()])
        questions = QUESTIONS + [{"id": "cn01", "lang": "zh-CN", "q": "x"}]
        rows = geo.run(questions, "k", runs=2, post=post, sleep=lambda s: None)
        self.assertEqual(len(post.calls), 3)
        self.assertEqual(len(rows), 6)
        self.assertEqual(rows[0]["error"], "HTTP 429 (RESOURCE_EXHAUSTED)")
        self.assertEqual(rows[3]["error"], "not asked after 3 HTTP 429 in a row")
        body = geo.render(rows, model="m")
        self.assertNotIn("DO_NOT_PUBLISH", body)
        self.assertNotIn("0/0", body)
        self.assertIn("沒有取得完整答案", body)
        self.assertIn("已送出 3", body)
        self.assertIn("未送出 3", body)
        self.assertIn("沒答到（不算進分母）：6 題次", body)
        self.assertIn("  - not asked after 3 HTTP 429 in a row：en02 tw10 cn01", body)

    def test_respects_retry_after_without_retrying_a_prompt_or_raising_the_call_budget(self):
        refused = urllib.error.HTTPError("u", 429, "slow down", {"Retry-After": "32"}, None)
        post, pauses = fake_post([refused, GROUNDED]), []
        rows = geo.run(QUESTIONS, "k", runs=1, post=post, sleep=pauses.append)
        self.assertEqual(len(post.calls), 2)
        self.assertEqual(pauses, [32])
        self.assertIsNone(rows[0]["wasfun"])
        self.assertTrue(rows[1]["wasfunCited"])
        refused = urllib.error.HTTPError("u", 429, "stop", {"Retry-After": "7200"}, None)
        post, pauses = fake_post([refused]), []
        rows = geo.run(QUESTIONS, "k", runs=1, post=post, sleep=pauses.append)
        self.assertEqual(len(post.calls), 1)
        self.assertEqual(pauses, [])
        self.assertTrue(rows[1]["skipped"])

    def test_zero_limit_stops_immediately_and_keeps_only_quota_diagnostics(self):
        reason = b'{"error":{"message":"Quota exceeded for metric: free_tier_requests, limit: 0, model: m"}}'
        post = fake_post([urllib.error.HTTPError("u", 429, "stop", {}, io.BytesIO(reason))])
        rows = geo.run(QUESTIONS, "k", runs=1, post=post, sleep=lambda _: None)
        self.assertEqual(len(post.calls), 1)
        self.assertIn("limit: 0", rows[0]["error"])
        self.assertTrue(rows[1]["skipped"])

    def test_unavailable_model_and_access_errors_do_not_spend_the_rest_of_the_round(self):
        for code in (401, 403, 404):
            with self.subTest(code=code):
                post = fake_post([urllib.error.HTTPError("u", code, "unavailable", None, None)])
                rows = geo.run(QUESTIONS, "k", runs=2, post=post, sleep=lambda _: None)
                self.assertEqual(len(post.calls), 1)
                self.assertEqual(sum(bool(r.get("skipped")) for r in rows), 3)

    def test_an_http_date_retry_after_is_never_ignored(self):
        retry = {"Retry-After": "Wed, 16 Dec 2099 12:00:00 GMT"}
        post = fake_post([urllib.error.HTTPError("u", 429, "stop", retry, None)])
        geo.run(QUESTIONS, "k", runs=1, post=post, sleep=lambda _: None)
        self.assertEqual(len(post.calls), 1)

    def test_missing_key_reports_a_gap_without_calls(self):
        body = geo.render([], model=None, missing_key=True)
        self.assertIn("尚未設定 `GEMINI_API_KEY`", body)

    def test_missing_key_leaves_a_summary_without_payload_or_secrets(self):
        with tempfile.TemporaryDirectory() as folder:
            summary, out = Path(folder) / "summary", Path(folder) / "report"
            with patch.dict(os.environ, {"GITHUB_STEP_SUMMARY": str(summary), "GEMINI_API_KEY": ""}):
                with redirect_stdout(io.StringIO()) as log:
                    self.assertEqual(geo.main(["--out", str(out)]), 0)
            self.assertIn("::warning::", log.getvalue())
            self.assertIn("尚未設定", summary.read_text())
            self.assertNotIn(geo.MARKER, summary.read_text())
            self.assertTrue(out.is_file())

    def test_render_counts_by_language_and_keeps_rows_for_later_runs(self):
        rows = geo.run(QUESTIONS, "k", runs=1, post=fake_post([GROUNDED, UNGROUNDED]), sleep=lambda s: None)
        body = geo.render(rows, model="gemini-test-001")
        self.assertIn("- 全部：引用 wasfun.lol 1/1，首個引用 0", body)
        self.assertIn("正文點名 1/2", body)
        self.assertIn("- zh-TW：沒有可判讀的網頁引用", body)
        self.assertIn("未見搜尋紀錄：tw10", body)
        self.assertIn("lazyelo.com 1", body)
        marker = body.split("<!-- geo-api-rows ")[1].split(" -->")[0]
        self.assertEqual(len(json.loads(marker)), 2)


if __name__ == "__main__":
    unittest.main()
