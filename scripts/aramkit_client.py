"""HTTP transport for ARAMKit's public statistics files (keyless).

The current release is not a JSON file: aramkit.com's page config lists the
data versions, each a dataPath such as `data/16.20-20261013-cc5824b85cfd`.
`fetch_version_payload` reads the page once, picks the newest dataPath (see
aramkit_normalize.data_paths_from_page) and every later request in the refresh
goes to that path, so one refresh never mixes two releases.

Failure policy (the lane promotes nothing when any request ultimately fails):
  403 / 429        AccessDenied at once: ARAMKit (or Cloudflare in front of it)
                   refused us; retrying harder is exactly what its terms forbid.
  5xx, timeouts    bounded exponential backoff, then TransportError.
  404              HttpStatusError(status=404); the lane treats a missing
                   champion file as "no rows", like ARAMGG's.
  other 4xx        HttpStatusError at once.
  non-JSON body    MalformedResponse at once.
  short body       a body shorter than its Content-Length is retried like a
                   timeout (a cut-off transfer), then TransportError.

Bodies are asked for gzip-compressed (Accept-Encoding: gzip) and inflated here;
a server that ignores the header still answers in plain text.

Requests are sequential and paced (one a second by default) with an
identifying User-Agent. Redirects are refused.

Brackets: every file exists under stats/all/ and under stats/high/ (ARAMKit's
high-rank bracket). The champion list and each champion file are read from
both and returned as {"all": ..., "high": ...}; a high-bracket file that is
missing (404) is None, never an error, since the bracket only adds columns.

Per-augment builds: each champion file is followed by its
`champion-details/<id>-single-augments.json` (main bracket only; read
2026-11-13: one row per augment the champion took, each with the same
builds/items layout as the champion file, about 0.5 MB gzip). Only the
SINGLE_AUGMENT_KEEP rows with the most build games are kept, attached to the
main payload as `singleAugments`; the rows themselves are left untouched. A
404 there leaves `singleAugments` None, never an error.
"""

from __future__ import annotations

import gzip
import json
import socket
import time
from typing import Callable
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

from aramgg_client import HttpStatusError, MalformedResponse, TransportError, USER_AGENT
from aramkit_contract import BRACKET, DATA_HOST, HIGH_BRACKET, SITE_URL
from aramkit_normalize import data_paths_from_page, mainstream_augments, newest_data_path


class AccessDenied(TransportError):
    """403/429: the provider refused the lane. Not retried."""


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D401
        return None


_open = build_opener(_NoRedirect).open

VERSION_PAGE = f"{SITE_URL}/en-US"


# Per-augment build rows kept per champion when its champion file names no augments: the ones
# with the most build games. This only bounds the raw archive; the normalizer picks its own.
SINGLE_AUGMENT_KEEP = 16


def keep_main_single_augments(payload: object, wanted: list[str] | None = None) -> object:
    """`{items: [...], builds: [...]}` cut to the `wanted` roster ids (the champion's mainstream
    augments, aramkit_normalize.mainstream_augments), else to the SINGLE_AUGMENT_KEEP whose
    `builds` row has the most games; their `items` rows too. Rows are not changed; anything
    else is returned as it came, for the normalizer to report."""
    if not isinstance(payload, dict) or not isinstance(payload.get("builds"), list):
        return payload
    def games(row: object) -> float:
        n = row.get("sampleCount") if isinstance(row, dict) else None
        return n if isinstance(n, (int, float)) and not isinstance(n, bool) else -1
    if wanted is not None:
        builds = [r for r in payload["builds"] if isinstance(r, dict) and str(r.get("augmentId")) in wanted]
    else:
        builds = sorted(payload["builds"], key=games, reverse=True)[:SINGLE_AUGMENT_KEEP]
    kept = {r.get("augmentId") for r in builds if isinstance(r, dict)}
    items = payload.get("items")
    if isinstance(items, list):
        items = [r for r in items if isinstance(r, dict) and r.get("augmentId") in kept]
    return {**payload, "builds": builds, "items": items}


class AramkitHttpClient:
    """`AramggRawClient` over aramkit.com + data.aramkit.com. Returns parsed JSON, untouched."""

    def __init__(
        self,
        *,
        opener: Callable = _open,
        sleep: Callable[[float], None] = time.sleep,
        monotonic: Callable[[], float] = time.monotonic,
        timeout: float = 30.0,
        max_attempts: int = 3,
        min_interval: float = 1.0,
        bracket: str = BRACKET,
        high_bracket: str | None = HIGH_BRACKET,
        single_augments: bool = True,
    ) -> None:
        self._opener = opener
        self._single_augments = single_augments
        self._sleep = sleep
        self._monotonic = monotonic
        self._timeout = timeout
        self._max_attempts = max_attempts
        self._min_interval = min_interval
        self._last_request: float | None = None
        self._bracket = bracket
        self._high_bracket = high_bracket
        self.data_path: str | None = None
        self.requests_made = 0
        # the ARAMGG lane reports these; keyless files cost nothing
        self.credits_used = 0.0
        self.provider_credits: dict[str, int] = {}

    # ── the four capabilities (AramggRawClient) ────────────────────────────
    def fetch_version_payload(self) -> object:
        """{"page": url, "dataPaths": [...], "dataPath": newest}. The first call
        fixes the dataPath for the rest of the refresh; a later call (the lane
        re-reads the release after the per-champion loop) reports what the page
        says now without moving the refresh to it."""
        html = self._get(VERSION_PAGE, parse=False)
        paths = data_paths_from_page(html)
        newest = newest_data_path(paths)
        if self.data_path is None:
            self.data_path = newest
        return {"page": VERSION_PAGE, "dataPaths": paths, "dataPath": newest}

    def fetch_global_augment_payload(self) -> object:
        return self._get(self._stats_url("augment-rankings.json"))

    def fetch_champion_index_payload(self) -> object:
        return self._both("champion-rankings.json")

    def fetch_champion_detail_payload(self, source_champion_id: str) -> object:
        if not str(source_champion_id).isdigit():
            raise ValueError(f"champion id {source_champion_id!r} is not a Riot numeric key")
        both = self._both(f"champion-details/{source_champion_id}.json")
        if self._single_augments and isinstance(both["all"], dict):
            try:
                single = self._get(self._stats_url(f"champion-details/{source_champion_id}-single-augments.json"))
            except HttpStatusError as exc:
                if exc.status != 404:
                    raise
                single = None
            both["all"]["singleAugments"] = keep_main_single_augments(single, mainstream_augments(both["all"]))
        return both

    def fetch_stats_file(self, file: str, bracket: str | None = None) -> object:
        """Any other file of the release, such as item-rankings.json (aramkit_extras)."""
        return self._get(self._stats_url(file, bracket))

    def _both(self, file: str) -> dict:
        """The file in the main bracket (a 404 there propagates) and in the high bracket (a 404 there is None)."""
        main = self._get(self._stats_url(file))
        high = None
        if self._high_bracket:
            try:
                high = self._get(self._stats_url(file, self._high_bracket))
            except HttpStatusError as exc:
                if exc.status != 404:
                    raise
        return {"all": main, "high": high}

    # ── transport ──────────────────────────────────────────────────────────
    def _stats_url(self, file: str, bracket: str | None = None) -> str:
        if self.data_path is None:
            raise RuntimeError("fetch_version_payload must run first: no dataPath")
        return f"{DATA_HOST}/{self.data_path}/stats/{bracket or self._bracket}/{file}"

    def _pace(self) -> None:
        if self._last_request is not None:
            wait = self._min_interval - (self._monotonic() - self._last_request)
            if wait > 0:
                self._sleep(wait)
        self._last_request = self._monotonic()

    def _get(self, url: str, *, parse: bool = True) -> object:
        accept = "application/json" if parse else "text/html"
        headers = {"Accept": accept, "Accept-Encoding": "gzip", "User-Agent": USER_AGENT}
        last = ""
        for attempt in range(1, self._max_attempts + 1):
            self._pace()
            self.requests_made += 1
            try:
                with self._opener(Request(url, headers=headers, method="GET"), timeout=self._timeout) as resp:
                    body = resp.read()
                    resp_headers = getattr(resp, "headers", None) or {}
                    declared = resp_headers.get("Content-Length")
                    if declared and declared.isdigit() and len(body) < int(declared):
                        raise ConnectionError(f"short body: {len(body)} of {declared} bytes")
                    if (resp_headers.get("Content-Encoding") or "").lower() == "gzip":
                        try:
                            body = gzip.decompress(body)
                        except (OSError, EOFError):
                            raise ConnectionError("gzip body cut off") from None
            except HTTPError as exc:
                if exc.code in (403, 429):
                    raise AccessDenied(f"{url}: HTTP {exc.code}; ARAMKit refused the request (not retried)") from None
                if 500 <= exc.code < 600:
                    last = f"HTTP {exc.code}"
                    if attempt == self._max_attempts:
                        break
                    self._sleep(2 ** attempt)
                    continue
                raise HttpStatusError(f"{url}: HTTP {exc.code}", exc.code) from None
            except (URLError, socket.timeout, TimeoutError, ConnectionError) as exc:
                last = type(exc).__name__
                if attempt == self._max_attempts:
                    break
                self._sleep(2 ** attempt)
                continue
            try:
                text = body.decode("utf-8")
            except UnicodeDecodeError:
                raise MalformedResponse(f"{url}: response is not UTF-8") from None
            if not parse:
                return text
            try:
                return json.loads(text)
            except ValueError:
                raise MalformedResponse(f"{url}: response is not JSON") from None
        raise TransportError(f"{url}: failed after {self._max_attempts} attempts ({last})")
