"""Bounded, fail-closed reads for remote pipeline payloads."""

from __future__ import annotations

import sys
from time import sleep
from typing import Any
from http.client import IncompleteRead
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


MAX_RESPONSE_BYTES = 128 * 1024 * 1024
READ_CHUNK_BYTES = 1024 * 1024
# CommunityDragon's Cloudflare edge answers 522/524 or stalls a read while its
# origin is slow; one unretried request cost three refreshes on 2026-11-13.
RETRY_PAUSES_S = (5, 20, 60)


class ResponseLimitError(ValueError):
    """Raised when an upstream response exceeds the pipeline safety limit."""


def read_limited_response(response: Any, *, max_bytes: int = MAX_RESPONSE_BYTES) -> bytes:
    """Read a response without allowing an unbounded allocation."""
    if max_bytes <= 0:
        raise ValueError("max_bytes must be positive")

    declared = response.headers.get("Content-Length") if hasattr(response, "headers") else None
    if declared is not None:
        try:
            declared_size = int(declared)
        except (TypeError, ValueError) as exc:
            raise ResponseLimitError("response has an invalid Content-Length") from exc
        if declared_size > max_bytes:
            raise ResponseLimitError(
                f"response exceeds {max_bytes} byte safety limit ({declared_size} declared)",
            )

    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = response.read(READ_CHUNK_BYTES)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise ResponseLimitError(
                f"response exceeds {max_bytes} byte safety limit ({total} read)",
            )
        chunks.append(chunk)
    return b"".join(chunks)


def read_url_with_retries(
    request: Request,
    *,
    timeout: float,
    max_bytes: int = MAX_RESPONSE_BYTES,
    pauses: tuple[float, ...] = RETRY_PAUSES_S,
) -> bytes:
    """Read `request`'s body, retrying a 5xx, a dropped connection, a truncated
    body or a timeout after each pause; a 4xx (404 = the asset does not exist)
    fails at once."""
    for pause in (*pauses, None):
        try:
            with urlopen(request, timeout=timeout) as response:
                return read_limited_response(response, max_bytes=max_bytes)
        except (HTTPError, URLError, TimeoutError, ConnectionError, IncompleteRead) as exc:
            transient = not isinstance(exc, HTTPError) or exc.code >= 500
            if not transient or pause is None:
                raise
            print(f"  {request.full_url}: {exc}; retrying in {pause}s", file=sys.stderr, flush=True)
            sleep(pause)
    raise RuntimeError(f"failed to fetch {request.full_url}")
