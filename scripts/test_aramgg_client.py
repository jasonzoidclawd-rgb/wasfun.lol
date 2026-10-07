#!/usr/bin/env python3
"""The ARAMGG transport against a real local HTTP server: auth injection,
failure policy, pacing and credit budget. Never prints the key."""

import io
import json
import os
import threading
import unittest
from contextlib import redirect_stderr, redirect_stdout
from dataclasses import replace
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from aramgg_adapter_contract import AramggEndpointContract, ContractError
from aramgg_client import (
    AramggHttpClient,
    AuthError,
    CreditBudgetExceeded,
    HttpStatusError,
    MalformedResponse,
    PACING_MARGIN,
    MissingKeyError,
    QuotaExhausted,
    RateLimitedError,
    TransportError,
)
from test_aramgg_adapter_contract import confirmed_contract

KEY = "hx_test_not_a_real_key_0123456789"
# the fake server is local: never route it through an environment proxy
for _var in ("no_proxy", "NO_PROXY"):
    os.environ[_var] = ",".join(filter(None, [os.environ.get(_var, ""), "127.0.0.1", "localhost"]))


class Server:
    """Replies from a per-path script: a list of (status, headers, body) used in order."""

    def __init__(self):
        self.script: dict[str, list] = {}
        self.seen: list[dict] = []
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                parts = urlsplit(self.path)
                outer.seen.append({"path": parts.path, "query": parse_qs(parts.query), "headers": {k.lower(): v for k, v in self.headers.items()}})
                queue = outer.script.get(parts.path) or [(200, {}, {"ok": True})]
                status, headers, body = queue.pop(0) if len(queue) > 1 else queue[0]
                if status == "hang":
                    import time
                    time.sleep(2)
                    return
                payload = body if isinstance(body, bytes) else json.dumps(body).encode()
                self.send_response(status)
                for k, v in headers.items():
                    self.send_header(k, v)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(payload)

            def do_HEAD(self):
                parts = urlsplit(self.path)
                outer.seen.append({"path": parts.path, "method": "HEAD", "query": parse_qs(parts.query),
                                   "headers": {k.lower(): v for k, v in self.headers.items()}})
                queue = outer.script.get(parts.path) or [(200, {}, {})]
                status, headers, _ = queue.pop(0) if len(queue) > 1 else queue[0]
                self.send_response(status)
                for k, v in headers.items():
                    self.send_header(k, v)
                self.end_headers()

            def log_message(self, *args):
                pass

        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.httpd.server_port}"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def close(self):
        self.httpd.shutdown()


def contract_for(url: str, **over):
    c = confirmed_contract()
    endpoints = tuple(
        replace(e, path="/champions/{source_champion_id}" if e.capability == "champion-detail" else f"/{e.capability}")
        for e in c.endpoints
    )
    fields = dict(base_url=url, endpoints=endpoints, auth_location="header", auth_name="X-API-Key",
                  auth_value_format="{key}", rate_limit_requests=1000, rate_limit_window_seconds=1,
                  retry_after_header="Retry-After")
    return replace(c, **{**fields, **over})


class Transport(unittest.TestCase):
    def setUp(self):
        self.server = Server()
        self.sleeps: list[float] = []

    def tearDown(self):
        self.server.close()

    def client(self, **over):
        kw = {"sleep": self.sleeps.append, "timeout": 1.0}
        kw.update({k: over.pop(k) for k in list(over) if k in ("credit_budget", "max_attempts", "max_retry_after", "timeout")})
        return AramggHttpClient(contract_for(self.server.url, **over), KEY, **kw)

    def test_header_auth_is_injected_and_payload_returned(self):
        self.server.script["/version"] = [(200, {}, {"patch": "26.19"})]
        self.assertEqual(self.client().fetch_version_payload(), {"patch": "26.19"})
        self.assertEqual(self.server.seen[0]["headers"]["x-api-key"], KEY)

    def test_query_auth_and_bearer_format(self):
        c = self.client(auth_location="query", auth_name="api_key", auth_value_format="{key}")
        c.fetch_champion_detail_payload("157")
        self.assertEqual(self.server.seen[0]["path"], "/champions/157")
        self.assertEqual(self.server.seen[0]["query"]["api_key"], [KEY])
        self.client(auth_name="Authorization", auth_value_format="Bearer {key}").fetch_version_payload()
        self.assertEqual(self.server.seen[1]["headers"]["authorization"], f"Bearer {KEY}")

    def test_key_never_appears_in_errors_or_repr(self):
        self.server.script["/version"] = [(500, {}, {})]
        c = self.client(auth_location="query", auth_name="api_key", max_attempts=2)
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err), self.assertRaises(TransportError) as ctx:
            c.fetch_version_payload()
        for text in (str(ctx.exception), repr(c), out.getvalue(), err.getvalue()):
            self.assertNotIn(KEY, text)
        self.assertIsNone(ctx.exception.__cause__)

    def test_missing_key(self):
        with self.assertRaises(MissingKeyError):
            AramggHttpClient(contract_for(self.server.url), "")
        with self.assertRaises(MissingKeyError):
            AramggHttpClient(replace(contract_for(self.server.url), secret_env_var="ARAMGG_TEST_UNSET_VAR"))

    def test_unconfirmed_contract_refused(self):
        with self.assertRaises(ContractError):
            AramggHttpClient(replace(contract_for(self.server.url), base_url=None), KEY)

    def test_401_and_403_fail_immediately(self):
        for code in (401, 403):
            with self.subTest(code=code):
                self.server.seen.clear()
                self.server.script["/version"] = [(code, {}, {})]
                with self.assertRaises(AuthError):
                    self.client().fetch_version_payload()
                self.assertEqual(len(self.server.seen), 1)
        self.assertEqual(self.sleeps, [])

    def test_429_honours_retry_after_then_succeeds(self):
        self.server.script["/version"] = [(429, {"Retry-After": "7"}, {}), (200, {}, {"v": 1})]
        self.assertEqual(self.client().fetch_version_payload(), {"v": 1})
        self.assertIn(7.0, self.sleeps)

    def test_429_is_bounded(self):
        self.server.script["/version"] = [(429, {"Retry-After": "1"}, {})]
        with self.assertRaises(RateLimitedError):
            self.client(max_attempts=3).fetch_version_payload()
        self.assertEqual(len(self.server.seen), 3)

    def test_429_with_retry_after_beyond_cap_stops(self):
        self.server.script["/version"] = [(429, {"Retry-After": "3600"}, {})]
        with self.assertRaises(RateLimitedError):
            self.client(max_retry_after=60).fetch_version_payload()
        self.assertEqual(len(self.server.seen), 1)

    def test_5xx_bounded_exponential_backoff(self):
        self.server.script["/version"] = [(503, {}, {})]
        with self.assertRaises(TransportError):
            self.client(max_attempts=4).fetch_version_payload()
        self.assertEqual(len(self.server.seen), 4)
        self.assertEqual([s for s in self.sleeps if s >= 1], [2, 4, 8])

    def test_5xx_then_recovery(self):
        self.server.script["/version"] = [(502, {}, {}), (200, {}, {"v": 2})]
        self.assertEqual(self.client().fetch_version_payload(), {"v": 2})

    def test_other_4xx_not_retried(self):
        self.server.script["/version"] = [(404, {}, {})]
        with self.assertRaises(HttpStatusError):
            self.client().fetch_version_payload()
        self.assertEqual(len(self.server.seen), 1)

    def test_malformed_json(self):
        self.server.script["/version"] = [(200, {}, b"<html>not json")]
        with self.assertRaises(MalformedResponse):
            self.client().fetch_version_payload()
        self.assertEqual(len(self.server.seen), 1)

    def test_timeout_is_bounded(self):
        self.server.script["/version"] = [("hang", {}, {})]
        with self.assertRaises(TransportError):
            self.client(max_attempts=2, timeout=0.3).fetch_version_payload()

    def test_network_failure(self):
        c = AramggHttpClient(contract_for("http://127.0.0.1:1"), KEY, sleep=self.sleeps.append, max_attempts=2, timeout=0.5)
        with self.assertRaises(TransportError):
            c.fetch_version_payload()

    def test_undocumented_pagination_fails_closed(self):
        c = contract_for(self.server.url)
        paged = tuple(replace(e, pagination="cursor", max_page_size=100) if e.capability == "champion-index" else e for e in c.endpoints)
        client = AramggHttpClient(replace(c, endpoints=paged), KEY, sleep=self.sleeps.append)
        with self.assertRaises(ContractError):
            client.fetch_champion_index_payload()
        self.assertEqual(self.server.seen, [])

    def test_detail_path_must_take_the_champion_id(self):
        c = contract_for(self.server.url)
        fixed = tuple(replace(e, path="/champions") if e.capability == "champion-detail" else e for e in c.endpoints)
        with self.assertRaises(ContractError):
            AramggHttpClient(replace(c, endpoints=fixed), KEY, sleep=self.sleeps.append).fetch_champion_detail_payload("1")

    def test_credit_budget_stops_before_spending(self):
        c = self.client(credit_budget=2)
        c.fetch_version_payload()
        c.fetch_champion_index_payload()
        with self.assertRaises(CreditBudgetExceeded):
            c.fetch_global_augment_payload()
        self.assertEqual(len(self.server.seen), 2)
        self.assertEqual(c.credits_used, 2)

    def test_retries_are_charged(self):
        self.server.script["/version"] = [(503, {}, {}), (200, {}, {})]
        c = self.client()
        c.fetch_version_payload()
        self.assertEqual(c.credits_used, 2)

    def test_requests_are_paced_to_the_rate_limit(self):
        now = [100.0]
        c = AramggHttpClient(replace(contract_for(self.server.url), rate_limit_requests=2, rate_limit_window_seconds=10),
                             KEY, sleep=self.sleeps.append, monotonic=lambda: now[0])
        c.fetch_version_payload()
        c.fetch_version_payload()
        # just under the documented rate: 2 per 10 s, with the pacing margin
        self.assertEqual(len(self.sleeps), 1)
        self.assertAlmostEqual(self.sleeps[0], PACING_MARGIN * 5.0)


    # ── the documented ARAMGG behaviour ────────────────────────────────────
    CREDITS = {"x-credits-cost": "1", "x-credits-used-today": "12", "x-credits-daily": "200", "x-credits-remaining": "188"}

    def test_documented_credit_headers_are_kept(self):
        self.server.script["/global-augment-stats"] = [(200, self.CREDITS, {"data": []})]
        c = self.client()
        self.assertIsNone(c.credits_remaining)
        c.fetch_global_augment_payload()
        self.assertEqual(c.provider_credits, {"cost": 1, "usedToday": 12, "daily": 200, "remaining": 188})
        self.assertEqual(c.credits_remaining, 188)
        self.assertEqual(c.credit_cost("champion-detail"), 1.0)

    def test_429_with_no_credits_left_is_not_retried(self):
        # the daily quota: it resets at 00:00 UTC, so a retry cannot succeed
        self.server.script["/global-augment-stats"] = [(429, {**self.CREDITS, "x-credits-remaining": "0"}, {"error": "x"})]
        with self.assertRaises(QuotaExhausted):
            self.client().fetch_global_augment_payload()
        self.assertEqual(len(self.server.seen), 1)
        self.assertEqual(self.sleeps, [])

    def test_429_without_retry_after_waits_one_rate_window(self):
        # ARAMGG documents no Retry-After: wait out the 60-second window, then retry
        self.server.script["/version"] = [(429, {}, {"error": "x"}), (200, {}, {"ok": 1})]
        c = self.client(retry_after_header="none", rate_limit_requests=60, rate_limit_window_seconds=60)
        self.assertEqual(c.fetch_version_payload(), {"ok": 1})
        self.assertIn(60.0, self.sleeps)

    def test_redirects_are_refused_and_the_key_is_not_replayed(self):
        self.server.script["/version"] = [(302, {"Location": "/elsewhere"}, {})]
        with self.assertRaises(HttpStatusError) as ctx:
            self.client().fetch_version_payload()
        self.assertEqual(ctx.exception.status, 302)
        self.assertEqual([r["path"] for r in self.server.seen], ["/version"])

    def test_a_key_with_whitespace_is_refused_without_echoing_it(self):
        bad = "hx_live_FAKE\nsecond-line"
        with self.assertRaises(MissingKeyError) as ctx:
            AramggHttpClient(contract_for(self.server.url), bad)
        self.assertNotIn("FAKE", str(ctx.exception))
        self.assertEqual(self.server.seen, [])

    def test_verify_key_is_a_free_head_request(self):
        c = self.client()
        c.verify_key()
        self.assertEqual(self.server.seen[0]["method"], "HEAD")
        self.assertEqual(self.server.seen[0]["path"], "/global-augment-stats")
        self.assertEqual(c.credits_used, 0)
        self.server.script["/global-augment-stats"] = [(401, {}, {})]
        with self.assertRaises(AuthError):
            self.client().verify_key()

    def test_shipped_contract_sends_the_documented_bearer_header(self):
        from aramgg_adapter_contract import CONFIRMED_CONTRACT
        c = AramggHttpClient(replace(CONFIRMED_CONTRACT, base_url=self.server.url), KEY,
                             sleep=self.sleeps.append, timeout=1.0)
        c.fetch_champion_detail_payload("266")
        seen = self.server.seen[0]
        self.assertEqual(seen["path"], "/data/champion-augments/266.json")
        self.assertEqual(seen["headers"]["authorization"], f"Bearer {KEY}")
        self.assertEqual(seen["query"], {})  # the key never rides in the URL


if __name__ == "__main__":
    unittest.main()
