#!/usr/bin/env python3
"""The ARAMGG adapter contract fails closed: an unconfirmed contract or a
malformed normalized batch never reaches the feed builders."""

import math
import unittest
from dataclasses import replace
from datetime import datetime, timezone

from aramgg_adapter_contract import (
    DEFAULT_UNCONFIRMED_CONTRACT,
    AramggApiContract,
    AramggEndpointContract,
    AramggRightsContract,
    BatchValidationError,
    ContractError,
    NormalizedAramggBatch,
    NormalizedAugmentStage,
    NormalizedChampion,
    NormalizedChampionAugment,
    NormalizedGlobalAugment,
    Observation,
    contract_missing_fields,
    validate_contract_for_ingest,
    validate_normalized_batch,
)

NOW = datetime(2026, 9, 27, 12, 0, tzinfo=timezone.utc)
TEXT = "documented"


def confirmed_contract() -> AramggApiContract:
    """Every field filled with a plausible confirmed value (test fixture only)."""
    endpoints = tuple(
        AramggEndpointContract(cap, path=f"/{cap}", method="GET", credits_per_request=1, max_page_size=0,
                               pagination="none", response_schema_reference="v1")
        for cap in ("version", "global-augment-stats", "champion-index", "champion-detail")
    )
    rights = AramggRightsContract(True, True, True, True, required_attribution=TEXT, cache_ttl_seconds=3600,
                                  prohibited_uses=(), redistribution_terms_reference=TEXT, cache_policy=TEXT,
                                  basis=TEXT)
    fields = {name: TEXT for name in AramggApiContract.__dataclass_fields__
              if name.endswith(("_denominator", "_semantics")) or name.startswith("population_")}
    return AramggApiContract(
        provider_source_claim=TEXT,
        base_url="https://example.invalid", auth_location="header", auth_name=TEXT, auth_value_format="{key}",
        rate_limit_requests=60, rate_limit_window_seconds=60, rate_limit_scope="key", burst_limit="none",
        max_concurrency=1, retry_after_header="Retry-After", rate_limit_429_behavior=TEXT,
        source_rate_scale="fraction-0-1",
        endpoints=endpoints, rights=rights, **fields,
    )


def aug(**over) -> NormalizedChampionAugment:
    base = dict(source_augment_id="a1", rarity="gold", win_rate_pct=55.0, pick_rate_pct=12.0, games=1000, wins=550,
                win_rate_semantics="champion-specific")
    return NormalizedChampionAugment(**{**base, **over})


def batch(champ_augs=None, champ_wr=52.0, champ_games=20000, obs=None, glob=None) -> NormalizedAramggBatch:
    return NormalizedAramggBatch(
        observation=obs or Observation(patch="26.19", observed_at="2026-09-27T10:00:00+00:00", data_version="v1"),
        global_augments=glob if glob is not None else (
            NormalizedGlobalAugment("a1", "A1", "gold", "live", 52.0, 20.0),
            NormalizedGlobalAugment("a2", "A2", "silver", "live", 49.0, 30.0),
        ),
        champions=(NormalizedChampion("yasuo", champ_wr, 10.0, champ_games,
                                      champ_augs if champ_augs is not None else (aug(),)),),
    )


class ContractReadiness(unittest.TestCase):
    def test_default_contract_fails_closed(self):
        # case 1/2: no key, no confirmed transport: nothing can be fetched
        with self.assertRaises(ContractError):
            validate_contract_for_ingest(DEFAULT_UNCONFIRMED_CONTRACT)

    def test_fixture_contract_is_ready(self):
        self.assertEqual(contract_missing_fields(confirmed_contract()), [])
        validate_contract_for_ingest(confirmed_contract())

    def test_blank_nan_and_bool_are_not_confirmations(self):
        for field, value in (("base_url", ""), ("base_url", "  "), ("rate_limit_requests", True),
                             ("champion_augment_games_semantics", ""), ("source_rate_scale", " ")):
            with self.subTest(field=field, value=value):
                self.assertIn(field, contract_missing_fields(replace(confirmed_contract(), **{field: value})))
        bad = replace(confirmed_contract().endpoints[0], credits_per_request=math.nan)
        c = replace(confirmed_contract(), endpoints=(bad,) + confirmed_contract().endpoints[1:])
        self.assertIn("endpoints[version].credits_per_request", contract_missing_fields(c))

    def test_wrong_types_raise_contract_error(self):
        for field, value in (("rate_limit_requests", "100"), ("burst_limit", "unlimited"), ("source_rate_scale", "percent")):
            with self.subTest(field=field), self.assertRaises(ContractError):
                validate_contract_for_ingest(replace(confirmed_contract(), **{field: value}))

    def test_duplicate_capability_is_unconfirmed(self):
        c = confirmed_contract()
        c = replace(c, endpoints=c.endpoints + (AramggEndpointContract("version"),))
        self.assertIn("endpoints[version] (declared twice)", contract_missing_fields(c))

    def test_cache_ttl_none_or_non_negative(self):
        ok = replace(confirmed_contract().rights, cache_ttl_seconds="none")
        validate_contract_for_ingest(replace(confirmed_contract(), rights=ok))
        for bad in (-5, math.inf):
            with self.subTest(ttl=bad), self.assertRaises(ContractError):
                validate_contract_for_ingest(replace(confirmed_contract(), rights=replace(ok, cache_ttl_seconds=bad)))

    def test_infinite_credits_rejected(self):
        c = confirmed_contract()
        bad = replace(c.endpoints[0], credits_per_request=math.inf)
        with self.assertRaises(ContractError):
            validate_contract_for_ingest(replace(c, endpoints=(bad,) + c.endpoints[1:]))

    def test_missing_right_blocks_all_ingest(self):
        rights = replace(confirmed_contract().rights, historical_snapshots_allowed=False)
        with self.assertRaises(ContractError):
            validate_contract_for_ingest(replace(confirmed_contract(), rights=rights))


class BatchValidation(unittest.TestCase):
    def ok(self, b: NormalizedAramggBatch) -> None:
        validate_normalized_batch(b, confirmed_contract(), now=NOW)

    def bad(self, b: NormalizedAramggBatch) -> None:
        with self.assertRaises(BatchValidationError):
            validate_normalized_batch(b, confirmed_contract(), now=NOW)

    def test_valid_batch_passes(self):
        self.ok(batch())

    def test_a_sixth_augment_pick_is_a_real_stage(self):
        # K/DA photocard rewards add up to two extra picks: a player has seen six screens in one
        # game, so one stage-6 row must not fail the whole batch
        stages = tuple(NormalizedAugmentStage(s, 55.0, 10.0, 100) for s in range(1, 7))
        self.ok(batch((aug(stages=stages, available_stages=tuple(range(1, 7))),)))
        for bad in ({"stages": (NormalizedAugmentStage(7, 55.0, 10.0, 100),)}, {"available_stages": (1, 7)}):
            with self.assertRaises(BatchValidationError):
                validate_normalized_batch(batch((aug(**bad),)), confirmed_contract(), now=NOW)

    def test_case7_unconverted_fractions_rejected(self):
        def glob(wr, pr):
            return tuple(NormalizedGlobalAugment(f"a{i}", f"A{i}", "gold", "live", wr, pr) for i in range(1, 26))
        # every rate left as a fraction
        self.bad(batch(champ_augs=(aug(win_rate_pct=0.55, games=None, wins=None, win_rate_semantics="unknown"),),
                       champ_wr=0.52, glob=glob(0.52, 0.2)))
        # only the win rates left as fractions: caught per field
        self.bad(batch(glob=glob(0.52, 20.0)))
        self.ok(batch(glob=glob(52.0, 20.0)))

    def test_small_pick_shares_are_legitimate(self):
        # 170 champions sharing 100% of picks: every share is under 1%, and that is fine
        champs = tuple(NormalizedChampion(f"c{i}", 50.0 + (i % 7), 100 / 170, None, (aug(games=None, wins=None, win_rate_semantics="unknown"),))
                       for i in range(170))
        glob = tuple(NormalizedGlobalAugment(f"a{i}", f"A{i}", "gold", "live", 50.0, 0.5) for i in range(1, 201))
        validate_normalized_batch(NormalizedAramggBatch(batch().observation, glob, champs), confirmed_contract(), now=NOW)

    def test_small_batches_skip_the_scale_heuristics(self):
        glob = (NormalizedGlobalAugment("a1", "A1", "gold", "live", 72.0, 20.0),)
        self.ok(batch(champ_wr=74.0, champ_augs=(aug(win_rate_pct=73.0, wins=730),), glob=glob))

    def test_stale_observation_rejected(self):
        self.bad(batch(obs=Observation("26.19", "2026-09-01T10:00:00Z", "v1")))

    def test_hotfix_patch_numbers_accepted(self):
        self.ok(batch(obs=Observation("26.19.1", "2026-09-27T10:00:00Z", "v1")))

    def test_case8_champion_without_augments_and_empty_batch(self):
        self.bad(batch(champ_augs=()))
        self.bad(NormalizedAramggBatch(batch().observation, (), ()))

    def test_one_new_champion_without_rows_is_not_a_parse_failure(self):
        # a champion the source lists before it has any augment rows; how many may be
        # empty is validate_stats_feeds.py's coverage floor
        full = batch()
        empty = NormalizedChampion("newchamp", 50.0, 1.0, None, ())
        self.ok(replace(full, champions=full.champions + (empty,)))

    def test_case9_duplicate_augments(self):
        self.bad(batch(champ_augs=(aug(), aug())))

    def test_case10_global_copy_row_cannot_carry_wins(self):
        self.bad(batch(champ_augs=(aug(win_rate_semantics="global-copy"),)))
        self.ok(batch(champ_augs=(aug(win_rate_semantics="global-copy", wins=None),)))

    def test_case11_zero_games(self):
        self.bad(batch(champ_augs=(aug(games=0, wins=0),)))
        self.bad(batch(champ_augs=(aug(games=0, wins=None, win_rate_semantics="unknown"),)))
        self.bad(batch(champ_games=0))

    def test_case12_null_games(self):
        self.bad(batch(champ_augs=(aug(games=None, wins=None),)))  # champion-specific needs games
        self.ok(batch(champ_augs=(aug(games=None, wins=None, win_rate_semantics="unknown"),)))

    def test_case13_wins_over_games_and_disagreeing_rate(self):
        self.bad(batch(champ_augs=(aug(games=100, wins=101),)))
        self.bad(batch(champ_augs=(aug(games=1000, wins=100),)))  # 10% vs a stated 55%
        self.bad(batch(champ_augs=(aug(games=30000, wins=16500),)))  # more games than the champion played

    def test_case14_timestamp_without_timezone_or_in_the_future(self):
        for stamp in ("2026-09-27T10:00:00", "2026-09-27", "2099-01-01T00:00:00Z"):
            with self.subTest(stamp=stamp):
                self.bad(batch(obs=Observation("26.19", stamp, "v1")))

    def test_case16_bad_patch_or_provider(self):
        self.bad(batch(obs=Observation("banana", "2026-09-27T10:00:00Z", "v1")))
        self.bad(batch(obs=Observation("26.19", "2026-09-27T10:00:00Z", "v1", provider="other")))
        self.bad(batch(obs=Observation(" 26.19 ", "2026-09-27T10:00:00Z", "v1")))

    def test_enums_and_types_raise_batch_errors(self):
        self.bad(batch(champ_augs=(aug(rarity="bronze"),)))
        self.bad(batch(champ_augs=(aug(win_rate_semantics="champion-own"),)))
        self.bad(batch(obs=Observation(None, "2026-09-27T10:00:00Z", "v1")))  # type: ignore[arg-type]
        self.bad(batch(obs=Observation("26.19", None, "v1")))  # type: ignore[arg-type]


class OwnerSignedRightsReading(unittest.TestCase):
    """The production rights reading is the owner's accepted-risk interpretation (2026-10-07), never 'rights
    confirmed': the wording is part of the contract, so a later edit cannot quietly upgrade it to a grant."""

    def test_basis_records_accepted_risk_not_a_grant(self):
        from aramgg_adapter_contract import CONFIRMED_CONTRACT

        basis = CONFIRMED_CONTRACT.rights.basis or ""
        for phrase in (
            "OWNER-ACCEPTED INTERPRETATION WITH RESIDUAL LEGAL/TERMS RISK",
            "NOT CONFIRMED PERMISSION",
            "only where compatible with Riot policy",
            "inferred rights with residual risk",
            "'Resell the service' is an unresolved boundary",
            "raw or bulk ARAMGG data",
        ):
            self.assertIn(phrase, basis)
        self.assertNotIn("rights confirmed", basis.lower())


if __name__ == "__main__":
    unittest.main()
