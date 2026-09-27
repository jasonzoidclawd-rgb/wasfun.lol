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

from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal, Protocol, Sequence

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
    cache_ttl_seconds: int | None = None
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


@dataclass(frozen=True)
class NormalizedAramggBatch:
    observation: Observation
    global_augments: tuple[NormalizedGlobalAugment, ...]
    champions: tuple[NormalizedChampion, ...]


class ContractError(ValueError):
    pass


class BatchValidationError(ValueError):
    pass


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
    missing.extend(name for name, value in simple.items() if value is None)

    required_capabilities = {
        "version",
        "global-augment-stats",
        "champion-index",
        "champion-detail",
    }
    by_capability = {endpoint.capability: endpoint for endpoint in contract.endpoints}
    for capability in sorted(required_capabilities):
        endpoint = by_capability.get(capability)
        if endpoint is None:
            missing.append(f"endpoints[{capability}]")
            continue
        if endpoint.path is None:
            missing.append(f"endpoints[{capability}].path")
        if endpoint.method is None:
            missing.append(f"endpoints[{capability}].method")
        if endpoint.credits_per_request is None:
            missing.append(f"endpoints[{capability}].credits_per_request")
        if endpoint.max_page_size is None:
            missing.append(f"endpoints[{capability}].max_page_size")
        if endpoint.pagination is None:
            missing.append(f"endpoints[{capability}].pagination")
        if endpoint.response_schema_reference is None:
            missing.append(f"endpoints[{capability}].response_schema_reference")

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
    }
    missing.extend(name for name, value in rights_fields.items() if value is None)
    return missing


def validate_contract_for_ingest(contract: AramggApiContract) -> None:
    missing = contract_missing_fields(contract)
    if missing:
        raise ContractError(
            "ARAMGG developer contract is not implementation-ready; unconfirmed: "
            + ", ".join(missing)
        )

    if contract.rate_limit_requests is not None and contract.rate_limit_requests <= 0:
        raise ContractError("rate_limit_requests must be positive")
    if contract.rate_limit_window_seconds is not None and contract.rate_limit_window_seconds <= 0:
        raise ContractError("rate_limit_window_seconds must be positive")
    if isinstance(contract.burst_limit, int) and contract.burst_limit <= 0:
        raise ContractError("burst_limit must be positive or explicitly 'none'")
    if isinstance(contract.max_concurrency, int) and contract.max_concurrency <= 0:
        raise ContractError("max_concurrency must be positive or explicitly 'none'")

    for endpoint in contract.endpoints:
        if endpoint.credits_per_request is not None and endpoint.credits_per_request < 0:
            raise ContractError(f"{endpoint.capability}: credits_per_request cannot be negative")
        if endpoint.max_page_size is not None and endpoint.max_page_size < 0:
            raise ContractError(f"{endpoint.capability}: max_page_size cannot be negative")

    rights = contract.rights
    if rights.internal_persistent_storage_allowed is not True:
        raise ContractError("production ingest requires permission for internal persistent storage")
    if rights.historical_snapshots_allowed is not True:
        raise ContractError("24H/history features require permission for historical snapshots")

    # Phase 2 exposes bounded global WR/PR publicly and computes derived grades.
    if rights.public_display_of_raw_rates_allowed is not True:
        raise ContractError("Phase 2 public WR/PR requires explicit public-display permission")
    if rights.derived_statistics_allowed is not True:
        raise ContractError("grades/deltas/synergy require explicit derived-statistics permission")


def _validate_pct(value: float, where: str) -> None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise BatchValidationError(f"{where}: percentage is not numeric")
    if not 0 <= value <= 100:
        raise BatchValidationError(f"{where}: percentage {value!r} not in internal [0,100] units")


def _validate_count(value: int | None, where: str) -> None:
    if value is None:
        return
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise BatchValidationError(f"{where}: count must be a non-negative integer or null")


def _parse_observed_at(value: str) -> datetime:
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise BatchValidationError(f"observation.observed_at is not ISO-8601: {value!r}") from exc
    if parsed.tzinfo is None:
        raise BatchValidationError("observation.observed_at must include a timezone")
    return parsed


def validate_normalized_batch(
    batch: NormalizedAramggBatch,
    contract: AramggApiContract,
) -> None:
    """Validate normalized provider output before it can become internal feeds.

    This validator intentionally checks normalized semantics, not provider JSON.
    """

    validate_contract_for_ingest(contract)

    if not batch.observation.patch.strip():
        raise BatchValidationError("observation.patch is empty")
    _parse_observed_at(batch.observation.observed_at)

    global_ids: set[str] = set()
    for row in batch.global_augments:
        where = f"global augment {row.source_id!r}"
        if not row.source_id:
            raise BatchValidationError(f"{where}: empty source id")
        if row.source_id in global_ids:
            raise BatchValidationError(f"{where}: duplicate source id")
        global_ids.add(row.source_id)
        _validate_pct(row.win_rate_pct, f"{where} win_rate_pct")
        _validate_pct(row.pick_rate_pct, f"{where} pick_rate_pct")
        _validate_count(row.games, f"{where} games")

    champion_ids: set[str] = set()
    for champion in batch.champions:
        where = f"champion {champion.source_champion_id!r}"
        if not champion.source_champion_id:
            raise BatchValidationError(f"{where}: empty source id")
        if champion.source_champion_id in champion_ids:
            raise BatchValidationError(f"{where}: duplicate source id")
        champion_ids.add(champion.source_champion_id)
        _validate_pct(champion.win_rate_pct, f"{where} win_rate_pct")
        if champion.pick_rate_pct is not None:
            _validate_pct(champion.pick_rate_pct, f"{where} pick_rate_pct")
        _validate_count(champion.games, f"{where} games")

        seen_augments: set[tuple[str, str]] = set()
        for row in champion.augments:
            key = (row.rarity, row.source_augment_id)
            row_where = f"{where} augment {key!r}"
            if not row.source_augment_id:
                raise BatchValidationError(f"{row_where}: empty augment id")
            if key in seen_augments:
                raise BatchValidationError(f"{row_where}: duplicate rarity/augment pair")
            seen_augments.add(key)

            _validate_pct(row.win_rate_pct, f"{row_where} win_rate_pct")
            if row.pick_rate_pct is not None:
                _validate_pct(row.pick_rate_pct, f"{row_where} pick_rate_pct")
            _validate_count(row.games, f"{row_where} games")
            _validate_count(row.wins, f"{row_where} wins")

            if row.wins is not None and row.games is None:
                raise BatchValidationError(f"{row_where}: wins requires games")
            if row.wins is not None and row.games is not None and row.wins > row.games:
                raise BatchValidationError(f"{row_where}: wins exceeds games")

            if row.win_rate_semantics == "champion-specific":
                if row.games is None or row.games <= 0:
                    raise BatchValidationError(
                        f"{row_where}: champion-specific win rate requires a positive source games denominator"
                    )
                if contract.champion_augment_games_semantics is None:
                    raise BatchValidationError(
                        f"{row_where}: champion-specific rate forbidden until games semantics are confirmed"
                    )

            # Missing denominator data is allowed, but it must remain missing.
            # Downstream synergy must not infer games from percentages.
            if row.games is None and row.win_rate_semantics == "unknown":
                continue

    # Coverage floors intentionally remain in validate_stats_feeds.py after
    # identity resolution. This boundary only rejects malformed/semantically
    # unsafe provider output.


DEFAULT_UNCONFIRMED_CONTRACT = AramggApiContract()
