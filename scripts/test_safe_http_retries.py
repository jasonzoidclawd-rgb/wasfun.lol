"""Retried reads for every CommunityDragon fetcher (scripts/safe_http.py).

Update Data runs 426-428 (2026-11-13) each died on one CommunityDragon request:
a 522 in cdragon_patch_pipeline.py, then a 30 s read timeout in
scrape_community_dragon.py. Every CDragon fetcher on the refresh path now reads
through read_url_with_retries.
"""

import io
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from urllib.request import Request

import safe_http

URL = "https://raw.communitydragon.org/latest/content-metadata.json"
SCRIPTS = Path(__file__).resolve().parent
CDRAGON_FETCHERS = (
    "build_headliners.py",  # via scrape_mayhem_augments_cdragon.fetch_json
    "check_roster_coverage.py",
    "fetch_alias_sources.py",
    "patch_text_locales.py",
    "scrape_base_stats.py",
    "scrape_community_dragon.py",
    "scrape_mayhem_augments_cdragon.py",
)


def _response(body: bytes):
    resp = io.BytesIO(body)
    resp.headers = {}
    resp.__enter__ = lambda *_: resp
    resp.__exit__ = lambda *_: False
    return resp


class ReadUrlWithRetries(unittest.TestCase):
    def test_retries_a_read_timeout_then_succeeds(self):
        with patch.object(safe_http, "urlopen", side_effect=[TimeoutError("The read operation timed out"), _response(b"{}")]) as opened, \
                patch.object(safe_http, "sleep") as slept:
            self.assertEqual(safe_http.read_url_with_retries(Request(URL), timeout=30), b"{}")
        self.assertEqual(opened.call_count, 2)
        slept.assert_called_once_with(safe_http.RETRY_PAUSES_S[0])

    def test_retries_5xx_and_dropped_connections(self):
        side = [HTTPError(URL, 522, "<none>", {}, None), URLError("reset"), ConnectionResetError(), _response(b"[]")]
        with patch.object(safe_http, "urlopen", side_effect=side) as opened, patch.object(safe_http, "sleep"):
            self.assertEqual(safe_http.read_url_with_retries(Request(URL), timeout=30), b"[]")
        self.assertEqual(opened.call_count, 4)

    def test_gives_up_after_the_last_pause(self):
        attempts = len(safe_http.RETRY_PAUSES_S) + 1
        with patch.object(safe_http, "urlopen", side_effect=[TimeoutError()] * attempts) as opened, \
                patch.object(safe_http, "sleep"):
            with self.assertRaises(TimeoutError):
                safe_http.read_url_with_retries(Request(URL), timeout=30)
        self.assertEqual(opened.call_count, attempts)

    def test_a_4xx_fails_at_once(self):
        with patch.object(safe_http, "urlopen", side_effect=[HTTPError(URL, 404, "Not Found", {}, None)]) as opened, \
                patch.object(safe_http, "sleep") as slept:
            with self.assertRaises(HTTPError):
                safe_http.read_url_with_retries(Request(URL), timeout=30)
        self.assertEqual(opened.call_count, 1)
        slept.assert_not_called()

    def test_the_size_limit_still_applies(self):
        with patch.object(safe_http, "urlopen", side_effect=[_response(b"x" * 11)]), patch.object(safe_http, "sleep"):
            with self.assertRaises(safe_http.ResponseLimitError):
                safe_http.read_url_with_retries(Request(URL), timeout=30, max_bytes=10)


class EveryCDragonFetcherRetries(unittest.TestCase):
    def test_no_cdragon_fetcher_opens_urls_without_retries(self):
        for name in CDRAGON_FETCHERS:
            source = (SCRIPTS / name).read_text(encoding="utf-8")
            with self.subTest(script=name):
                self.assertNotIn("urlopen(", source)


if __name__ == "__main__":
    unittest.main()
