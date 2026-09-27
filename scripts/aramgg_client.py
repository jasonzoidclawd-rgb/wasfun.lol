"""Authenticated HTTP transport for the ARAMGG developer API.

Everything provider-specific comes from a confirmed `AramggApiContract`: base
URL, endpoint paths and methods, where and how the key goes, the Retry-After
header, credit cost, rate limits and pagination. The transport refuses to run
on an unconfirmed contract, so it cannot guess any of them.

Failure policy (the lane promotes nothing when any request ultimately fails):
  401 / 403        AuthError at once; never retried.
  429              QuotaExhausted at once when the response says no credits
                   remain (the quota resets at 00:00 UTC, so a retry cannot
                   help); otherwise a rate limit: wait the documented
                   Retry-After, or one full rate window when none is
                   documented (capped), bounded retries.
  5xx, timeouts    bounded exponential backoff, then TransportError.
  other 4xx        HttpStatusError at once.
  non-JSON body    MalformedResponse at once (a retry returns the same body).

ARAMGG reports credits on every data response (x-credits-cost,
x-credits-used-today, x-credits-daily, x-credits-remaining); the client keeps
the latest values so the lane can refuse a sync that cannot finish today.

The key is read from the environment variable the contract names. It never
appears in exceptions, reprs or URLs this module reports: a key with
whitespace or control characters is refused before any request (the HTTP
library would otherwise quote it in its error), and redirects are refused, so
the key is never replayed to another URL or host.
"""

from __future__ import annotations

import json
import os
import socket
import time
from typing import Callable
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from aramgg_adapter_contract import (
    AramggApiContract,
    AramggEndpointContract,
    ContractError,
    validate_contract_for_ingest,
)

USER_AGENT = "wasfun.lol statistics lane (+https://wasfun.lol)"


class AramggError(Exception):
    """Base class: every transport failure aborts the whole refresh."""


class MissingKeyError(AramggError):
    pass


class AuthError(AramggError):
    pass


class RateLimitedError(AramggError):
    pass


class HttpStatusError(AramggError):
    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


class TransportError(AramggError):
    pass


class MalformedResponse(AramggError):
    pass


class CreditBudgetExceeded(AramggError):
    pass


class QuotaExhausted(RateLimitedError):
    """The provider's daily credits are used up; retrying before its reset cannot succeed."""


class _NoRedirect(HTTPRedirectHandler):
    """No documented endpoint redirects; following one would resend the key."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D401
        return None  # urllib then raises the 3xx as an HTTPError


_open = build_opener(_NoRedirect).open

# Stay under the documented rate: pacing at exactly N per window can put N+1
# requests inside one window at its edges.
PACING_MARGIN = 1.1


CREDIT_HEADERS = {
    "cost": "x-credits-cost",
    "usedToday": "x-credits-used-today",
    "daily": "x-credits-daily",
    "remaining": "x-credits-remaining",
}


def _credit_headers(headers) -> dict[str, int]:
    """The documented credit headers that parse as non-negative integers."""
    out: dict[str, int] = {}
    for name, header in CREDIT_HEADERS.items():
        raw = headers.get(header) if headers is not None else None
        try:
            value = int(str(raw).strip())
        except (TypeError, ValueError):
            continue
        if value >= 0:
            out[name] = value
    return out


def _redacted(url: str) -> str:
    """The URL without its query string (a query-located key must never be reported)."""
    parts = urlsplit(url)
    return urlunsplit((parts.scheme, parts.netloc, parts.path, "", ""))


class AramggHttpClient:
    """`AramggRawClient` over the developer API. Returns parsed JSON, untouched."""

    def __init__(
        self,
        contract: AramggApiContract,
        api_key: str | None = None,
        *,
        opener: Callable = _open,
        sleep: Callable[[float], None] = time.sleep,
        monotonic: Callable[[], float] = time.monotonic,
        timeout: float = 30.0,
        max_attempts: int = 4,
        max_retry_after: float = 120.0,
        credit_budget: float | None = None,
    ) -> None:
        validate_contract_for_ingest(contract)
        key = api_key if api_key is not None else os.environ.get(contract.secret_env_var, "")
        if not key or not key.strip():
            raise MissingKeyError(f"{contract.secret_env_var} is not set")
        key = key.strip()
        if any(ch.isspace() or ord(ch) < 32 or ord(ch) == 127 for ch in key):
            raise MissingKeyError(f"{contract.secret_env_var} contains whitespace or control characters")
        self._key = key
        self.contract = contract
        self._endpoints: dict[str, AramggEndpointContract] = {e.capability: e for e in contract.endpoints}
        self._opener = opener
        self._sleep = sleep
        self._monotonic = monotonic
        self._timeout = timeout
        self._max_attempts = max_attempts
        self._max_retry_after = max_retry_after
        self._credit_budget = credit_budget
        self.credits_used = 0.0
        self.requests_made = 0
        # the provider's own credit report from the latest response that carried one
        self.provider_credits: dict[str, int] = {}
        # pacing: fewer than rate_limit_requests per rate_limit_window_seconds
        self._min_interval = PACING_MARGIN * contract.rate_limit_window_seconds / contract.rate_limit_requests
        self._last_request: float | None = None

    def __repr__(self) -> str:  # never show the key
        return f"AramggHttpClient(base_url={self.contract.base_url!r}, key=<redacted>)"

    # ── the four capabilities (AramggRawClient) ────────────────────────────
    def fetch_version_payload(self) -> object:
        return self._fetch("version")

    def fetch_global_augment_payload(self) -> object:
        return self._fetch("global-augment-stats")

    def fetch_champion_index_payload(self) -> object:
        return self._fetch("champion-index")

    def fetch_champion_detail_payload(self, source_champion_id: str) -> object:
        return self._fetch("champion-detail", {"source_champion_id": source_champion_id})

    def verify_key(self) -> None:
        """Prove the key without spending credits: a HEAD on a keyed data endpoint
        (documented: HEAD needs the key and costs no data credits). AuthError when
        the key is rejected."""
        endpoint = self._endpoints.get("global-augment-stats")
        if endpoint is None:
            raise ContractError("no endpoint for global-augment-stats")
        self._request(endpoint, {}, method="HEAD")

    # ── transport ──────────────────────────────────────────────────────────
    def _fetch(self, capability: str, path_params: dict[str, str] | None = None) -> object:
        endpoint = self._endpoints.get(capability)
        if endpoint is None:
            raise ContractError(f"no endpoint for {capability}")
        if endpoint.pagination != "none":
            # Only documented pagination may be implemented; until then, fail closed.
            raise ContractError(f"{capability}: pagination {endpoint.pagination!r} is not implemented")
        return self._request(endpoint, path_params or {})

    def _url_and_headers(self, endpoint: AramggEndpointContract, path_params: dict[str, str]) -> tuple[str, dict[str, str]]:
        try:
            path = endpoint.path.format(**path_params)  # type: ignore[union-attr]
        except KeyError as exc:
            raise ContractError(f"{endpoint.capability}: path {endpoint.path!r} lacks placeholder {exc}") from None
        if path_params and path == endpoint.path:
            raise ContractError(f"{endpoint.capability}: path {endpoint.path!r} has no placeholder for {sorted(path_params)}")
        url = self.contract.base_url.rstrip("/") + "/" + path.lstrip("/")  # type: ignore[union-attr]
        value = self.contract.auth_value_format.replace("{key}", self._key)  # type: ignore[union-attr]
        headers = {"Accept": "application/json", "User-Agent": USER_AGENT}
        if self.contract.auth_location == "header":
            headers[self.contract.auth_name] = value  # type: ignore[index]
        else:
            url += ("&" if "?" in url else "?") + urlencode({self.contract.auth_name: value})
        return url, headers

    def _pace(self) -> None:
        if self._last_request is not None:
            wait = self._min_interval - (self._monotonic() - self._last_request)
            if wait > 0:
                self._sleep(wait)
        self._last_request = self._monotonic()

    def _charge(self, endpoint: AramggEndpointContract) -> None:
        cost = float(endpoint.credits_per_request or 0)
        if self._credit_budget is not None and self.credits_used + cost > self._credit_budget:
            raise CreditBudgetExceeded(
                f"{endpoint.capability}: {self.credits_used + cost:g} credits would exceed the budget of {self._credit_budget:g}"
            )
        self.credits_used += cost

    def _retry_after(self, exc: HTTPError) -> float | None:
        header = self.contract.retry_after_header
        if not header or header == "none":
            # none documented: wait out one whole rate window before trying again
            return float(self.contract.rate_limit_window_seconds or 0) or None
        raw = exc.headers.get(header) if exc.headers else None
        try:
            return float(raw) if raw is not None else None
        except ValueError:
            return None

    @property
    def credits_remaining(self) -> int | None:
        """What the provider last said is left today (None before any data response)."""
        return self.provider_credits.get("remaining")

    def credit_cost(self, capability: str) -> float:
        endpoint = self._endpoints.get(capability)
        return float(endpoint.credits_per_request or 0) if endpoint else 0.0

    def _request(self, endpoint: AramggEndpointContract, path_params: dict[str, str],
                 method: str | None = None) -> object:
        url, headers = self._url_and_headers(endpoint, path_params)
        method = method or endpoint.method
        where = f"{endpoint.capability} {_redacted(url)}"
        last: str = ""
        for attempt in range(1, self._max_attempts + 1):
            if method != "HEAD":  # documented: HEAD consumes no data credits
                self._charge(endpoint)
            self._pace()
            self.requests_made += 1
            try:
                with self._opener(Request(url, headers=headers, method=method), timeout=self._timeout) as resp:
                    body = resp.read()
                    self.provider_credits.update(_credit_headers(resp.headers))
            except HTTPError as exc:
                if exc.code in (401, 403):
                    raise AuthError(f"{where}: HTTP {exc.code}; the key was rejected (not retried)") from None
                if exc.code == 429:
                    self.provider_credits.update(_credit_headers(exc.headers))
                    if _credit_headers(exc.headers).get("remaining") == 0:
                        raise QuotaExhausted(
                            f"{where}: HTTP 429 with no credits left today (resets 00:00 UTC; not retried)") from None
                    wait = self._retry_after(exc)
                    last = f"HTTP 429 (Retry-After {wait})"
                    if attempt == self._max_attempts:
                        raise RateLimitedError(f"{where}: still rate-limited after {attempt} attempts") from None
                    if wait is not None and wait > self._max_retry_after:
                        raise RateLimitedError(f"{where}: Retry-After {wait:g}s exceeds the {self._max_retry_after:g}s cap") from None
                    self._sleep(wait if wait is not None else 2 ** attempt)
                    continue
                if 500 <= exc.code < 600:
                    last = f"HTTP {exc.code}"
                    if attempt == self._max_attempts:
                        break
                    self._sleep(2 ** attempt)
                    continue
                raise HttpStatusError(f"{where}: HTTP {exc.code}", exc.code) from None
            except ValueError:
                # a request the HTTP library refuses to build; its message may quote a header
                raise TransportError(f"{where}: the request could not be sent (details withheld)") from None
            except (URLError, socket.timeout, TimeoutError, ConnectionError) as exc:
                last = type(exc).__name__
                if attempt == self._max_attempts:
                    break
                self._sleep(2 ** attempt)
                continue
            if method == "HEAD":
                return None
            try:
                return json.loads(body.decode("utf-8"))
            except (UnicodeDecodeError, ValueError):
                raise MalformedResponse(f"{where}: response is not JSON") from None
        raise TransportError(f"{where}: failed after {self._max_attempts} attempts ({last})")
