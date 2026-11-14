#!/usr/bin/env python3

from __future__ import annotations

import unittest

from safe_http import ResponseLimitError, read_limited_response


class FakeResponse:
    def __init__(self, payload: bytes, content_length: str | None = None):
        self.payload = payload
        self.offset = 0
        self.headers = {}
        if content_length is not None:
            self.headers["Content-Length"] = content_length

    def read(self, size: int) -> bytes:
        chunk = self.payload[self.offset:self.offset + size]
        self.offset += len(chunk)
        return chunk


class SafeHttpTests(unittest.TestCase):
    def test_reads_bounded_payload_in_chunks(self):
        self.assertEqual(read_limited_response(FakeResponse(b"payload"), max_bytes=16), b"payload")

    def test_rejects_declared_oversize_before_reading(self):
        response = FakeResponse(b"ignored", content_length="17")
        with self.assertRaisesRegex(ResponseLimitError, "safety limit"):
            read_limited_response(response, max_bytes=16)
        self.assertEqual(response.offset, 0)

    def test_rejects_streamed_oversize(self):
        with self.assertRaisesRegex(ResponseLimitError, "safety limit"):
            read_limited_response(FakeResponse(b"0123456789"), max_bytes=8)


if __name__ == "__main__":
    unittest.main()


class RetryTruncatedBody(unittest.TestCase):
    def test_a_truncated_body_is_retried(self):
        from http.client import IncompleteRead
        from unittest import mock
        from urllib.request import Request

        import safe_http

        class Good:
            headers: dict = {}

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                return False

        calls = {"n": 0}

        def fake_urlopen(request, timeout):
            calls["n"] += 1
            if calls["n"] == 1:
                raise IncompleteRead(b"par")
            return Good()

        with mock.patch.object(safe_http, "urlopen", fake_urlopen), \
                mock.patch.object(safe_http, "read_limited_response", lambda response, max_bytes: b"ok"), \
                mock.patch.object(safe_http, "sleep", lambda s: None):
            body = safe_http.read_url_with_retries(Request("https://example.invalid/x"), timeout=1, pauses=(0,))
        self.assertEqual(body, b"ok")
        self.assertEqual(calls["n"], 2)
