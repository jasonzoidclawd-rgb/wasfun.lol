#!/usr/bin/env python3
"""Internal ARAMGG adapter contract for Broadcast phase 4.

This module deliberately contains NO network implementation.

`CONFIRMED_CONTRACT` (bottom of the file) holds the developer-API facts, each
taken from ARAMGG's own documentation and cited there; the evidence is in
docs/research/2026-09-27-aramgg-api-verification.md. A fact the documentation
does not state stays unconfirmed (None), or is recorded as explicitly
undocumented where the lane is safe without it, and validation refuses to run
the lane while any required fact is unconfirmed. The rights flags are the one
place a reading is recorded rather than a quote: `rights.basis` says which
flag rests on which text, and the owner signs that reading off before the lane
is enabled in production (fetch_aramgg_stats.LANE_SWITCH).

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
# "not-published": the source publishes no champion win rate for the row
# (ARAMGG: the value is null and "must not be converted to 0").
AugmentWinRateSemantics = Literal["champion-specific", "global-copy", "mixed", "unknown", "not-published"]
# Burst and concurrency caps the developer docs do not state. Accepted only
# because AramggHttpClient is strictly sequential and paced at the documented
# rate, so it never bursts or runs requests concurrently.
UNDOCUMENTED = "undocumented"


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
    # which text each flag rests on, and what is the owner's reading rather than a grant
    basis: str | None = None


@dataclass(frozen=True)
class AramggApiContract:
    """Developer-contract facts required before the adapter can fetch."""

    # Which provider the contract describes: stamped on the observation, the
    # feeds' provenance and the unchanged-release check. ARAMGG unless a
    # contract for another provider (aramkit_contract.py) says otherwise.
    provider: str = "aramgg"
    # How the lane reaches it, and the version of the mapping that builds the
    # feeds (bumped when the mapping or the feed shape changes).
    transport: str = "developer-api"
    lane_version: int = 4
    authority_lineage: str | None = None

    # Confirmed from ARAMGG-owned public material.
    secret_env_var: str = "ARAMGG_DATA_API_KEY"
    developer_portal: str = "https://data.dtodo.cn/developer.html"
    # What the provider itself says its statistics come from (provenance copy).
    provider_source_claim: str | None = None

    # UNCONFIRMED: authenticated developer documentation must fill these.
    base_url: str | None = None
    # Authentication may be a header or query parameter; do not assume either.
    # "none" only for a provider whose files are public and keyless.
    auth_location: Literal["header", "query", "none"] | None = None
    auth_name: str | None = None
    # Exact value syntax, e.g. "Bearer {key}" or "{key}". Never infer it.
    auth_value_format: str | None = None

    rate_limit_requests: int | None = None
    rate_limit_window_seconds: int | None = None
    rate_limit_scope: str | None = None
    # Use the literal string "none" only if the developer contract explicitly
    # says there is no separate burst/concurrency cap, and UNDOCUMENTED when it
    # says nothing (safe only for the sequential, paced client).
    burst_limit: int | Literal["none", "undocumented"] | None = None
    max_concurrency: int | Literal["none", "undocumented"] | None = None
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
    # an exact, timezone-aware measurement time, or None when the source gives only a date
    observed_at: str | None
    data_version: str | None
    provider: str = "aramgg"
    # the provider's own patch label, verbatim (ARAMGG: the client version, e.g. "16.19")
    source_patch: str | None = None
    # when the provider published this data release (not when it measured it)
    published_at: str | None = None
    # the measurement date (YYYY-MM-DD) when the source gives a date without a time
    data_date: str | None = None


@dataclass(frozen=True)
class NormalizedGlobalAugment:
    source_id: str
    source_name: str
    rarity: Literal["prismatic", "gold", "silver"]
    availability: AugmentAvailability
    win_rate_pct: float
    pick_rate_pct: float
    games: int | None = None
    wins: int | None = None
    # the provider's internal augment key, when it gives one (Riot's augmentNameId)
    source_key: str | None = None
    # the population the row's rates cover, as the provider labels it ("tencent/CN")
    population: str | None = None
    # set when the provider took the win rate from another population than the row
    win_rate_population: str | None = None
    # the provider's minimum games for that other population's win rate, when it states one
    win_rate_min_games: int | None = None
    # the provider's own overall rank (1 = first) and tier (1 = strongest) for the augment
    source_rank: int | None = None
    source_tier: int | None = None


@dataclass(frozen=True)
class NormalizedAugmentStage:
    """The champion+augment pair at one augment pick (1 = the first pick of the
    game), counted from the order the player took augments in that match."""

    stage: int
    win_rate_pct: float
    # the augment's share of this champion's picks at this stage (sums to ~100 per stage)
    pick_rate_pct: float | None
    games: int


@dataclass(frozen=True)
class NormalizedBracket:
    """The same measurement in a provider's narrower population (ARAMKit's
    "high ranks" bracket): rates and games only, never mixed into the main row."""

    win_rate_pct: float
    pick_rate_pct: float | None
    games: int
    source_tier: int | None = None


# profile fields a provider may publish per champion, and the unit each is stored in
PROFILE_UNITS: dict[str, str] = {
    "kda": "ratio", "kills": "per game", "deaths": "per game", "assists": "per game", "damageToChampions": "per game", "damageTaken": "per game",
    "damageSelfMitigated": "per game", "damageDealtToTurrets": "per game", "healsOnTeammates": "per game",
    "damageShieldedOnTeammates": "per game", "timeCcingOthers": "seconds per game", "goldEarned": "per game",
    "cs": "per game", "killParticipation": "percent", "damageShare": "percent", "gameDuration": "seconds",
    "multikills": "per game", "damageGoldEfficiency": "damage per gold",
    # damageToChampions split by damage type (ARAMKit, seen 2026-11-06); the overlay's team card reads it
    "physicalDamageToChampions": "per game", "magicDamageToChampions": "per game", "trueDamageToChampions": "per game",
}


@dataclass(frozen=True)
class NormalizedChampionAugment:
    source_augment_id: str
    rarity: Literal["prismatic", "gold", "silver"]
    # None only with win_rate_semantics "not-published": the source gives no rate
    win_rate_pct: float | None
    pick_rate_pct: float | None
    games: int | None
    wins: int | None
    win_rate_semantics: AugmentWinRateSemantics
    # the provider's recommendation order for this champion (1 = first) and its tier (1 = strongest)
    source_rank: int | None = None
    source_tier: int | None = None
    # population of the raw champion+augment outcome snapshot (for example tencent/CN)
    population: str | None = None
    # per augment pick, when the provider splits the pair by pick order
    stages: tuple[NormalizedAugmentStage, ...] = ()
    # the pair's win rate on each map side, when the provider splits by side
    blue_win_rate_pct: float | None = None
    red_win_rate_pct: float | None = None
    # the picks at which the augment can be offered, as the provider states them
    available_stages: tuple[int, ...] = ()
    high: NormalizedBracket | None = None


@dataclass(frozen=True)
class NormalizedChampion:
    source_champion_id: str
    win_rate_pct: float
    pick_rate_pct: float | None
    games: int | None
    augments: tuple[NormalizedChampionAugment, ...]
    # the provider's display name, when it gives one (used only to join to our roster)
    source_champion_name: str | None = None
    population: str | None = None
    # the provider's own tier (1 = strongest) for the champion, when it gives one
    source_tier: int | None = None
    source_rank: int | None = None
    blue_win_rate_pct: float | None = None
    red_win_rate_pct: float | None = None
    # (name, value) in PROFILE_UNITS names and units
    profile: tuple[tuple[str, float], ...] = ()
    high: NormalizedBracket | None = None
    # item builds, already in feed shape (aramkit_normalize._builds), when the provider publishes them
    builds: dict | None = None
    # summoner spell pairs, skill max orders and augment pairs, already in feed shape
    # (aramkit_normalize._loadout), when the provider publishes them
    loadout: dict | None = None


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
        "provider_source_claim": contract.provider_source_claim,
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
        "rights.basis": rights.basis,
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
        if allow_none_literal and value in ("none", UNDOCUMENTED):
            return
        if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
            suffix = f" or explicitly 'none'/{UNDOCUMENTED!r}" if allow_none_literal else ""
            raise ContractError(f"{name} must be a positive integer{suffix}")

    positive_int("rate_limit_requests", contract.rate_limit_requests)
    positive_int("rate_limit_window_seconds", contract.rate_limit_window_seconds)
    # UNDOCUMENTED is safe here: AramggHttpClient sends one request at a time,
    # paced to the documented rate, so it can exceed no burst or concurrency cap.
    positive_int("burst_limit", contract.burst_limit, allow_none_literal=True)
    positive_int("max_concurrency", contract.max_concurrency, allow_none_literal=True)
    if contract.source_rate_scale not in get_args(RateScale):
        raise ContractError(f"source_rate_scale {contract.source_rate_scale!r} is not one of {get_args(RateScale)}")
    if contract.auth_location not in ("header", "query", "none"):
        raise ContractError(f"auth_location {contract.auth_location!r} must be 'header', 'query' or 'none'")
    if contract.auth_location == "none" and (contract.auth_name, contract.auth_value_format) != ("none", "none"):
        raise ContractError("a keyless contract (auth_location 'none') must say auth_name and auth_value_format 'none'")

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
# a date without a time or zone has begun somewhere once UTC+14 has reached it
DATE_ONLY_FUTURE_SKEW = timedelta(hours=14)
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


def _check_data_date(value: object, now: datetime) -> None:
    """A date-only observation (YYYY-MM-DD, zone unstated): a real date that has
    begun somewhere on Earth and is not older than the observation age limit."""
    if not isinstance(value, str):
        raise BatchValidationError(f"observation.data_date is not a string: {value!r}")
    try:
        day = datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError:
        raise BatchValidationError(f"observation.data_date {value!r} is not a YYYY-MM-DD date") from None
    if day > (now + DATE_ONLY_FUTURE_SKEW).date():
        raise BatchValidationError(f"observation.data_date {value!r} has not begun anywhere yet")
    if day < (now - MAX_OBSERVATION_AGE).date():
        raise BatchValidationError(f"observation.data_date {value!r} is older than {MAX_OBSERVATION_AGE.days} days")


def _win_rate_families(batch: NormalizedAramggBatch) -> dict[str, list[float]]:
    """Each win-rate field separately, so a conversion forgotten for one field
    still shows. Win rates only: pick/appearance shares can legitimately all be
    under 1% (170 champions sharing 100%), so their scale can't be inferred.
    Rates the source does not publish (None) are not values and are left out."""
    return {
        "global augment win rate": [r.win_rate_pct for r in batch.global_augments],
        "champion win rate": [c.win_rate_pct for c in batch.champions],
        "champion augment win rate": [r.win_rate_pct for c in batch.champions for r in c.augments
                                      if r.win_rate_pct is not None],
    }


def _validate_wins(wins: int | None, games: int | None, rate_pct: float | None, where: str) -> None:
    """wins needs games, never exceeds them, and agrees with the stated rate."""
    if wins is None:
        return
    if games is None:
        raise BatchValidationError(f"{where}: wins requires games")
    if wins > games:
        raise BatchValidationError(f"{where}: wins exceeds games")
    if rate_pct is not None and games > 0 and abs(100 * wins / games - rate_pct) > RATE_TOLERANCE_PCT:
        raise BatchValidationError(f"{where}: wins/games disagrees with win_rate_pct")


# augment picks per game: four level rounds, plus up to two granted picks (patch 26.21
# K/DA photocard rewards; a player has seen six screens in one game). Normalizers drop
# any stage past this one rather than fail the release.
MAX_AUGMENT_STAGE = 6


def _positive_int_or_none(value: object, where: str) -> None:
    if value is not None and (isinstance(value, bool) or not isinstance(value, int) or value < 1):
        raise BatchValidationError(f"{where}: {value!r} is not a positive integer")


def _validate_extras(obj: object, games: int | None, where: str) -> None:
    """Side win rates, the narrower-bracket copy, available picks and the
    champion profile: optional, but well-formed when present."""
    for label in ("blue_win_rate_pct", "red_win_rate_pct"):
        value = getattr(obj, label, None)
        if value is not None:
            _validate_pct(value, f"{where} {label}")
    high = getattr(obj, "high", None)
    if high is not None:
        _validate_pct(high.win_rate_pct, f"{where} high win_rate_pct")
        if high.pick_rate_pct is not None:
            _validate_pct(high.pick_rate_pct, f"{where} high pick_rate_pct")
        if isinstance(high.games, bool) or not isinstance(high.games, int) or high.games <= 0:
            raise BatchValidationError(f"{where} high: games must be a positive integer")
        if games is not None and high.games > games:
            raise BatchValidationError(f"{where} high: more games than the whole population")
        _positive_int_or_none(high.source_tier, f"{where} high source_tier")
    stages = getattr(obj, "available_stages", ())
    if any(isinstance(s, bool) or not isinstance(s, int) or not 1 <= s <= MAX_AUGMENT_STAGE for s in stages) \
            or len(set(stages)) != len(stages):
        raise BatchValidationError(f"{where}: available_stages {stages!r} are not distinct picks 1..{MAX_AUGMENT_STAGE}")
    seen: set[str] = set()
    for name, value in getattr(obj, "profile", ()):
        if name not in PROFILE_UNITS or name in seen:
            raise BatchValidationError(f"{where}: profile field {name!r} is unknown or repeated")
        seen.add(name)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
            raise BatchValidationError(f"{where}: profile {name} {value!r} is not a non-negative number")
        if PROFILE_UNITS[name] == "percent":
            _validate_pct(value, f"{where} profile {name}")


def _validate_stages(stages: object, games: int | None, where: str) -> None:
    """Per-pick rows: distinct stages 1..MAX_AUGMENT_STAGE, real rates, positive
    games, and never more games at one pick than the pair played in all."""
    if not isinstance(stages, tuple):
        raise BatchValidationError(f"{where}: stages are not a tuple")
    seen: set[int] = set()
    for stage in stages:
        label = getattr(stage, "stage", None)
        stage_where = f"{where} stage {label!r}"
        if isinstance(label, bool) or not isinstance(label, int) or not 1 <= label <= MAX_AUGMENT_STAGE:
            raise BatchValidationError(f"{stage_where}: not a pick number 1..{MAX_AUGMENT_STAGE}")
        if label in seen:
            raise BatchValidationError(f"{stage_where}: duplicate stage")
        seen.add(label)
        _validate_pct(stage.win_rate_pct, f"{stage_where} win_rate_pct")
        if stage.pick_rate_pct is not None:
            _validate_pct(stage.pick_rate_pct, f"{stage_where} pick_rate_pct")
        if isinstance(stage.games, bool) or not isinstance(stage.games, int) or stage.games <= 0:
            raise BatchValidationError(f"{stage_where}: games must be a positive integer")
        if games is not None and stage.games > games:
            raise BatchValidationError(f"{stage_where}: more games at one pick than the pair played")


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
    if obs.provider != contract.provider:
        raise BatchValidationError(f"observation.provider {obs.provider!r} is not {contract.provider!r}")
    if not is_patch(obs.patch):
        raise BatchValidationError(f"observation.patch {obs.patch!r} is not a patch like '26.19'")
    if obs.observed_at is not None:
        _parse_observed_at(obs.observed_at, now)
    elif obs.data_date is None:
        raise BatchValidationError("observation has neither a time nor a date")
    if obs.data_date is not None:
        _check_data_date(obs.data_date, now)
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
        _validate_count(row.wins, f"{where} wins")
        if row.games == 0:
            raise BatchValidationError(f"{where}: a rate over zero games")
        _validate_wins(row.wins, row.games, row.win_rate_pct, where)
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
        _positive_int_or_none(champion.source_rank, f"{where} source_rank")
        _validate_extras(champion, champion.games, where)
        # A champion may have no augment rows yet (a new release); how many may
        # be empty is a coverage question for validate_stats_feeds.py.
        if not isinstance(champion.augments, tuple):
            raise BatchValidationError(f"{where}: augment rows are not a tuple")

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

            if row.win_rate_semantics == "not-published":
                # nothing published means nothing to carry: a rate or a count here is a mapping error
                if row.win_rate_pct is not None or row.games is not None or row.wins is not None:
                    raise BatchValidationError(f"{row_where}: 'not-published' row carries a win rate or counts")
            else:
                _validate_pct(row.win_rate_pct, f"{row_where} win_rate_pct")
            if row.pick_rate_pct is not None:
                _validate_pct(row.pick_rate_pct, f"{row_where} pick_rate_pct")
            _validate_count(row.games, f"{row_where} games")
            _validate_count(row.wins, f"{row_where} wins")
            for label, value in (("source_rank", row.source_rank), ("source_tier", row.source_tier)):
                if value is not None and (isinstance(value, bool) or not isinstance(value, int) or value < 1):
                    raise BatchValidationError(f"{row_where}: {label} {value!r} is not a positive integer")

            if row.games == 0:
                raise BatchValidationError(f"{row_where}: a rate over zero games")
            _validate_wins(row.wins, row.games, row.win_rate_pct, row_where)
            if row.games is not None and champion.games is not None and row.games > champion.games:
                raise BatchValidationError(f"{row_where}: more games than the champion played")
            _validate_stages(row.stages, row.games, row_where)
            _validate_extras(row, row.games, row_where)

            if row.win_rate_semantics == "champion-specific":
                # validate_contract_for_ingest above guarantees the games semantics are confirmed
                if row.games is None:
                    raise BatchValidationError(
                        f"{row_where}: champion-specific win rate requires a positive source games denominator"
                    )
            elif row.win_rate_semantics == "global-copy" and row.wins is not None:
                # wins/games would be the champion's own rate, contradicting "copied from global"
                raise BatchValidationError(f"{row_where}: global-copy row carries wins")

    if not any(champion.augments for champion in batch.champions):
        raise BatchValidationError("no champion has augment rows: the per-champion payloads did not parse")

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

# ── The contract the lane runs with ─────────────────────────────────────────
# Every value below comes from ARAMGG's developer documentation (retrieved
# 2026-09-27; linked from the developer console at developer_portal):
#   EN  https://data.dtodo.cn/api/v1/en/docs/cf-data-api.md
#   ZH  https://data.dtodo.cn/api/v1/zh-CN/docs/cf-data-api.md (the fuller text)
#   TOS https://aramgg.com/en/terms-of-service (Last Updated 2026-08-06)
# Quotes and reasoning: docs/research/2026-09-27-aramgg-api-verification.md.
# Where the docs are silent the value says so. The rights flags are a reading of
# the documented uses, not a licence grant: `rights.basis` spells out which, and
# the owner signs it off before the lane is switched on in production.
DOCS_EN = "https://data.dtodo.cn/api/v1/en/docs/cf-data-api.md"
DOCS_ZH = "https://data.dtodo.cn/api/v1/zh-CN/docs/cf-data-api.md"
TERMS = "https://aramgg.com/en/terms-of-service"
NOT_DEFINED = "denominator not defined by ARAMGG"

CONFIRMED_CONTRACT = AramggApiContract(
    # ZH §英雄榜单: "当前榜单统计来自腾讯国服公开快照"; PublicStats.source is one of
    # "iesdev" | "tencent" | "aramgg-client-upload" per row.
    provider_source_claim=(
        "ARAMGG: champion ranking and augment recommendation order from Tencent China public-statistics "
        "snapshots; each row names its source (tencent | iesdev | aramgg-client-upload) and region (CN | WORLD)"
    ),
    # EN §Basic Information: recommended domain + "/api/v1/en/". One locale is
    # enough: statistics are the same in every locale and each locale is charged.
    base_url="https://data.dtodo.cn/api/v1/en",
    # EN: "Authorization: Bearer hx_live_..." (the other documented form is "x-api-key: hx_live_...")
    auth_location="header",
    auth_name="Authorization",
    auth_value_format="Bearer {key}",
    # ZH §请求额度与错误响应: "每个 Key 默认还有 60 requests/minute 的速率限制"
    rate_limit_requests=60,
    rate_limit_window_seconds=60,
    rate_limit_scope="per API key (default limit)",
    burst_limit=UNDOCUMENTED,
    max_concurrency=UNDOCUMENTED,
    # 429 is documented; no Retry-After (or any rate-limit header) is.
    retry_after_header="none",
    rate_limit_429_behavior=(
        "HTTP 429 when the key's daily credits are used up (the quota counts per UTC day and resets at "
        "00:00 UTC) and when the key exceeds 60 requests/minute; no Retry-After is documented"
    ),
    credit_failure_charging_semantics=(
        "a successful GET costs the listed credits (x-credits-cost; x-credits-remaining reports what is left); "
        "upstream failures refund the reserved credits; HEAD and config.json cost 0; the charge for a 404 "
        "is not documented"
    ),
    # EN: "Ratio fields: win rate and pick rate use 0-1 decimals, so 0.5234 means 52.34%"
    source_rate_scale="fraction-0-1",
    global_augment_win_rate_denominator=(
        "augments.json stats.winRate over the row's population (stats.source/stats.region, or "
        "winRateSource/winRateRegion when ARAMGG fills the rate from client uploads); stats.wins/stats.games "
        "are its counts where published (null for Tencent rows)"
    ),
    global_augment_pick_rate_denominator=f"augments.json stats.pickRate, the augment's 0-1 登场率 (appearance rate); {NOT_DEFINED}",
    champion_win_rate_denominator=(
        "champions.json stats.winRate from the Tencent China public snapshot; wins and games are not "
        "published (null; 'must not be converted to 0')"
    ),
    champion_pick_rate_denominator=f"champions.json stats.pickRate, the champion's 0-1 登场率 in the same snapshot; {NOT_DEFINED}",
    # Live contract probe 2026-09-28 (dataVersion 16.19.1) established that the 1-credit raw
    # per-champion endpoint now publishes pair outcome counts on almost every row. The docs still describe
    # these fields as nullable, so null remains a valid "not published" state. When all three values are
    # present, num_win_games / num_games reproduces win_rate to the provider's published precision.
    champion_augment_win_rate_denominator=(
        "data/champion-augments stats_json.augments[id].num_win_games / num_games for the champion+augment "
        "pair. Live API probe 2026-09-28 on dataVersion 16.19.1 verified the ratio against win_rate; rows "
        "where win_rate, num_win_games and num_games are all null remain not-published."
    ),
    champion_augment_pick_rate_denominator=(
        f"per-champion stats_json.augments[id].pick_rate: Tencent's 0-1 pick/appearance rate of the augment "
        f"on this champion, published with its official rank and tier; {NOT_DEFINED}"
    ),
    champion_augment_games_semantics=(
        "num_games is the champion+augment pair outcome denominator when published together with "
        "num_win_games and win_rate; verified against the live 1-credit raw endpoint on 2026-09-28"
    ),
    global_augment_suppression_semantics=(
        "augments.json rows with statsAvailable=false (announced, not yet in the stats snapshot) carry "
        "all-null stats; null counts are 'not published', never 0"
    ),
    champion_augment_suppression_semantics=(
        "the raw per-champion endpoint may suppress pair outcomes by returning win_rate, num_win_games and "
        "num_games all null; the lane treats that row as not-published. A partial outcome triplet is rejected "
        "rather than guessed."
    ),
    population_region="per row: stats.region — 'CN' for the Tencent China public snapshot, 'WORLD' for iesdev and aramgg-client-upload rows",
    population_queue="ARAM: Mayhem (ARAMGG is an ARAM Mayhem statistics site; the docs name no queue id)",
    observation_timestamp_semantics=(
        "stats.date (YYYY-MM-DD) is each row's source snapshot date, with no time of day or zone; the feed's "
        "dataDate is the EARLIEST row date (no row is older than it claims) and observedAt stays null. "
        "meta.generatedAt/publishedAt say when ARAMGG built/published the release (recorded as publishedAt), "
        "fetchedAt when we fetched it"
    ),
    patch_semantics=(
        "gamePatch is the League client version of the stats snapshot (e.g. 16.19); aramgg.com labels the "
        "same release 'Version 26.19', so the patch is the client major + 10 and the minor (16.19 -> 26.19). "
        "The third part of dataVersion is ARAMGG's apiRelease, never a game hotfix"
    ),
    data_version_semantics=(
        "dataVersion = {gamePatch}.{apiRelease}; apiRelease increments with every ARAMGG data deployment within "
        "a game patch and is shared by all locales; the free config.json says whether anything changed"
    ),
    endpoints=(
        AramggEndpointContract("version", path="/config.json", method="GET", credits_per_request=0,
                               max_page_size=0, pagination="none",
                               response_schema_reference=f"DataApiConfig ({DOCS_EN} §Config)"),
        AramggEndpointContract("global-augment-stats", path="/augments.json", method="GET", credits_per_request=1,
                               max_page_size=0, pagination="none",
                               response_schema_reference=f"ApiEnvelope<PublicAugment[]> ({DOCS_ZH} §海克斯列表)"),
        AramggEndpointContract("champion-index", path="/champions.json", method="GET", credits_per_request=1,
                               max_page_size=0, pagination="none",
                               response_schema_reference=f"ApiEnvelope<PublicChampion[]> ({DOCS_ZH} §英雄榜单)"),
        AramggEndpointContract("champion-detail", path="/data/champion-augments/{source_champion_id}.json",
                               method="GET", credits_per_request=1, max_page_size=0, pagination="none",
                               response_schema_reference=f"ChampionAugmentsRawItem tuples ({DOCS_ZH} §单英雄海克斯统计)"),
    ),
    rights=AramggRightsContract(
        # EN §Per-champion stats: "save progress, and cache results. For later updates, check the free
        # config.json endpoint's dataVersion first."
        internal_persistent_storage_allowed=True,
        # ZH §海克斯强化统计/§英雄统计 用途: "做海克斯胜率榜、登场率榜、强度榜" / "做英雄胜率榜、登场率榜、强度榜";
        # §单英雄详情: "调用方应优先按 rank 升序展示；tier 和 pickRate 用于展示".
        public_display_of_raw_rates_allowed=True,
        # Inferred (see basis): the documented uses derive rankings and tier lists from the rates, and no
        # clause restricts derived statistics.
        derived_statistics_allowed=True,
        # Inferred (see basis): keeping earlier results is the recommended caching, with no stated TTL.
        historical_snapshots_allowed=True,
        required_attribution="none stated in the developer docs or the Terms; wasfun.lol credits ARAMGG (aramgg.com) as its source",
        cache_ttl_seconds="none",
        prohibited_uses=(
            "attack or disrupt the service (Terms, Acceptable Use)",
            "scrape at abusive rates (Terms, Acceptable Use)",
            "bypass access controls (Terms, Acceptable Use)",
            "resell the service (Terms, Acceptable Use)",
            "infringe rights or break the law (Terms, Acceptable Use)",
            "convert null wins/games to 0 (docs: 调用方不能将其转换成 0)",
            "override the official recommendation order by pickRate alone (docs: 不应只按 pickRate 覆盖官方顺序)",
        ),
        redistribution_terms_reference=(
            f"no redistribution clause in {DOCS_EN} or {DOCS_ZH}; {TERMS} (2026-08-06) prohibits reselling the service"
        ),
        cache_policy="docs: save sync progress and cache results; read the free config.json dataVersion first and refetch only when it changes",
        basis=(
            "OWNER-ACCEPTED INTERPRETATION WITH RESIDUAL LEGAL/TERMS RISK, NOT CONFIRMED PERMISSION OR A LICENCE "
            "GRANT (owner sign-off 2026-10-07). storage/caching: accepted as explicitly supported by the docs "
            "('save progress, and cache results'). Public display of ARAMGG-derived rates/rankings: accepted only "
            "where compatible with Riot policy; the documented use ('用途：做海克斯胜率榜、登场率榜、强度榜'; 'tier 和 "
            "pickRate 用于展示') is not a licence clause, and ARAMGG's terms never make a surface acceptable that "
            "Riot policy prohibits. Derived statistics (grades, 24H deltas) and snapshot history: inferred rights "
            "with residual risk, not explicitly granted. Attribution: none required, ARAMGG is credited anyway. "
            "'Resell the service' is an unresolved boundary: this sign-off grants no permission to expose raw or "
            "bulk ARAMGG data or to effectively resell the API through paid membership."
        ),
    ),
)
