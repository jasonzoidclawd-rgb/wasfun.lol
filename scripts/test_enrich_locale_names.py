"""Data Dragon fetch retries (scripts/enrich_locale_names.py)."""

import io
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError

import enrich_locale_names

URL = f"{enrich_locale_names.DDRAGON}/api/versions.json"


def _response(body: str):
    resp = io.BytesIO(body.encode("utf-8"))
    resp.__enter__ = lambda *_: resp
    resp.__exit__ = lambda *_: False
    return resp


class FetchJsonRetries(unittest.TestCase):
    def test_retries_a_503_then_succeeds(self):
        bad = HTTPError(URL, 503, "Service Unavailable", {}, None)
        with patch.object(enrich_locale_names, "urlopen", side_effect=[bad, _response('["16.22.1"]')]) as opened, \
                patch.object(enrich_locale_names, "sleep") as slept:
            self.assertEqual(enrich_locale_names.fetch_json(URL), ["16.22.1"])
        self.assertEqual(opened.call_count, 2)
        slept.assert_called_once_with(enrich_locale_names.DDRAGON_RETRY_PAUSES_S[0])

    def test_retries_a_dropped_connection(self):
        dropped = URLError("connection reset")
        with patch.object(enrich_locale_names, "urlopen", side_effect=[dropped, _response("{}")]) as opened, \
                patch.object(enrich_locale_names, "sleep"):
            self.assertEqual(enrich_locale_names.fetch_json(URL), {})
        self.assertEqual(opened.call_count, 2)

    def test_gives_up_after_the_last_pause(self):
        bad = HTTPError(URL, 503, "Service Unavailable", {}, None)
        attempts = len(enrich_locale_names.DDRAGON_RETRY_PAUSES_S) + 1
        with patch.object(enrich_locale_names, "urlopen", side_effect=[bad] * attempts) as opened, \
                patch.object(enrich_locale_names, "sleep"):
            with self.assertRaises(HTTPError):
                enrich_locale_names.fetch_json(URL)
        self.assertEqual(opened.call_count, attempts)

    def test_a_404_fails_at_once(self):
        missing = HTTPError(URL, 404, "Not Found", {}, None)
        with patch.object(enrich_locale_names, "urlopen", side_effect=[missing]) as opened, \
                patch.object(enrich_locale_names, "sleep") as slept:
            with self.assertRaises(HTTPError):
                enrich_locale_names.fetch_json(URL)
        self.assertEqual(opened.call_count, 1)
        slept.assert_not_called()


if __name__ == "__main__":
    unittest.main()
