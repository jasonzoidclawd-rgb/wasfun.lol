#!/usr/bin/env python3
"""Internal ARAMGG adapter contract for Broadcast phase 4.

This module deliberately contains NO network implementation.

The authenticated ARAMGG developer contract is still required for endpoint
paths, auth header format, credit/rate limits, source units, denominator
semantics, and redistribution terms. Those values are represented as explicit
None placeholders and validation refuses to mark the contract implementation-
ready until they are filled from ARAMGG documentation or written confirmation.

Downstream code should depend on the normalized dataclasses in this file, not
on ARAMGG's raw JSON shape.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta, timezone
from typing import Literal, Protocol, Sequence, get_args

from patch_version import is_patch

RateScale = Literal["fraction-0-1", "percent-0-100"]
AugmentAvailability = Literal["live", "retired", "unknown"]
AugmentWinRateSemantics = Literal["champion-specific", "global-copy", "mixed", "unknown"]


@dataclass(frozen=True)
class AramggEndpointContract:
    """One authenticated developer endpoint.

    Every nullable field is intentionally unconfirmed as of 2026-09-27.
    """

    capability: str
    path: str | None = None
    method: Literal["GET", "POST"] | None = None
    credits_per_request: float | None = None
    # Use max_page_size=0 when the endpoint is explicitly non-paginated.
    max_page_size: int | None = None
    # Exact mechanism or the literal "none".
    pagination: str | None = None
    response_schema_reference: str | None = None


@dataclass(frozen=True)
class AramggRightsContract:
    """Terms that affect what wasfun.lol may store and publish."""

    internal_persistent_storage_allowed: bool | None = None
    public_display_of_raw_rates_allowed: bool | None = None
    derived_statistics_allowed: bool | None = None
    historical_snapshots_allowed: bool | None = None
    required_attribution: str | None = None
    # seconds, or the literal "none" when the terms set no TTL
    cache_ttl_seconds: int | Literal["none"] | None = None
    prohibited_uses: tuple[str, ...] | None = None
    redistribution_terms_reference: str | None = None
    cache_policy: str | None = None


@dataclass(frozen=True)
class AramggApiContract:
    """Developer-contract facts required before the adapter can fetch."""

    # Confirmed from ARAMGG-owned public material.
    secret_env_var: str = "ARAMGG_DATA_API_KEY"
    developer_portal: str = "https://data.dtodo.cn/developer.html"

    # UNCONFIRMED: authenticated developer documentation must fill these.
    base_url: str | None = None
    # Authentication may be a header or query parameter; do not assume either.
    auth_location: Literal["header", "query"] | None = None
    auth_name: str | None = None
    # Exact value syntax, e.g. "Bearer {key}" or "{key}". Never infer it.
    auth_value_format: str | None = None

    rate_limit_requests: int | None = None
    rate_limit_window_seconds: int | None = None
    rate_limit_scope: str | None = None
    # Use the literal string "none" only if the developer contract explicitly
    # says there is no separate burst/concurrency cap.
    burst_limit: int | Literal["none"] | None = None
    max_concurrency: int | Literal["none"] | None = None
    # Header name or the literal "none" if ARAMGG documents no Retry-After.
    retry_after_header: str | None = None
    rate_limit_429_behavior: str | None = None
    credit_failure_charging_semantics: str | None = None

    source_rate_scale: RateScale | None = None

    global_augment_win_rate_denominator: str | None = None
    global_augment_pick_rate_denominator: str | None = None
    champion_win_rate_denominator: str | None = None
    champion_pick_rate_denominator: str | None = None
    champion_augment_win_rate_denominator: str | None = None
    champion_augment_pick_rate_denominator: str | None = None
    champion_augment_games_semantics: str | None = None
    global_augment_suppression_semantics: str | None = None
    champion_augment_suppression_semantics: str | None = None

    population_region: str | None = None
    population_queue: str | None = None
    observation_timestamp_semantics: str | None = None
    patch_semantics: str | None = None
    data_version_semantics: str | None = None

    endpoints: tuple[AramggEndpointContract, ...] = field(default_factory=tuple)
    rights: AramggRightsContract = field(default_factory=AramggRightsContract)


# Provider-specific raw payloads intentionally remain opaque. The network
# implementation parses them and emits only normalized records below.
class AramggRawClient(Protocol):
    def fetch_version_payload(self) -> object: ...

    def fetch_global_augment_payload(self) -> object: ...

    def fetch_champion_index_payload(self) -> object: ...

    def fetch_champion_detail_payload(self, source_champion_id: str) -> object: ...


@dataclass(frozen=True)
class Observation:
    patch: str
    observed_at: str
    data_version: str | None
    provider: str = "aramgg"


@dataclass(frozen=True)
class NormalizedGlobalAugment:
    source_id: str
    source_name: str
    rarity: Literal["prismatic", "gold", "silver"]
    availability: AugmentAvailability
    win_rate_pct: float
    pick_rate_pct: float
    games: int | None = None


@dataclass(frozen=True)
class NormalizedChampionAugment:
    source_augment_id: str
    rarity: Literal["prismatic", "gold", "silver"]
    win_rate_pct: float
    pick_rate_pct: float | None
    games: int | None
    wins: int | None
    win_rate_semantics: AugmentWinRateSemantics


@dataclass(frozen=True)
class NormalizedChampion:
    source_champion_id: str
    win_rate_pct: float
    pick_rate_pct: float | None
    games: int | None
    augments: tuple[NormalizedChampionAugment, ...]
    # the provider's display name, when it gives one (used only to join to our roster)
    source_champion_name: str | None = None


@dataclass(frozen=True)
class NormalizedAramggBatch:
    observation: Observation
    global_augments: tuple[NormalizedGlobalAugment, ...]
    champions: tuple[NormalizedChampion, ...]


RARITIES: tuple[str, ...] = ("prismatic", "gold", "silver")


@dataclass(frozen=True)
class DroppedRows:
    """What drop_zero_game_rows removed, for the feed's provenance."""
    global_augments: tuple[str, ...] = ()
    champions: tuple[str, ...] = ()
    champion_augments: tuple[tuple[str, str], ...] = ()

    @property
    def total(self) -> int:
        return len(self.global_augments) + len(self.champions) + len(self.champion_augments)


def drop_zero_game_rows(batch: "NormalizedAramggBatch") -> tuple["NormalizedAramggBatch", DroppedRows]:
    """A rate over zero games is not an observation. Normalizers call this before
    validation: such rows are removed (and reported), never promoted. A champion
    with zero games goes with all its rows. `games=None` (not published) is kept;
    validation decides what a missing denominator allows."""
    globals_kept = tuple(r for r in batch.global_augments if r.games != 0)
    champions_kept = []
    dropped_aug: list[tuple[str, str]] = []
    for champion in batch.champions:
        if champion.games == 0:
            continue
        rows = tuple(r for r in champion.augments if r.games != 0)
        dropped_aug += [(champion.source_champion_id, r.source_augment_id) for r in champion.augments if r.games == 0]
        champions_kept.append(replace(champion, augments=rows))
    dropped = DroppedRows(
        global_augments=tuple(r.source_id for r in batch.global_augments if r.games == 0),
        champions=tuple(c.source_champion_id for c in batch.champions if c.games == 0),
        champion_augments=tuple(dropped_aug),
    )
    return replace(batch, global_augments=globals_kept, champions=tuple(champions_kept)), dropped


class ContractError(ValueError):
    pass


class BatchValidationError(ValueError):
    pass


def _unconfirmed(value: object) -> bool:
    """None, a blank string, NaN, or a bool standing in for a number or text all
    count as unconfirmed: none of them is a documented answer."""
    if value is None or isinstance(value, bool):
        return True
    if isinstance(value, str):
        return not value.strip()
    if isinstance(value, float):
        return math.isnan(value)
    return False


def contract_missing_fields(contract: AramggApiContract) -> list[str]:
    """Return contract facts that still block production network ingestion."""

    missing: list[str] = []

    simple = {
        "base_url": contract.base_url,
        "auth_location": contract.auth_location,
        "auth_name": contract.auth_name,
        "auth_value_format": contract.auth_value_format,
        "rate_limit_requests": contract.rate_limit_requests,
        "rate_limit_window_seconds": contract.rate_limit_window_seconds,
        "rate_limit_scope": contract.rate_limit_scope,
        "burst_limit": contract.burst_limit,
        "max_concurrency": contract.max_concurrency,
        "retry_after_header": contract.retry_after_header,
        "rate_limit_429_behavior": contract.rate_limit_429_behavior,
        "credit_failure_charging_semantics": contract.credit_failure_charging_semantics,
        "source_rate_scale": contract.source_rate_scale,
        "global_augment_win_rate_denominator": contract.global_augment_win_rate_denominator,
        "global_augment_pick_rate_denominator": contract.global_augment_pick_rate_denominator,
        "champion_win_rate_denominator": contract.champion_win_rate_denominator,
        "champion_pick_rate_denominator": contract.champion_pick_rate_denominator,
        "champion_augment_win_rate_denominator": contract.champion_augment_win_rate_denominator,
        "champion_augment_pick_rate_denominator": contract.champion_augment_pick_rate_denominator,
        "champion_augment_games_semantics": contract.champion_augment_games_semantics,
        "global_augment_suppression_semantics": contract.global_augment_suppression_semantics,
        "champion_augment_suppression_semantics": contract.champion_augment_suppression_semantics,
        "population_region": contract.population_region,
        "population_queue": contract.population_queue,
        "observation_timestamp_semantics": contract.observation_timestamp_semantics,
        "patch_semantics": contract.patch_semantics,
        "data_version_semantics": contract.data_version_semantics,
    }
    missing.extend(name for name, value in simple.items() if _unconfirmed(value))

    required_capabilities = {
        "version",
        "global-augment-stats",
        "champion-index",
        "champion-detail",
    }
    by_capability: dict[str, AramggEndpointContract] = {}
    for endpoint in contract.endpoints:
        # two entries for one capability: which one is meant is not confirmed
        if endpoint.capability in by_capability:
            missing.append(f"endpoints[{endpoint.capability}] (declared twice)")
        by_capability[endpoint.capability] = endpoint
    for capability in sorted(required_capabilities):
        endpoint = by_capability.get(capability)
        if endpoint is None:
            missing.append(f"endpoints[{capability}]")
            continue
        for name in ("path", "method", "credits_per_request", "max_page_size", "pagination", "response_schema_reference"):
            if _unconfirmed(getattr(endpoint, name)):
                missing.append(f"endpoints[{capability}].{name}")

    rights = contract.rights
    rights_fields = {
        "rights.internal_persistent_storage_allowed": rights.internal_persistent_storage_allowed,
        "rights.public_display_of_raw_rates_allowed": rights.public_display_of_raw_rates_allowed,
        "rights.derived_statistics_allowed": rights.derived_statistics_allowed,
        "rights.historical_snapshots_allowed": rights.historical_snapshots_allowed,
        "rights.required_attribution": rights.required_attribution,
        "rights.prohibited_uses": rights.prohibited_uses,
        "rights.redistribution_terms_reference": rights.redistribution_terms_reference,
        "rights.cache_policy": rights.cache_policy,
        "rights.cache_ttl_seconds": rights.cache_ttl_seconds,
    }
    # the four permission flags must be real booleans, never a stand-in
    for name in ("internal_persistent_storage_allowed", "public_display_of_raw_rates_allowed",
                 "derived_statistics_allowed", "historical_snapshots_allowed"):
        value = getattr(rights, name)
        if value is not None and not isinstance(value, bool):
            missing.append(f"rights.{name} (not a boolean)")
    missing.extend(name for name, value in rights_fields.items()
                   if value is None or (not isinstance(value, bool) and _unconfirmed(value)))
    return missing


def validate_contract_for_ingest(contract: AramggApiContract) -> None:
    missing = contract_missing_fields(contract)
    if missing:
        raise ContractError(
            "ARAMGG developer contract is not implementation-ready; unconfirmed: "
            + ", ".join(missing)
        )

    def positive_int(name: str, value: object, allow_none_literal: bool = False) -> None:
        if allow_none_literal and value == "none":
            return
        if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
            suffix = " or explicitly 'none'" if allow_none_literal else ""
            raise ContractError(f"{name} must be a positive integer{suffix}")

    positive_int("rate_limit_requests", contract.rate_limit_requests)
    positive_int("rate_limit_window_seconds", contract.rate_limit_window_seconds)
    positive_int("burst_limit", contract.burst_limit, allow_none_literal=True)
    positive_int("max_concurrency", contract.max_concurrency, allow_none_literal=True)
    if contract.source_rate_scale not in get_args(RateScale):
        raise ContractError(f"source_rate_scale {contract.source_rate_scale!r} is not one of {get_args(RateScale)}")
    if contract.auth_location not in ("header", "query"):
        raise ContractError(f"auth_location {contract.auth_location!r} must be 'header' or 'query'")

    for endpoint in contract.endpoints:
        credits = endpoint.credits_per_request
        if isinstance(credits, bool) or not isinstance(credits, (int, float)) or not math.isfinite(credits) or credits < 0:
            raise ContractError(f"{endpoint.capability}: credits_per_request must be a non-negative number")
        size = endpoint.max_page_size
        if isinstance(size, bool) or not isinstance(size, int) or size < 0:
            raise ContractError(f"{endpoint.capability}: max_page_size must be a non-negative integer")
        if endpoint.method not in ("GET", "POST"):
            raise ContractError(f"{endpoint.capability}: method {endpoint.method!r}")

    rights = contract.rights
    ttl = rights.cache_ttl_seconds
    if ttl != "none" and (isinstance(ttl, bool) or not isinstance(ttl, int) or ttl < 0):
        raise ContractError("rights.cache_ttl_seconds must be a non-negative integer or explicitly 'none'")
    if rights.internal_persistent_storage_allowed is not True:
        raise ContractError("production ingest requires permission for internal persistent storage")
    if rights.historical_snapshots_allowed is not True:
        raise ContractError("24H/history features require permission for historical snapshots")

    # Phase 2 exposes bounded global WR/PR publicly and computes derived grades.
    if rights.public_display_of_raw_rates_allowed is not True:
        raise ContractError("Phase 2 public WR/PR requires explicit public-display permission")
    if rights.derived_statistics_allowed is not True:
        raise ContractError("grades/deltas/synergy require explicit derived-statistics permission")


def _validate_pct(value: object, where: str) -> None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or math.isnan(value):
        raise BatchValidationError(f"{where}: percentage is not numeric")
    if not 0 <= value <= 100:
        raise BatchValidationError(f"{where}: percentage {value!r} not in internal [0,100] units")


def _validate_count(value: object, where: str) -> None:
    if value is None:
        return
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise BatchValidationError(f"{where}: count must be a non-negative integer or null")


def _validate_enum(value: object, allowed: tuple[str, ...], where: str) -> None:
    if value not in allowed:
        raise BatchValidationError(f"{where}: {value!r} is not one of {allowed}")


def _validate_id(value: object, where: str) -> None:
    if not isinstance(value, str) or not value.strip():
        raise BatchValidationError(f"{where}: empty or non-string source id")


# a stamp this far ahead of the validator's clock cannot be an observation
MAX_FUTURE_SKEW = timedelta(hours=1)
# an observation this old must not be promoted as a new refresh
MAX_OBSERVATION_AGE = timedelta(days=7)
# the scale heuristics need enough values to be meaningful
MIN_ROWS_FOR_SCALE_CHECK = 20
# wins/games must agree with the stated rate to within rounding
RATE_TOLERANCE_PCT = 0.51


def _parse_observed_at(value: object, now: datetime) -> datetime:
    if not isinstance(value, str):
        raise BatchValidationError(f"observation.observed_at is not a string: {value!r}")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise BatchValidationError(f"observation.observed_at is not ISO-8601: {value!r}") from exc
    if parsed.tzinfo is None:
        raise BatchValidationError("observation.observed_at must include a timezone")
    if parsed > now + MAX_FUTURE_SKEW:
        raise BatchValidationError(f"observation.observed_at {value!r} is in the future")
    if parsed < now - MAX_OBSERVATION_AGE:
        raise BatchValidationError(f"observation.observed_at {value!r} is older than {MAX_OBSERVATION_AGE.days} days")
    return parsed


def _win_rate_families(batch: NormalizedAramggBatch) -> dict[str, list[float]]:
    """Each win-rate field separately, so a conversion forgotten for one field
    still shows. Win rates only: pick/appearance shares can legitimately all be
    under 1% (170 champions sharing 100%), so their scale can't be inferred."""
    return {
        "global augment win rate": [r.win_rate_pct for r in batch.global_augments],
        "champion win rate": [c.win_rate_pct for c in batch.champions],
        "champion augment win rate": [r.win_rate_pct for c in batch.champions for r in c.augments],
    }


def validate_normalized_batch(
    batch: NormalizedAramggBatch,
    contract: AramggApiContract,
    now: datetime | None = None,
) -> None:
    """Validate normalized provider output before it can become internal feeds.

    This validator intentionally checks normalized semantics, not provider JSON.
    """

    validate_contract_for_ingest(contract)
    now = now or datetime.now(timezone.utc)

    obs = batch.observation
    if obs.provider != "aramgg":
        raise BatchValidationError(f"observation.provider {obs.provider!r} is not 'aramgg'")
    if not is_patch(obs.patch):
        raise BatchValidationError(f"observation.patch {obs.patch!r} is not a patch like '26.19'")
    _parse_observed_at(obs.observed_at, now)
    if obs.data_version is not None and (not isinstance(obs.data_version, str) or not obs.data_version.strip()):
        raise BatchValidationError("observation.data_version must be a non-empty string or null")

    if not batch.global_augments or not batch.champions:
        raise BatchValidationError("empty batch: no global augments or no champions")

    global_ids: set[str] = set()
    global_wr: dict[str, float] = {}
    for row in batch.global_augments:
        where = f"global augment {row.source_id!r}"
        _validate_id(row.source_id, where)
        if row.source_id in global_ids:
            raise BatchValidationError(f"{where}: duplicate source id")
        global_ids.add(row.source_id)
        _validate_enum(row.rarity, RARITIES, f"{where} rarity")
        _validate_enum(row.availability, get_args(AugmentAvailability), f"{where} availability")
        _validate_pct(row.win_rate_pct, f"{where} win_rate_pct")
        _validate_pct(row.pick_rate_pct, f"{where} pick_rate_pct")
        _validate_count(row.games, f"{where} games")
        if row.games == 0:
            raise BatchValidationError(f"{where}: a rate over zero games")
        global_wr[row.source_id] = row.win_rate_pct

    champion_ids: set[str] = set()
    for champion in batch.champions:
        where = f"champion {champion.source_champion_id!r}"
        _validate_id(champion.source_champion_id, where)
        if champion.source_champion_id in champion_ids:
            raise BatchValidationError(f"{where}: duplicate source id")
        champion_ids.add(champion.source_champion_id)
        _validate_pct(champion.win_rate_pct, f"{where} win_rate_pct")
        if champion.pick_rate_pct is not None:
            _validate_pct(champion.pick_rate_pct, f"{where} pick_rate_pct")
        _validate_count(champion.games, f"{where} games")
        if champion.games == 0:
            raise BatchValidationError(f"{where}: a rate over zero games")
        if not isinstance(champion.augments, tuple) or not champion.augments:
            raise BatchValidationError(f"{where}: no augment rows")

        seen_augments: set[tuple[str, str]] = set()
        for row in champion.augments:
            key = (row.rarity, row.source_augment_id)
            row_where = f"{where} augment {key!r}"
            _validate_id(row.source_augment_id, row_where)
            _validate_enum(row.rarity, RARITIES, f"{row_where} rarity")
            _validate_enum(row.win_rate_semantics, get_args(AugmentWinRateSemantics), f"{row_where} win_rate_semantics")
            if key in seen_augments:
                raise BatchValidationError(f"{row_where}: duplicate rarity/augment pair")
            seen_augments.add(key)

            _validate_pct(row.win_rate_pct, f"{row_where} win_rate_pct")
            if row.pick_rate_pct is not None:
                _validate_pct(row.pick_rate_pct, f"{row_where} pick_rate_pct")
            _validate_count(row.games, f"{row_where} games")
            _validate_count(row.wins, f"{row_where} wins")

            if row.games == 0:
                raise BatchValidationError(f"{row_where}: a rate over zero games")
            if row.wins is not None and row.games is None:
                raise BatchValidationError(f"{row_where}: wins requires games")
            if row.wins is not None and row.games is not None:
                if row.wins > row.games:
                    raise BatchValidationError(f"{row_where}: wins exceeds games")
                if abs(100 * row.wins / row.games - row.win_rate_pct) > RATE_TOLERANCE_PCT:
                    raise BatchValidationError(f"{row_where}: wins/games disagrees with win_rate_pct")
            if row.games is not None and champion.games is not None and row.games > champion.games:
                raise BatchValidationError(f"{row_where}: more games than the champion played")

            if row.win_rate_semantics == "champion-specific":
                # validate_contract_for_ingest above guarantees the games semantics are confirmed
                if row.games is None:
                    raise BatchValidationError(
                        f"{row_where}: champion-specific win rate requires a positive source games denominator"
                    )
            elif row.win_rate_semantics == "global-copy" and row.wins is not None:
                # wins/games would be the champion's own rate, contradicting "copied from global"
                raise BatchValidationError(f"{row_where}: global-copy row carries wins")

    # Rates are percentages: a batch whose every rate is <= 1 was not converted
    # from a 0..1 source scale (it would pass the [0,100] range check).
    for name, values in _win_rate_families(batch).items():
        if len(values) >= MIN_ROWS_FOR_SCALE_CHECK and max(values) <= 1.0:
            raise BatchValidationError(f"every {name} is <= 1: source fractions were not converted to percentages")
    win_rates = sorted([c.win_rate_pct for c in batch.champions] + list(global_wr.values()))
    if len(win_rates) >= MIN_ROWS_FOR_SCALE_CHECK:
        median = win_rates[len(win_rates) // 2]
        if not 30 <= median <= 70:
            raise BatchValidationError(f"median win rate {median!r} is not a percentage near 50")

    # Coverage floors intentionally remain in validate_stats_feeds.py after
    # identity resolution. This boundary only rejects malformed/semantically
    # unsafe provider output.


DEFAULT_UNCONFIRMED_CONTRACT = AramggApiContract()

# The contract the lane runs with. Fill it ONLY from the authenticated ARAMGG
# developer documentation (see docs/research/2026-09-27-aramgg-api-verification.md);
# while any field is unconfirmed, validate_contract_for_ingest refuses and the
# lane exits "skipped" without touching the feeds.
CONFIRMED_CONTRACT = DEFAULT_UNCONFIRMED_CONTRACT
