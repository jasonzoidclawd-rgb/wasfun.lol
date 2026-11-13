"""CommunityDragon fetch retries (scripts/cdragon_patch_pipeline.py).

CDragon's Cloudflare edge answers 522 when its origin is slow; one 522 among
the ~350 requests of a lane used to abort the whole lane (Update Data run
43351049795 and PBE runs 43325313288 / 43365792697, 2026-11-12/13).
"""

import io
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError

import cdragon_patch_pipeline as pipeline

URL = "https://raw.communitydragon.org/pbe/content-metadata.json"


def _response(body: str):
    resp = io.BytesIO(body.encode("utf-8"))
    resp.headers = {}
    resp.__enter__ = lambda *_: resp
    resp.__exit__ = lambda *_: False
    return resp


class CDragonFetchJsonRetries(unittest.TestCase):
    def test_retries_a_522_then_succeeds(self):
        bad = HTTPError(URL, 522, "<none>", {}, None)
        with patch.object(pipeline, "urlopen", side_effect=[bad, _response('{"version": "16.23"}')]) as opened, \
                patch.object(pipeline, "sleep") as slept:
            self.assertEqual(pipeline._fetch_json(URL), {"version": "16.23"})
        self.assertEqual(opened.call_count, 2)
        slept.assert_called_once_with(pipeline.CDRAGON_RETRY_PAUSES_S[0])

    def test_retries_a_dropped_connection_or_timeout(self):
        with patch.object(
            pipeline,
            "urlopen",
            side_effect=[URLError("connection reset"), TimeoutError("read timed out"), _response("[]")],
        ) as opened, patch.object(pipeline, "sleep"):
            self.assertEqual(pipeline._fetch_json(URL), [])
        self.assertEqual(opened.call_count, 3)

    def test_gives_up_after_the_last_pause(self):
        bad = HTTPError(URL, 522, "<none>", {}, None)
        attempts = len(pipeline.CDRAGON_RETRY_PAUSES_S) + 1
        with patch.object(pipeline, "urlopen", side_effect=[bad] * attempts) as opened, \
                patch.object(pipeline, "sleep"):
            with self.assertRaises(HTTPError):
                pipeline._fetch_json(URL)
        self.assertEqual(opened.call_count, attempts)

    def test_a_404_fails_at_once_so_missing_assets_stay_missing(self):
        missing = HTTPError(URL, 404, "Not Found", {}, None)
        with patch.object(pipeline, "urlopen", side_effect=[missing]) as opened, \
                patch.object(pipeline, "sleep") as slept:
            with self.assertRaises(HTTPError) as caught:
                pipeline._fetch_json(URL)
        self.assertTrue(pipeline._is_missing_asset(caught.exception))
        self.assertEqual(opened.call_count, 1)
        slept.assert_not_called()


if __name__ == "__main__":
    unittest.main()
