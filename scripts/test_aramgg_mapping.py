#!/usr/bin/env python3
"""The ARAMGG response mapping against the DOCUMENTED schemas.

Every payload here is built from the TypeScript interfaces in ARAMGG's developer
documentation (DataApiConfig, ApiEnvelope, PublicAugment, PublicChampion,
ChampionAugmentsRawItem; see aramgg_adapter_contract.CONFIRMED_CONTRACT). They
are shape fixtures, not provider data: identities come from our own roster and
CDragon catalog, the numbers are arbitrary. The first authenticated probe is
what confirms the real responses match these shapes.
"""

import json
import os
import shutil
import tempfile
import unittest
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path

import fetch_aramgg_stats as lane
from aramgg_adapter_contract import (
    CONFIRMED_CONTRACT,
    BatchValidationError,
    drop_zero_game_rows,
    validate_normalized_batch,
)
from aramgg_client import AuthError, CreditBudgetExceeded, HttpStatusError
from aramgg_feeds import build_feeds
from aramgg_normalize import AramggNormalizer, patch_from_client_version
from aramgg_raw_archive import RawArchive
from augment_stats_identity import load_identity_context
import validate_stats_feeds

ROOT = Path(__file__).resolve().parent.parent
REAL = ROOT / "data" / "internal"
NOW = datetime(2026, 9, 27, 12, 0, tzinfo=timezone.utc)
GAME_PATCH, DATA_VERSION = "16.19", "16.19.1"
ROSTER = json.loads((ROOT / "public" / "data" / "champions.json").read_text(encoding="utf-8"))["champions"]
# one row per augment id, as the provider's list has (our catalog can carry an id twice)
CATALOG = list({a["augmentId"]: a for a in json.loads((REAL / "augments.json").read_text(encoding="utf-8"))["augments"]
                if a.get("augmentId") and a.get("rarity") in ("silver", "gold", "prismatic")}.values())
IDENTITY = load_identity_context()
RARITY_CODE = {"silver": 0, "gold": 1, "prismatic": 2}


# ── documented shapes ──────────────────────────────────────────────────────
def config(game_patch=GAME_PATCH, data_version=DATA_VERSION):
    return {"service": "aramgg-data-api", "schemaVersion": 1, "apiVersion": "v1", "locale": "en",
            "gamePatch": game_patch, "apiRelease": int(data_version.rsplit(".", 1)[1]), "dataVersion": data_version,
            "generatedAt": "2026-09-27T11:53:47.580Z", "publishedAt": "2026-09-27T11:53:47.580Z",
            "dataBasePath": "/api/v1/en/data", "docs": "/api/v1/en/docs/cf-data-api.md",
            "electron": {"latestVersion": "0.2.17", "downloadUrl": "https://example.invalid"}}


def envelope(resource, data, game_patch=GAME_PATCH, data_version=DATA_VERSION, total=True):
    meta = {"service": "aramgg-data-api", "schemaVersion": 1, "apiVersion": "v1", "locale": "en",
            "gamePatch": game_patch, "apiRelease": 1, "dataVersion": data_version,
            "generatedAt": "2026-09-27T11:53:47.580Z", "publishedAt": "2026-09-27T11:53:47.580Z",
            "resource": resource}
    if total:
        meta["total"] = len(data)
    return {"meta": meta, "data": data}


def public_stats(win, pick, *, date="2026-09-26", source="tencent", region="CN", games=None, wins=None, tier=2,
                 game_patch=GAME_PATCH, **extra):
    return {"tier": tier, "wins": wins, "games": games, "winRate": win, "pickRate": pick, "gamePatch": game_patch,
            "date": date, "source": source, "region": region, **extra}


def public_augment(i, a, *, stats_available=True, enabled=True, **stats):
    win = 0.40 + (i % 20) / 100
    return {"id": 1000 + i, "name": a["name"], "rarity": RARITY_CODE[a["rarity"]], "rarityName": a["rarity"],
            "rarityDisplayName": a["rarity"].title(), "iconUrl": None, "key": a["augmentId"], "enabled": enabled,
            "description": None, "tooltip": None, "statsAvailable": stats_available,
            "stats": public_stats(round(win, 4), 0.05, **stats) if stats_available else
            {k: None for k in ("tier", "wins", "games", "winRate", "pickRate", "gamePatch", "date", "source", "region")},
            "stages": [], "topChampions": []}


def public_champion(i, c, *, ranked=True, **stats):
    return {"id": int(c["id"]), "alias": c["name"].replace(" ", ""), "name": c["name"], "title": None, "roles": [],
            "iconUrl": "https://example.invalid/icon.png",
            "stats": public_stats(round(0.44 + (i % 12) / 100, 4), 0.058, **stats) if ranked else None}


def raw_champion(cid, augments, *, version=GAME_PATCH, date="2026-09-26", source="tencent", bare=False):
    stats = {"augments": augments, "tier": "2", "win_rate": None, "num_games": None, "pick_rate": "0.058",
             "source": source, "region": "CN"}
    tup = [str(cid), json.dumps(stats), version, date]
    return tup if bare else [tup]


def tencent_row(rank, pick="0.1234", tier="2", total="30"):
    # Outcome fields are nullable; this helper defaults to a suppressed/not-published pair row.
    return {"tier": tier, "rank": str(rank), "total": total, "num_win_games": None, "win_rate": None,
            "num_games": None, "pick_rate": pick}


def client_upload_outcome(win_rate="0.438", games="5094", wins="2231", *, game_patch="16.18", date="2026-09-21",
                          generated_at="2026-09-21T09:08:31.933Z", minimum_games=255):
    # The published pair triplet as the raw endpoint serves it (probe 2026-09-30): ARAMGG's own
    # client-upload aggregate with its own population, patch and date, next to Tencent's pick_rate.
    row = {"win_rate": win_rate, "num_games": games, "num_win_games": wins,
           "win_rate_source": "aramgg-client-upload", "win_rate_region": "WORLD",
           "win_rate_minimum_games": minimum_games}
    if game_patch is not None:
        row["win_rate_game_patch"] = game_patch
    if date is not None:
        row["win_rate_date"] = date
    if generated_at is not None:
        row["win_rate_generated_at"] = generated_at
    return row


class Payloads:
    """One whole documented sync for the real roster and catalog."""

    def __init__(self, champions=ROSTER, augments=CATALOG):
        self.version = config()
        self.augment_rows = [public_augment(i, a) for i, a in enumerate(augments)]
        self.global_ = envelope("augments", self.augment_rows)
        self.index_rows = [public_champion(i, c) for i, c in enumerate(champions)]
        self.index = envelope("champions", self.index_rows)
        ids = [r["id"] for r in self.augment_rows[:12]]
        self.details = {str(c["id"]): raw_champion(c["id"], {str(a): tencent_row(n + 1) for n, a in enumerate(ids)})
                        for c in champions}


class FakeClient:
    """The raw client over documented payloads; counts what was fetched."""

    def __init__(self, payloads, credits_remaining=None, key_ok=True, missing=(), redeploy_after=None):
        self.p = payloads
        self.calls = []
        self.credits_remaining = credits_remaining
        self.key_ok = key_ok
        self.missing = set(missing)
        # after this many per-champion requests, config.json names another release
        self.redeploy_after = redeploy_after

    def verify_key(self):
        self.calls.append("verify-key")
        if not self.key_ok:
            raise AuthError("global-augment-stats: HTTP 401; the key was rejected (not retried)")

    def credit_cost(self, capability):
        return {"version": 0, "global-augment-stats": 1, "champion-index": 1, "champion-detail": 1}[capability]

    def fetch_version_payload(self):
        self.calls.append("version")
        details = sum(1 for c in self.calls if c.startswith("detail:"))
        if self.redeploy_after is not None and details >= self.redeploy_after:
            return config(data_version="16.19.2")
        return self.p.version

    def fetch_global_augment_payload(self):
        self.calls.append("global")
        return self.p.global_

    def fetch_champion_index_payload(self):
        self.calls.append("index")
        return self.p.index

    def fetch_champion_detail_payload(self, cid):
        self.calls.append(f"detail:{cid}")
        if cid in self.missing:
            raise HttpStatusError(f"champion-detail /data/champion-augments/{cid}.json: HTTP 404", 404)
        return self.p.details[cid]


def normalize(p: Payloads, normalizer=None):
    n = normalizer or AramggNormalizer()
    ids = n.champion_ids(p.index)
    return n.normalize(p.version, p.global_, p.index, {cid: p.details[cid] for cid in ids}), n


# ── the mapping ────────────────────────────────────────────────────────────
class PatchLabels(unittest.TestCase):
    def test_client_version_to_year_patch(self):
        self.assertEqual(patch_from_client_version("16.19", "x"), "26.19")
        self.assertEqual(patch_from_client_version("15.24", "x"), "25.24")

    def test_non_client_versions_rejected(self):
        for bad in ("16.19.1", "26", "abc", None, 16.19, "14.1", "31.1", " 16.19"):
            with self.subTest(bad=bad), self.assertRaises(BatchValidationError):
                patch_from_client_version(bad, "x")


class Mapping(unittest.TestCase):
    def setUp(self):
        self.p = Payloads(champions=ROSTER[:3], augments=CATALOG[:14])

    def test_documented_sync_maps_to_the_normalized_boundary(self):
        batch, n = normalize(self.p)
        obs = batch.observation
        self.assertEqual((obs.patch, obs.source_patch, obs.data_version), ("26.19", "16.19", "16.19.1"))
        # the source gives dates only: the feed keeps the (earliest) date and invents no time
        self.assertEqual((obs.data_date, obs.observed_at), ("2026-09-26", None))
        self.assertEqual(obs.published_at, "2026-09-27T11:53:47.580Z")
        g = batch.global_augments[0]
        self.assertEqual((g.source_id, g.source_key, g.rarity, g.availability), ("1000", CATALOG[0]["augmentId"],
                                                                                   CATALOG[0]["rarity"], "live"))
        self.assertEqual((g.win_rate_pct, g.pick_rate_pct, g.games, g.wins), (40.0, 5.0, None, None))
        self.assertEqual(g.population, "tencent/CN")
        champ = batch.champions[0]
        self.assertEqual(champ.source_champion_id, ROSTER[0]["id"])
        self.assertEqual((champ.win_rate_pct, champ.pick_rate_pct, champ.games), (44.0, 5.8, None))
        self.assertEqual(len(champ.augments), 12)
        row = champ.augments[0]
        self.assertEqual((row.win_rate_pct, row.games, row.wins, row.win_rate_semantics), (None, None, None, "not-published"))
        self.assertEqual((row.pick_rate_pct, row.source_rank, row.source_tier), (12.34, 1, 2))
        validate_normalized_batch(batch, CONFIRMED_CONTRACT, now=NOW)

    def test_rows_follow_the_official_rank_not_the_payload_order(self):
        ids = [r["id"] for r in self.p.augment_rows[:3]]
        cid = ROSTER[0]["id"]
        self.p.details[cid] = raw_champion(cid, {str(ids[0]): tencent_row(3), str(ids[1]): tencent_row(1),
                                                 str(ids[2]): tencent_row(2)})
        batch, _ = normalize(self.p)
        self.assertEqual([r.source_augment_id for r in batch.champions[0].augments], [str(ids[1]), str(ids[2]), str(ids[0])])

    def test_string_numbers_and_a_bare_tuple_parse(self):
        cid = ROSTER[1]["id"]
        self.p.details[cid] = raw_champion(cid, {str(self.p.augment_rows[0]["id"]): tencent_row(1, pick="0.25")}, bare=True)
        batch, _ = normalize(self.p)
        self.assertEqual(batch.champions[1].augments[0].pick_rate_pct, 25.0)

    def test_unpublished_rows_are_reported_not_filled(self):
        self.p.augment_rows[1] = public_augment(1, CATALOG[1], stats_available=False)
        self.p.index_rows[2] = public_champion(2, ROSTER[2], ranked=False)
        self.p.global_ = envelope("augments", self.p.augment_rows)
        self.p.index = envelope("champions", self.p.index_rows)
        batch, n = normalize(self.p)
        self.assertNotIn("1001", [g.source_id for g in batch.global_augments])
        self.assertEqual(n.report["globalAugmentsNotPublished"], ["1001"])
        self.assertEqual(n.report["championsNotRanked"], [ROSTER[2]["id"]])
        self.assertEqual(len(batch.champions), 2)

    def test_rarity_from_the_numeric_code_when_the_name_is_missing(self):
        self.p.augment_rows[0]["rarityName"] = None
        self.p.global_ = envelope("augments", self.p.augment_rows)
        batch, _ = normalize(self.p)
        self.assertEqual(batch.global_augments[0].rarity, CATALOG[0]["rarity"])

    def test_retired_and_unknown_availability(self):
        self.p.augment_rows[0]["enabled"] = False
        self.p.augment_rows[1]["enabled"] = None
        self.p.global_ = envelope("augments", self.p.augment_rows)
        batch, _ = normalize(self.p)
        self.assertEqual([g.availability for g in batch.global_augments[:2]], ["retired", "unknown"])

    def test_champion_augment_not_in_the_augment_list_is_reported(self):
        cid = ROSTER[0]["id"]
        self.p.details[cid] = raw_champion(cid, {"999999": tencent_row(1), str(self.p.augment_rows[0]["id"]): tencent_row(2)})
        batch, n = normalize(self.p)
        self.assertEqual([r.source_augment_id for r in batch.champions[0].augments], ["1000"])
        self.assertEqual(n.report["championAugmentsNotInAugmentList"], [[cid, "999999"]])

    def test_complete_raw_pair_outcome_is_champion_specific(self):
        cid = ROSTER[0]["id"]
        aid = str(self.p.augment_rows[0]["id"])
        own = {**tencent_row(1), "win_rate": "0.58", "num_games": "400", "num_win_games": "232"}
        self.p.details[cid] = raw_champion(cid, {aid: own})
        batch, n = normalize(self.p)
        row = batch.champions[0].augments[0]
        self.assertEqual((row.win_rate_semantics, row.win_rate_pct, row.games, row.wins),
                         ("champion-specific", 58.0, 400, 232))
        self.assertEqual(n.report["championAugmentOutcomesPublished"], [[cid, aid]])
        validate_normalized_batch(batch, CONFIRMED_CONTRACT, now=NOW)

    def test_pair_win_rate_keeps_its_own_provenance(self):
        # G18: the triplet is ARAMGG's WORLD client-upload aggregate of an earlier patch, not the
        # Tencent CN snapshot that ranks the row and publishes its pick_rate
        cid = ROSTER[0]["id"]
        aid = str(self.p.augment_rows[0]["id"])
        self.p.details[cid] = raw_champion(cid, {aid: {**tencent_row(1), **client_upload_outcome()}})
        batch, _ = normalize(self.p)
        row = batch.champions[0].augments[0]
        self.assertEqual((row.win_rate_pct, row.games, row.wins), (43.8, 5094, 2231))
        self.assertEqual(row.population, "tencent/CN")
        self.assertEqual((row.win_rate_population, row.win_rate_patch, row.win_rate_date, row.win_rate_generated_at,
                          row.win_rate_min_games),
                         ("aramgg-client-upload/WORLD", "26.18", "2026-09-21", "2026-09-21T09:08:31.933Z", 255))
        # the release is still dated by its own snapshot, not by the older pair outcomes
        self.assertEqual(batch.observation.data_date, "2026-09-26")
        validate_normalized_batch(batch, CONFIRMED_CONTRACT, now=NOW)

    def test_a_pair_win_rate_without_a_patch_or_date_reads_unknown(self):
        cid = ROSTER[0]["id"]
        aid = str(self.p.augment_rows[0]["id"])
        outcome = client_upload_outcome(game_patch=None, date=None, generated_at=None)
        self.p.details[cid] = raw_champion(cid, {aid: {**tencent_row(1), **outcome}})
        batch, _ = normalize(self.p)
        row = batch.champions[0].augments[0]
        self.assertEqual((row.win_rate_population, row.win_rate_patch, row.win_rate_date, row.win_rate_generated_at),
                         ("aramgg-client-upload/WORLD", None, None, None))

    def test_malformed_pair_win_rate_provenance_fails_closed(self):
        cid = ROSTER[0]["id"]
        aid = str(self.p.augment_rows[0]["id"])
        for bad in ({"win_rate_game_patch": "16.18.1"}, {"win_rate_game_patch": 16.18},
                    {"win_rate_date": "2026-02-31"}, {"win_rate_generated_at": "yesterday"},
                    {"win_rate_minimum_games": -1}):
            with self.subTest(bad=bad):
                self.p.details[cid] = raw_champion(cid, {aid: {**tencent_row(1), **client_upload_outcome(), **bad}})
                with self.assertRaises(BatchValidationError):
                    normalize(self.p)

    def test_all_null_raw_pair_outcome_stays_not_published(self):
        cid = ROSTER[0]["id"]
        aid = str(self.p.augment_rows[0]["id"])
        self.p.details[cid] = raw_champion(cid, {aid: tencent_row(1)})
        batch, n = normalize(self.p)
        row = batch.champions[0].augments[0]
        self.assertEqual((row.win_rate_semantics, row.win_rate_pct, row.games, row.wins),
                         ("not-published", None, None, None))
        self.assertIn([cid, aid], n.report["championAugmentOutcomesNotPublished"])

    def test_partial_raw_pair_outcome_fails_closed(self):
        cid = ROSTER[0]["id"]
        aid = str(self.p.augment_rows[0]["id"])
        for partial in (
            {"win_rate": "0.58"},
            {"num_games": "400"},
            {"num_win_games": "232"},
            {"win_rate": "0.58", "num_games": "400"},
        ):
            with self.subTest(partial=partial):
                self.p.details[cid] = raw_champion(cid, {aid: {**tencent_row(1), **partial}})
                with self.assertRaises(BatchValidationError):
                    normalize(self.p)

    def test_pair_outcome_ratio_is_validated(self):
        cid = ROSTER[0]["id"]
        aid = str(self.p.augment_rows[0]["id"])
        own = {**tencent_row(1), "win_rate": "0.58", "num_games": "400", "num_win_games": "200"}
        self.p.details[cid] = raw_champion(cid, {aid: own})
        batch, _ = normalize(self.p)
        with self.assertRaises(BatchValidationError):
            validate_normalized_batch(batch, CONFIRMED_CONTRACT, now=NOW)

    def test_zero_game_global_row_is_dropped_before_validation(self):
        self.p.augment_rows[0] = public_augment(0, CATALOG[0], games=0, wins=0, source="iesdev", region="WORLD")
        self.p.global_ = envelope("augments", self.p.augment_rows)
        batch, _ = normalize(self.p)
        with self.assertRaises(BatchValidationError):
            validate_normalized_batch(batch, CONFIRMED_CONTRACT, now=NOW)
        kept, dropped = drop_zero_game_rows(batch)
        self.assertEqual(dropped.global_augments, ("1000",))
        validate_normalized_batch(kept, CONFIRMED_CONTRACT, now=NOW)

    def test_wins_above_games_rejected(self):
        self.p.augment_rows[0] = public_augment(0, CATALOG[0], games=100, wins=101, source="iesdev", region="WORLD")
        self.p.global_ = envelope("augments", self.p.augment_rows)
        batch, _ = normalize(self.p)
        with self.assertRaises(BatchValidationError):
            validate_normalized_batch(batch, CONFIRMED_CONTRACT, now=NOW)

    def test_release_identity(self):
        self.assertEqual(AramggNormalizer().release_identity(config()), "16.19.1")
        self.assertEqual(AramggNormalizer().release_patch(config()), "26.19")

    def test_the_earliest_date_dates_the_feed(self):
        # one fresh row must not make an old release look fresh
        for row in self.p.augment_rows:
            row["stats"]["date"] = "2026-09-10"
        self.p.augment_rows[0]["stats"]["date"] = "2026-09-26"
        self.p.global_ = envelope("augments", self.p.augment_rows)
        batch, n = normalize(self.p)
        self.assertEqual(batch.observation.data_date, "2026-09-10")
        self.assertEqual(n.report["sourceDates"], {"earliest": "2026-09-10", "latest": "2026-09-26", "spreadDays": 16})
        with self.assertRaises(BatchValidationError):
            validate_normalized_batch(batch, CONFIRMED_CONTRACT, now=NOW)

    def test_a_date_already_begun_somewhere_is_not_in_the_future(self):
        # a China-local date is "tomorrow" in UTC for eight hours of every day (e.g. the 22:00 UTC run)
        for row in self.p.augment_rows:
            row["stats"]["date"] = "2026-09-28"
        for row in self.p.index_rows:
            row["stats"]["date"] = "2026-09-28"
        for c in ROSTER[:3]:
            self.p.details[c["id"]] = raw_champion(c["id"], {"1000": tencent_row(1)}, date="2026-09-28")
        self.p.global_ = envelope("augments", self.p.augment_rows)
        self.p.index = envelope("champions", self.p.index_rows)
        batch, _ = normalize(self.p)
        validate_normalized_batch(batch, CONFIRMED_CONTRACT, now=datetime(2026, 9, 27, 22, 0, tzinfo=timezone.utc))
        with self.assertRaises(BatchValidationError):  # but not a date that has begun nowhere yet
            validate_normalized_batch(batch, CONFIRMED_CONTRACT, now=datetime(2026, 9, 27, 9, 0, tzinfo=timezone.utc))

    def test_a_champion_with_an_all_null_ranking_is_not_ranked(self):
        self.p.index_rows[2]["stats"] = {k: None for k in self.p.index_rows[2]["stats"]}
        self.p.index = envelope("champions", self.p.index_rows)
        n = AramggNormalizer()
        self.assertNotIn(ROSTER[2]["id"], n.champion_ids(self.p.index))
        batch, n = normalize(self.p)
        self.assertEqual(n.report["championsNotRanked"], [ROSTER[2]["id"]])

    def test_a_row_without_its_documented_pick_rate_is_left_out_and_reported(self):
        cid = ROSTER[0]["id"]
        self.p.details[cid] = raw_champion(cid, {"1000": {**tencent_row(1), "pick_rate": None},
                                                 "1001": tencent_row(2)})
        batch, n = normalize(self.p)
        self.assertEqual([r.source_augment_id for r in batch.champions[0].augments], ["1001"])
        self.assertEqual(n.report["championAugmentsWithoutPickRate"], [[cid, "1000"]])

    def test_a_champion_whose_file_is_missing_keeps_its_ranking_without_rows(self):
        cid = ROSTER[0]["id"]
        n = AramggNormalizer()
        details = {c: self.p.details[c] for c in n.champion_ids(self.p.index)}
        details[cid] = None
        batch = n.normalize(self.p.version, self.p.global_, self.p.index, details)
        self.assertEqual(batch.champions[0].augments, ())
        self.assertEqual(batch.champions[0].win_rate_pct, 44.0)
        self.assertEqual(n.report["perChampionFileMissing"], [cid])

    def test_rarity_codes_must_be_documented_integers(self):
        for code in (True, 1.0, 3, "1"):
            with self.subTest(code=code):
                self.p.augment_rows[0]["rarityName"] = None
                self.p.augment_rows[0]["rarity"] = code
                self.p.global_ = envelope("augments", self.p.augment_rows)
                batch, n = normalize(self.p)
                self.assertIn("1000", n.report["augmentsWithoutRarity"])

    def test_the_other_population_threshold_is_kept(self):
        self.p.augment_rows[0] = public_augment(0, CATALOG[0], games=2500, wins=1400,
                                                winRateSource="aramgg-client-upload", winRateRegion="WORLD",
                                                winRateMinimumGames=255)
        self.p.global_ = envelope("augments", self.p.augment_rows)
        batch, _ = normalize(self.p)
        g = batch.global_augments[0]
        self.assertEqual((g.population, g.win_rate_population, g.win_rate_min_games),
                         ("tencent/CN", "aramgg-client-upload/WORLD", 255))


class FailsClosed(unittest.TestCase):
    def setUp(self):
        self.p = Payloads(champions=ROSTER[:3], augments=CATALOG[:14])

    def bad(self):
        with self.assertRaises(BatchValidationError):
            normalize(self.p)

    def test_release_changed_between_requests(self):
        self.p.global_ = envelope("augments", self.p.augment_rows, data_version="16.19.2")
        self.bad()

    def test_truncated_list(self):
        self.p.global_["meta"]["total"] = len(self.p.augment_rows) + 5
        self.bad()

    def test_duplicates(self):
        self.p.index = envelope("champions", self.p.index_rows + [self.p.index_rows[0]])
        self.bad()
        self.p = Payloads(champions=ROSTER[:3], augments=CATALOG[:14])
        self.p.global_ = envelope("augments", self.p.augment_rows + [self.p.augment_rows[0]])
        self.bad()

    def test_percent_where_fractions_are_documented(self):
        self.p.augment_rows[0]["stats"]["winRate"] = 52.3
        self.p.global_ = envelope("augments", self.p.augment_rows)
        self.bad()

    def test_not_an_envelope(self):
        self.p.global_ = self.p.augment_rows
        self.bad()

    def test_other_service(self):
        self.p.version = {**config(), "service": "something-else"}
        self.bad()

    def test_other_schema_version(self):
        self.p.version = {**config(), "schemaVersion": 2}
        self.bad()
        self.p = Payloads(champions=ROSTER[:3], augments=CATALOG[:14])
        self.p.global_["meta"]["schemaVersion"] = 2
        self.bad()

    def test_impossible_dates(self):
        self.p.augment_rows[0]["stats"]["date"] = "2026-02-31"
        self.p.global_ = envelope("augments", self.p.augment_rows)
        self.bad()

    def test_data_version_not_of_this_patch(self):
        self.p.version = config(data_version="16.18.3")
        self.bad()

    def test_malformed_per_champion_file(self):
        cid = ROSTER[0]["id"]
        for payload in ({"not": "a tuple"}, [[cid, "{not json"]], [[ROSTER[1]["id"], json.dumps({"augments": {}})]],
                        [[cid, json.dumps({"no": "augments"})]]):
            with self.subTest(payload=payload):
                self.p.details[cid] = payload
                self.bad()

    def test_payloads_for_other_champions_than_the_ranking(self):
        n = AramggNormalizer()
        with self.assertRaises(BatchValidationError):
            n.normalize(self.p.version, self.p.global_, self.p.index, {ROSTER[0]["id"]: self.p.details[ROSTER[0]["id"]]})

    def test_mid_rollover_release(self):
        # every per-champion file still on the previous patch: nothing from it may carry the new label
        for c in ROSTER[:3]:
            self.p.details[c["id"]] = raw_champion(c["id"], {"1000": tencent_row(1)}, version="16.18")
        self.bad()

    def test_one_champion_on_the_old_patch_is_left_out(self):
        p = Payloads(champions=ROSTER[:40], augments=CATALOG[:14])
        cid = ROSTER[0]["id"]
        p.details[cid] = raw_champion(cid, {"1000": tencent_row(1)}, version="16.18")
        batch, n = normalize(p)
        self.assertEqual(batch.champions[0].augments, ())
        self.assertEqual(n.report["otherPatchRows"], [["champion", cid, "16.18"]])

    def test_rollover_is_judged_per_resource(self):
        # 3 of 40 champions (7.5%) on the old patch is a rollover, however many augments are fine
        p = Payloads(champions=ROSTER[:40], augments=CATALOG[:200])
        for c in ROSTER[:3]:
            p.details[c["id"]] = raw_champion(c["id"], {"1000": tencent_row(1)}, version="16.18")
        with self.assertRaises(BatchValidationError):
            normalize(p)

    def test_no_source_dates(self):
        for row in self.p.augment_rows:
            row["stats"]["date"] = None
        for row in self.p.index_rows:
            row["stats"]["date"] = None
        for c in ROSTER[:3]:
            self.p.details[c["id"]] = [[c["id"], self.p.details[c["id"]][0][1], GAME_PATCH]]
        self.p.global_ = envelope("augments", self.p.augment_rows)
        self.p.index = envelope("champions", self.p.index_rows)
        self.bad()


# ── the lane with the real normalizer ──────────────────────────────────────
class LaneWithDocumentedPayloads(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        for name in lane.FEEDS + lane.COMPANIONS:
            shutil.copy(REAL / name, self.dir / name)
        # Tests must not inherit the checked-in provider release. Once a real
        # ARAMGG snapshot is committed, copying it verbatim would make
        # run_refresh() take the unchanged-release shortcut before these fake
        # clients exercise identity, credit, rollover and archive behavior.
        # Give the temporary baseline a distinct observation identity instead.
        for name in lane.FEEDS:
            path = self.dir / name
            doc = json.loads(path.read_text(encoding="utf-8"))
            doc["dataVersion"] = "fixture-baseline"
            doc["observationKey"] = "fixture-baseline"
            path.write_text(json.dumps(doc), encoding="utf-8")
        self.payloads = Payloads()
        # a resumable archive is opt-in per test: passed explicitly as archive_dir=self.archive
        self.archive = Path(tempfile.mkdtemp())

    def tearDown(self):
        shutil.rmtree(self.dir)
        shutil.rmtree(self.archive)

    def refresh(self, client=None, now=NOW, identity_ctx=IDENTITY, **kw):
        return lane.run_refresh(client or FakeClient(self.payloads), AramggNormalizer(), CONFIRMED_CONTRACT,
                                data_dir=self.dir, identity_ctx=identity_ctx, roster=ROSTER, now=lambda: now, **kw)

    def with_null_aliases(self, source_ids):
        """IDENTITY plus reviewed "no catalog card" decisions for these provider rows."""
        extra = {sid: {"sourceSlug": sid, "augmentId": None, "reason": "test", "reviewedAt": "2026-09-29"}
                 for sid in source_ids}
        return replace(IDENTITY, aliases={**IDENTITY.aliases, **extra})

    def assert_failed_on_the_augment_list(self, stage, **kw):
        """Refused after augments.json (1 credit): no champion list, no per-champion file, nothing promoted."""
        before = {n: (self.dir / n).read_bytes() for n in lane.FEEDS}
        client = FakeClient(self.payloads)
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(client=client, **kw)
        self.assertEqual(ctx.exception.stage, stage, ctx.exception)
        self.assertEqual(client.calls, ["version", "global"])
        self.assertEqual({n: (self.dir / n).read_bytes() for n in lane.FEEDS}, before)
        return ctx.exception

    def test_a_new_live_augment_costs_only_the_augment_list(self):
        self.payloads.augment_rows[0].update(name="Brand New Augment", key="BrandNewAugment")
        self.assert_failed_on_the_augment_list("identity")

    def test_the_augment_feed_checks_run_before_the_champion_list(self):
        with self.subTest("reviewed provider-only rows push the resolved share under the floor"):
            self.payloads = Payloads()
            rows = self.payloads.augment_rows[:len(self.payloads.augment_rows) // 8]
            for i, r in enumerate(rows):
                r.update(name=f"Provider Only {i}", key=f"ProviderOnly{i}")
            error = self.assert_failed_on_the_augment_list(
                "preflight", identity_ctx=self.with_null_aliases(str(r["id"]) for r in rows))
            self.assertIn("resolved to a CDragon id", str(error))
        with self.subTest("win rates off the percent scale"):
            self.payloads = Payloads()
            for r in self.payloads.augment_rows:
                r["stats"]["winRate"] = 0.004
            error = self.assert_failed_on_the_augment_list("preflight")
            self.assertIn("median live win rate", str(error))
        with self.subTest("too few live augments"):
            self.payloads = Payloads()
            for r in self.payloads.augment_rows[100:]:
                r["enabled"] = False
            error = self.assert_failed_on_the_augment_list("preflight")
            self.assertIn("live augments <", str(error))

    def test_a_stale_no_match_review_blocks_before_the_champion_list(self):
        # reviewed as "no catalog card", but the catalog now has the provider's key at this rarity
        row = self.payloads.augment_rows[0]
        self.assertIn(row["key"], IDENTITY.known_ids)
        error = self.assert_failed_on_the_augment_list("identity", identity_ctx=self.with_null_aliases([str(row["id"])]))
        self.assertIn("alias:stale", str(error))

    def feed(self, name):
        return json.loads((self.dir / name).read_text(encoding="utf-8"))

    def test_documented_sync_promotes_valid_feeds(self):
        summary = self.refresh(structural_patch="26.19")
        stats, build = self.feed("augment-stats-feed.json"), self.feed("champion-build-feed.json")
        self.assertEqual(summary["champions"], len(ROSTER))
        self.assertEqual(summary["semantics"], "not-published")
        for doc in (stats, build):
            self.assertEqual(doc["provenance"]["provider"], "aramgg")
            self.assertEqual((doc["patch"], doc["dataVersion"]), ("26.19", "16.19.1"))
            self.assertEqual(doc["provenance"]["observation"]["sourcePatch"], "16.19")
            self.assertEqual(doc["dataDate"], "2026-09-26")
            self.assertEqual(doc["provenance"]["providerSourceClaim"], CONFIRMED_CONTRACT.provider_source_claim)
        # identity by Riot's own key, not by display name
        self.assertEqual(stats["counts"]["resolvedByKey"], stats["counts"]["rows"])
        self.assertEqual(stats["units"]["pickRate"]["status"], "unconfirmed")
        rows = [r for c in build["champions"].values() for r in c["augments"]]
        self.assertTrue(rows and all(r["winRate"] is None and "games" not in r for r in rows))
        self.assertEqual(build["semantics"]["augments[].winRate"]["rowsNotPublished"], len(rows))
        self.assertEqual(rows[0]["sourceRank"], 1)
        self.assertEqual(validate_stats_feeds.validate(self.dir).errors, [])

    def test_pair_outcomes_keep_their_own_provenance_in_the_feed(self):
        # G18: ARAMGG's client-upload outcomes must not be relabelled as the Tencent CN snapshot
        first = str(ROSTER[0]["id"])
        for cid, payload in self.payloads.details.items():
            stats = json.loads(payload[0][1])
            for n, row in enumerate(stats["augments"].values()):
                unknown = cid == first and n == 0
                row.update(client_upload_outcome("0.58", "400", "232", game_patch=None if unknown else "16.18",
                                                 date=None if unknown else "2026-09-21"))
            payload[0][1] = json.dumps(stats)
        self.refresh()
        build = self.feed("champion-build-feed.json")
        self.assertEqual(build["provenance"]["laneVersion"], 5)
        self.assertEqual(build["semantics"]["augments[].winRate"]["status"], "champion-specific")
        # the release keeps the snapshot's own labels; each outcome carries its own
        self.assertEqual((build["patch"], build["dataDate"]), ("26.19", "2026-09-26"))
        rows = [r for c in build["champions"].values() for r in c["augments"]]
        self.assertTrue(all(r["population"] == "tencent/CN" and r["winRatePopulation"] == "aramgg-client-upload/WORLD"
                            and r["winRateMinimumGames"] == 255 for r in rows))
        unknown = [r for r in rows if "winRatePatch" not in r]
        self.assertEqual(len(unknown), 1)
        self.assertNotIn("winRateDate", unknown[0])
        self.assertTrue(all((r["winRatePatch"], r["winRateDate"], r["winRateGeneratedAt"])
                            == ("26.18", "2026-09-21", "2026-09-21T09:08:31.933Z") for r in rows if r is not unknown[0]))
        self.assertEqual(build["populations"]["championAugmentWinRates"], {"aramgg-client-upload/WORLD": len(rows)})
        self.assertEqual(build["winRatePatchesSeen"], {"26.18": len(rows) - 1, "unstated": 1})
        self.assertEqual(build["winRateDates"], {"earliest": "2026-09-21", "latest": "2026-09-21"})
        for field in ("winRatePopulation", "winRatePatch", "winRateDate", "winRateGeneratedAt", "winRateMinimumGames"):
            self.assertIn(f"champions.*.augments[].{field}", build["fieldProvenance"])
        self.assertEqual(validate_stats_feeds.validate(self.dir).errors, [])

    def test_unchanged_release_spends_nothing_and_keeps_the_clocks(self):
        self.refresh()
        first = self.feed("augment-stats-feed.json")
        later = datetime(2026, 9, 27, 22, 0, tzinfo=timezone.utc)
        client = FakeClient(self.payloads)
        summary = self.refresh(client=client, now=later)
        self.assertTrue(summary["unchanged"])
        self.assertEqual(client.calls, ["version", "verify-key"])  # config.json + a HEAD: 0 credits
        again = self.feed("augment-stats-feed.json")
        self.assertEqual(again["checkedAt"], later.isoformat())
        for key in ("fetchedAt", "observedAt", "observationFirstSeenAt", "rows"):
            self.assertEqual(again[key], first[key])

    def test_new_release_is_fetched_again(self):
        self.refresh()
        self.payloads.version = config(data_version="16.19.2")
        self.payloads.global_["meta"]["dataVersion"] = "16.19.2"
        self.payloads.index["meta"]["dataVersion"] = "16.19.2"
        client = FakeClient(self.payloads)
        summary = self.refresh(client=client, now=datetime(2026, 9, 27, 22, 0, tzinfo=timezone.utc))
        self.assertNotIn("unchanged", summary)
        self.assertEqual(self.feed("champion-build-feed.json")["dataVersion"], "16.19.2")
        self.assertIn("global", client.calls)

    def test_sync_the_day_cannot_finish_is_refused_before_spending(self):
        before = {n: (self.dir / n).read_bytes() for n in lane.FEEDS}
        client = FakeClient(self.payloads, credits_remaining=40)
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(client=client)
        self.assertEqual(ctx.exception.stage, "fetch")
        self.assertIsInstance(ctx.exception.__cause__, CreditBudgetExceeded)
        self.assertFalse([c for c in client.calls if c.startswith("detail:")])
        self.assertEqual({n: (self.dir / n).read_bytes() for n in lane.FEEDS}, before)

    def test_patch_far_from_the_structural_patch_is_refused_before_spending(self):
        before = {n: (self.dir / n).read_bytes() for n in lane.FEEDS}
        client = FakeClient(self.payloads)
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(client=client, structural_patch="26.14")
        self.assertEqual(ctx.exception.stage, "release")
        self.assertEqual(client.calls, ["version"])  # nothing paid for
        self.assertEqual({n: (self.dir / n).read_bytes() for n in lane.FEEDS}, before)

    def test_unchanged_release_with_a_rejected_key_is_a_failure_not_a_check(self):
        self.refresh()
        before = {n: (self.dir / n).read_bytes() for n in lane.FEEDS}
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(client=FakeClient(self.payloads, key_ok=False),
                         now=datetime(2026, 9, 27, 22, 0, tzinfo=timezone.utc))
        self.assertEqual(ctx.exception.stage, "verify-key")
        self.assertEqual({n: (self.dir / n).read_bytes() for n in lane.FEEDS}, before)

    def test_unchanged_release_far_from_the_structural_patch_is_refused(self):
        self.refresh()
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(structural_patch="26.23", now=datetime(2026, 9, 27, 22, 0, tzinfo=timezone.utc))
        self.assertEqual(ctx.exception.stage, "release")

    def test_list_problems_are_found_before_any_per_champion_request(self):
        self.payloads.global_["meta"]["dataVersion"] = "16.19.2"
        client = FakeClient(self.payloads)
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(client=client)
        self.assertEqual(ctx.exception.stage, "release")
        self.assertFalse([c for c in client.calls if c.startswith("detail:")])

    def test_a_deployment_during_the_loop_is_not_promoted(self):
        before = {n: (self.dir / n).read_bytes() for n in lane.FEEDS}
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(client=FakeClient(self.payloads, redeploy_after=len(ROSTER) // 2))
        self.assertEqual(ctx.exception.stage, "release")
        self.assertEqual({n: (self.dir / n).read_bytes() for n in lane.FEEDS}, before)

    def test_a_missing_champion_file_is_reported_not_fatal(self):
        cid = ROSTER[5]["id"]
        summary = self.refresh(client=FakeClient(self.payloads, missing=[cid]))
        build = self.feed("champion-build-feed.json")
        self.assertEqual(build["provenance"]["normalizerReport"]["perChampionFileMissing"], [cid])
        self.assertEqual(summary["champions"], len(ROSTER))

    def test_the_feed_is_dated_by_the_source_and_keyed_by_the_measurement(self):
        self.refresh()
        stats = self.feed("augment-stats-feed.json")
        self.assertEqual((stats["dataDate"], stats["observedAt"], stats["observationKey"]),
                         ("2026-09-26", None, "dataDate:2026-09-26"))
        # a redeploy of the same snapshot under a new apiRelease keeps the repeat clock
        first = stats["observationFirstSeenAt"]
        self.payloads.version = config(data_version="16.19.2")
        self.payloads.global_["meta"]["dataVersion"] = "16.19.2"
        self.payloads.index["meta"]["dataVersion"] = "16.19.2"
        self.refresh(now=datetime(2026, 9, 27, 22, 0, tzinfo=timezone.utc))
        self.assertEqual(self.feed("augment-stats-feed.json")["observationFirstSeenAt"], first)

    def test_structural_cross_check(self):
        lane.check_patch_against_structural("26.19", "26.19")
        lane.check_patch_against_structural("26.17", "26.19")
        lane.check_patch_against_structural("26.24", "27.1")
        lane.check_patch_against_structural("26.19", None)
        for stats, structural in (("26.16", "26.19"), ("36.19", "26.19"), ("26.19", "27.19"), ("26.20", "27.3")):
            with self.subTest(stats=stats), self.assertRaises(lane.ReleaseMismatch):
                lane.check_patch_against_structural(stats, structural)

    # ── raw archive: archive / resume / replay ──────────────────────────────
    @staticmethod
    def _boom_at(name):
        return lambda s: (_ for _ in ()).throw(OSError("stop")) if s == name else None

    def test_archive_captures_every_payload_as_it_arrives(self):
        summary = self.refresh(archive_dir=self.archive)
        archive = RawArchive(self.archive)
        self.assertIsNotNone(archive.version_payload())
        self.assertIsNotNone(archive.global_payload())
        self.assertIsNotNone(archive.index_payload())
        self.assertEqual(set(archive.load_details()), {str(c["id"]) for c in ROSTER})
        self.assertEqual(archive.data_version(), summary["dataVersion"])

    def test_resume_after_a_mid_loop_crash_only_fetches_the_missing_champions(self):
        first_client = FakeClient(self.payloads)
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(client=first_client, archive_dir=self.archive, checkpoint=self._boom_at("mid-champion-fetch"))
        self.assertEqual(ctx.exception.stage, "fetch")
        already = len(RawArchive(self.archive).load_details())
        self.assertTrue(0 < already < len(ROSTER), already)
        self.assertEqual(sum(1 for c in first_client.calls if c.startswith("detail:")), already)

        second_client = FakeClient(self.payloads)
        summary = self.refresh(client=second_client, archive_dir=self.archive, resume=True)
        self.assertEqual(summary["champions"], len(ROSTER))
        self.assertEqual(sum(1 for c in second_client.calls if c.startswith("detail:")), len(ROSTER) - already)
        self.assertEqual(len(RawArchive(self.archive).load_details()), len(ROSTER))

        # fully archived now: a further resume needs zero more per-champion credits
        third_client = FakeClient(self.payloads, credits_remaining=0)
        self.refresh(client=third_client, archive_dir=self.archive, resume=True,
                     now=datetime(2026, 9, 27, 22, 0, tzinfo=timezone.utc))
        self.assertEqual(sum(1 for c in third_client.calls if c.startswith("detail:")), 0)

    def test_resume_budget_check_counts_only_what_is_missing(self):
        with self.assertRaises(lane.RefreshFailed):
            self.refresh(archive_dir=self.archive, checkpoint=self._boom_at("mid-champion-fetch"))
        already = len(RawArchive(self.archive).load_details())
        missing = len(ROSTER) - already
        # exactly enough for what's missing, nowhere near enough for a from-scratch fetch
        client = FakeClient(self.payloads, credits_remaining=missing)
        summary = self.refresh(client=client, archive_dir=self.archive, resume=True,
                               now=datetime(2026, 9, 27, 22, 0, tzinfo=timezone.utc))
        self.assertEqual(summary["champions"], len(ROSTER))

    def test_replay_makes_no_requests_and_recovers_a_post_fetch_failure(self):
        before = {n: (self.dir / n).read_bytes() for n in lane.FEEDS}
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(archive_dir=self.archive, checkpoint=self._boom_at("after-normalization"))
        self.assertEqual(ctx.exception.stage, "normalize")
        self.assertEqual({n: (self.dir / n).read_bytes() for n in lane.FEEDS}, before)
        self.assertEqual(len(RawArchive(self.archive).load_details()), len(ROSTER))

        # client=None: the replay path structurally cannot touch the client
        summary = lane.run_refresh(None, AramggNormalizer(), CONFIRMED_CONTRACT, data_dir=self.dir,
                                   identity_ctx=IDENTITY, roster=ROSTER, now=lambda: NOW,
                                   archive_dir=self.archive, replay=True)
        self.assertEqual(summary["champions"], len(ROSTER))
        self.assertEqual(validate_stats_feeds.validate(self.dir).errors, [])

    def test_replay_fails_closed_on_an_incomplete_archive(self):
        def replay():
            return lane.run_refresh(None, AramggNormalizer(), CONFIRMED_CONTRACT, data_dir=self.dir,
                                    identity_ctx=IDENTITY, roster=ROSTER, now=lambda: NOW,
                                    archive_dir=self.archive, replay=True)

        with self.subTest("no archive at all"):
            with self.assertRaises(lane.RefreshFailed) as ctx:
                replay()
            self.assertEqual(ctx.exception.stage, "replay")

        with self.subTest("missing some champion payloads"):
            archive = RawArchive(self.archive)
            identity = AramggNormalizer().release_identity(self.payloads.version)
            archive.ensure_version(identity, self.payloads.version)
            archive.set_global(self.payloads.global_)
            archive.set_index(self.payloads.index)
            only = str(ROSTER[0]["id"])
            archive.set_detail(only, self.payloads.details[only])
            with self.assertRaises(lane.RefreshFailed) as ctx:
                replay()
            self.assertEqual(ctx.exception.stage, "replay")
            self.assertIn("missing", str(ctx.exception))

    def test_a_new_data_version_invalidates_the_old_archive(self):
        with self.assertRaises(lane.RefreshFailed):
            self.refresh(archive_dir=self.archive, checkpoint=self._boom_at("mid-champion-fetch"))
        already = len(RawArchive(self.archive).load_details())
        self.assertTrue(0 < already < len(ROSTER), already)

        self.payloads.version = config(data_version="16.19.2")
        self.payloads.global_["meta"]["dataVersion"] = "16.19.2"
        self.payloads.index["meta"]["dataVersion"] = "16.19.2"
        client = FakeClient(self.payloads)
        summary = self.refresh(client=client, archive_dir=self.archive, resume=True,
                               now=datetime(2026, 9, 27, 22, 0, tzinfo=timezone.utc))
        self.assertNotIn("unchanged", summary)
        # a new release must never reuse the old release's archived payloads
        self.assertEqual(sum(1 for c in client.calls if c.startswith("detail:")), len(ROSTER))
        self.assertEqual(RawArchive(self.archive).data_version(), "16.19.2")

    def test_resume_and_replay_are_mutually_exclusive(self):
        # a precondition on the call itself, checked before any work starts —
        # not a failed refresh attempt, so it's a bare ValueError, not RefreshFailed
        with self.assertRaises(ValueError):
            self.refresh(archive_dir=self.archive, resume=True, replay=True)

    def test_replay_needs_an_archive_dir(self):
        with self.assertRaises(ValueError):
            lane.run_refresh(None, AramggNormalizer(), CONFIRMED_CONTRACT, data_dir=self.dir,
                             identity_ctx=IDENTITY, roster=ROSTER, now=lambda: NOW, replay=True)

    # ── the production proof: roster gate, candidate, run record, replay, promotion ──
    def tmp(self):
        path = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, path, True)
        return path

    @staticmethod
    def files(root):
        return {p.relative_to(root).as_posix(): p.read_bytes() for p in sorted(root.rglob("*")) if p.is_file()}

    def test_the_roster_gate_reports_before_any_per_champion_request(self):
        client = FakeClient(self.payloads)
        seen = []
        self.refresh(client=client, expected_champions=len(ROSTER),
                     log=lambda message: seen.append((message, list(client.calls))))
        gate = [(message, calls) for message, calls in seen if message.startswith("roster gate:")]
        self.assertEqual(len(gate), 1)
        message, calls = gate[0]
        self.assertEqual(message, f"roster gate: expected={len(ROSTER)} mapped={len(ROSTER)} missing=0 "
                                  f"duplicates=0 extra=0")
        self.assertEqual(calls, ["version", "global", "index"])

    def test_the_roster_gate_refuses_before_spending(self):
        dropped = str(ROSTER[7]["id"])
        cases = {
            "a production champion the provider does not rank": dict(drop=dropped),
            "a roster of another size than expected": dict(expected=len(ROSTER) + 1),
            "two roster rows with one Riot id": dict(roster=ROSTER + [{**ROSTER[3], "slug": "copy"}]),
        }
        for label, case in cases.items():
            with self.subTest(label):
                self.payloads = Payloads()
                if "drop" in case:
                    self.payloads.index_rows = [r for r in self.payloads.index_rows if str(r["id"]) != case["drop"]]
                    self.payloads.index = envelope("champions", self.payloads.index_rows)
                client = FakeClient(self.payloads)
                before = {n: (self.dir / n).read_bytes() for n in lane.FEEDS}
                with self.assertRaises(lane.RefreshFailed) as ctx:
                    lane.run_refresh(client, AramggNormalizer(), CONFIRMED_CONTRACT, data_dir=self.dir,
                                     identity_ctx=IDENTITY, roster=case.get("roster", ROSTER), now=lambda: NOW,
                                     expected_champions=case.get("expected", len(ROSTER)))
                self.assertEqual(ctx.exception.stage, "roster")
                self.assertFalse([c for c in client.calls if c.startswith("detail:")])
                self.assertEqual({n: (self.dir / n).read_bytes() for n in lane.FEEDS}, before)

    def test_candidate_mode_builds_everything_and_promotes_nothing(self):
        before = self.files(self.dir)
        candidate = self.tmp()
        summary = self.refresh(candidate_dir=candidate)
        self.assertEqual(self.files(self.dir), before)
        expected = ["augment-stats-feed.json", "champion-build-feed.json",
                    "stats-snapshots/2026-09-26/augment-stats-feed.json.gz",
                    "stats-snapshots/2026-09-26/champion-build-feed.json.gz"]
        self.assertEqual(summary["candidate"], expected)
        self.assertEqual(summary["promoted"], [])
        self.assertEqual(sorted(self.files(candidate)), expected)
        self.assertEqual(json.loads((candidate / "champion-build-feed.json").read_text())["provenance"]["provider"],
                         "aramgg")

    def test_another_providers_snapshot_of_the_same_day_is_replaced(self):
        # the site's 24H change reads the snapshot of the day before, and only from the same provider:
        # a day this lane's feeds are dated by must not keep another provider's numbers
        from stats_snapshots import read_snapshot, snapshot_bytes
        day = self.dir / "stats-snapshots" / "2026-09-26"
        day.mkdir(parents=True)
        for feed in ("augment-stats-feed", "champion-build-feed"):
            doc = json.loads((REAL / f"{feed}.json").read_text(encoding="utf-8"))
            (day / f"{feed}.json.gz").write_bytes(snapshot_bytes(feed, {**doc, "provenance": {
                **doc["provenance"], "provider": "arammayhem.com"}}, "2026-09-26"))
        candidate = self.tmp()
        summary = self.refresh(candidate_dir=candidate)
        self.assertIn("stats-snapshots/2026-09-26/champion-build-feed.json.gz", summary["candidate"])
        self.refresh()
        for feed in ("augment-stats-feed", "champion-build-feed"):
            snap = read_snapshot(day / f"{feed}.json.gz")
            self.assertEqual((snap["provenance"]["provider"], snap["dataVersion"]), ("aramgg", "16.19.1"))
        # this provider's own snapshot of the day stays write-once
        first = (day / "champion-build-feed.json.gz").read_bytes()
        self.payloads.version = config(data_version="16.19.2")
        self.payloads.global_["meta"]["dataVersion"] = "16.19.2"
        self.payloads.index["meta"]["dataVersion"] = "16.19.2"
        self.refresh(now=datetime(2026, 9, 27, 22, 0, tzinfo=timezone.utc))
        self.assertEqual((day / "champion-build-feed.json.gz").read_bytes(), first)

    def test_candidate_mode_never_takes_the_unchanged_release_shortcut(self):
        self.refresh()
        before = self.files(self.dir)
        candidate = self.tmp()
        summary = self.refresh(candidate_dir=candidate, now=datetime(2026, 9, 27, 22, 0, tzinfo=timezone.utc))
        self.assertNotIn("unchanged", summary)
        self.assertEqual(self.files(self.dir), before)
        self.assertIn("champion-build-feed.json", self.files(candidate))

    def test_a_candidate_dir_must_start_empty(self):
        candidate = self.tmp()
        (candidate / "left-over.json").write_text("{}", encoding="utf-8")
        client = FakeClient(self.payloads)
        with self.assertRaises(ValueError):
            self.refresh(client=client, candidate_dir=candidate)
        self.assertEqual(client.calls, [])

    def test_the_archive_keeps_the_release_after_the_loop_and_a_run_record(self):
        self.refresh(archive_dir=self.archive, expected_champions=len(ROSTER))
        archive = RawArchive(self.archive)
        self.assertEqual(archive.version_end_payload(), self.payloads.version)
        run = archive.run_record()
        self.assertEqual((run["dataVersion"], run["fetchStartedAt"], run["fetchCompletedAt"]),
                         ("16.19.1", NOW.isoformat(), NOW.isoformat()))
        self.assertEqual(run["rosterGate"], {"expected": len(ROSTER), "roster": len(ROSTER), "mapped": len(ROSTER),
                                             "missing": [], "duplicates": [], "extra": []})
        self.assertEqual(len(run["fetchedThisRun"]), len(ROSTER))
        self.assertEqual(run["resumedFromArchive"], [])

    def test_a_deployment_during_the_loop_is_archived_and_refused(self):
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(client=FakeClient(self.payloads, redeploy_after=len(ROSTER) // 2), archive_dir=self.archive)
        self.assertEqual(ctx.exception.stage, "release")
        self.assertEqual(RawArchive(self.archive).version_end_payload()["dataVersion"], "16.19.2")

    def test_replay_reproduces_the_candidate_byte_for_byte_without_a_client(self):
        first, second = self.tmp(), self.tmp()
        self.refresh(archive_dir=self.archive, candidate_dir=first)
        lane.run_refresh(None, AramggNormalizer(), CONFIRMED_CONTRACT, data_dir=self.dir, identity_ctx=IDENTITY,
                         roster=ROSTER, now=lambda: NOW, archive_dir=self.archive, replay=True, candidate_dir=second)
        self.assertEqual(self.files(first), self.files(second))

    def install(self, candidate, *, feeds=True, snapshots=True):
        """Put a candidate's files into the checkout, where promotion would put them."""
        for name, data in self.files(candidate).items():
            if (feeds if name in lane.FEEDS else snapshots):
                (self.dir / name).parent.mkdir(parents=True, exist_ok=True)
                (self.dir / name).write_bytes(data)

    def test_a_candidate_is_the_same_whatever_the_checkout_already_holds(self):
        # frozen replay r1 (Q19): a checkout already holding this lane's snapshots of the day got a candidate of
        # the two feeds only, and a checkout already serving the observation passed on its first-seen time
        clean = self.tmp()
        self.refresh(candidate_dir=clean)
        self.assertEqual(len(self.files(clean)), 4)
        self.install(clean)
        holding_it = self.tmp()
        self.refresh(candidate_dir=holding_it)
        self.assertEqual(self.files(holding_it), self.files(clean))
        for name in lane.FEEDS:  # the same observation, first seen earlier
            doc = json.loads((self.dir / name).read_text(encoding="utf-8"))
            doc["observationFirstSeenAt"] = "2026-09-20T00:00:00+00:00"
            (self.dir / name).write_text(json.dumps(doc), encoding="utf-8")
        seen_earlier = self.tmp()
        self.refresh(candidate_dir=seen_earlier)
        self.assertEqual(self.files(seen_earlier), self.files(clean))

    def test_promotion_never_replaces_this_lanes_snapshot_of_a_day(self):
        candidate, earlier = self.tmp(), self.tmp()
        self.refresh(candidate_dir=candidate)
        # this lane already wrote a different snapshot of that day (an earlier run dated the same)
        self.refresh(candidate_dir=earlier, now=datetime(2026, 9, 27, 6, 0, tzinfo=timezone.utc))
        self.install(earlier, feeds=False)
        before = self.files(self.dir)
        with self.assertRaises(lane.PromotionRefused):
            lane.promote_candidate(candidate, self.dir, self.approval(candidate))
        self.assertEqual(self.files(self.dir), before)
        # the same bytes replace nothing: promoted
        self.install(candidate, feeds=False)
        lane.promote_candidate(candidate, self.dir, self.approval(candidate))
        for name, data in self.files(candidate).items():
            self.assertEqual((self.dir / name).read_bytes(), data, name)

    def test_promotion_never_restamps_an_observation_the_checkout_serves(self):
        earlier = self.tmp()
        self.refresh(candidate_dir=earlier, now=datetime(2026, 9, 27, 6, 0, tzinfo=timezone.utc))
        self.install(earlier, snapshots=False)  # this lane's feeds of the same observation, first seen at 06:00
        candidate = self.tmp()
        self.refresh(candidate_dir=candidate)
        before = self.files(self.dir)
        with self.assertRaises(lane.PromotionRefused):
            lane.promote_candidate(candidate, self.dir, self.approval(candidate))
        self.assertEqual(self.files(self.dir), before)

    def test_main_replays_a_candidate_without_a_key(self):
        from contextlib import redirect_stdout
        from io import StringIO
        from unittest.mock import patch
        self.refresh(archive_dir=self.archive)
        candidate = self.tmp()
        env = {k: v for k, v in os.environ.items() if k not in (CONFIRMED_CONTRACT.secret_env_var, lane.LANE_SWITCH)}
        with patch.dict(os.environ, env, clear=True), redirect_stdout(StringIO()):
            code = lane.main(["--enable", "--replay", "--archive-dir", str(self.archive),
                              "--candidate-dir", str(candidate), "--as-of", NOW.isoformat()])
        self.assertEqual(code, 0)
        self.assertIn("champion-build-feed.json", self.files(candidate))

    def test_credits_prove_the_key_with_a_free_head_only(self):
        from contextlib import redirect_stdout
        from io import StringIO
        from unittest.mock import patch
        import aramgg_client

        class Head:
            calls = []

            def __init__(self, contract, **kwargs):
                self.provider_credits = {"daily": 200, "remaining": 187}
                Head.calls.append(("init", kwargs.get("credit_budget")))

            def verify_key(self):
                Head.calls.append("HEAD")

            def __getattr__(self, name):  # any data request would be a spend
                raise AssertionError(f"{name} called")

        with patch.object(aramgg_client, "AramggHttpClient", Head), redirect_stdout(StringIO()) as out:
            self.assertEqual(lane.main(["--enable", "--credits"]), 0)
        self.assertEqual(Head.calls, [("init", 0), "HEAD"])
        report = json.loads(out.getvalue())
        self.assertEqual((report["daily"], report["remaining"]), (200, 187))

    def approval(self, candidate, **changes):
        from hashlib import sha256
        record = {"verdicts": {name: "PASS" for name in lane.REQUIRED_VERDICTS}, "confirmedBlockers": 0,
                  "validatorErrors": 0,
                  "files": {name: sha256(data).hexdigest() for name, data in self.files(candidate).items()}}
        record.update(changes)
        return record

    def test_an_approved_candidate_is_promoted_exactly(self):
        candidate = self.tmp()
        self.refresh(candidate_dir=candidate)
        summary = lane.promote_candidate(candidate, self.dir, self.approval(candidate))
        promoted = self.files(self.dir)
        for name, data in self.files(candidate).items():
            self.assertEqual(promoted[name], data, name)
        self.assertEqual(summary["promoted"], sorted(self.files(candidate)))
        self.assertEqual(validate_stats_feeds.validate(self.dir).errors, [])

    def test_promotion_needs_every_pass(self):
        candidate = self.tmp()
        self.refresh(candidate_dir=candidate)
        before = self.files(self.dir)
        for name in lane.REQUIRED_VERDICTS:
            for verdict in ("FAIL", "NEEDS_REVIEW", None):
                with self.subTest(name=name, verdict=verdict), self.assertRaises(lane.PromotionRefused):
                    approval = self.approval(candidate)
                    approval["verdicts"][name] = verdict
                    lane.promote_candidate(candidate, self.dir, approval)
        for changes in ({"confirmedBlockers": 1}, {"validatorErrors": 2}, {"confirmedBlockers": None}):
            with self.subTest(changes=changes), self.assertRaises(lane.PromotionRefused):
                lane.promote_candidate(candidate, self.dir, self.approval(candidate, **changes))
        self.assertEqual(self.files(self.dir), before)

    def test_a_candidate_changed_after_approval_is_refused(self):
        before = self.files(self.dir)
        for change in ("edit", "add", "remove"):
            with self.subTest(change):
                candidate = self.tmp()
                self.refresh(candidate_dir=candidate)
                approval = self.approval(candidate)
                feed = candidate / "champion-build-feed.json"
                if change == "edit":
                    feed.write_text(feed.read_text(encoding="utf-8").replace('"winRate"', '"winRate" ', 1),
                                    encoding="utf-8")
                elif change == "add":
                    (candidate / "extra.json").write_text("{}", encoding="utf-8")
                else:
                    feed.unlink()
                with self.assertRaises(lane.PromotionRefused):
                    lane.promote_candidate(candidate, self.dir, approval)
                self.assertEqual(self.files(self.dir), before)

    def test_a_failure_after_the_write_rolls_the_promotion_back(self):
        candidate = self.tmp()
        self.refresh(candidate_dir=candidate)
        before = self.files(self.dir)

        def boom(stage):
            if stage == "after-promotion":
                raise OSError("stop")

        with self.assertRaises(OSError):
            lane.promote_candidate(candidate, self.dir, self.approval(candidate), checkpoint=boom)
        self.assertEqual(self.files(self.dir), before)
        self.assertFalse((self.dir / "stats-snapshots").exists() and any((self.dir / "stats-snapshots").rglob("*.gz")))


class Probe(unittest.TestCase):
    def test_probe_fetches_four_resources_and_normalizes_one_champion(self):
        import probe_aramgg
        payloads = Payloads(champions=ROSTER[:5], augments=CATALOG[:30])
        client = FakeClient(payloads)
        out = probe_aramgg.probe(client, AramggNormalizer(), IDENTITY)
        self.assertEqual(client.calls, ["version", "global", "index", f"detail:{ROSTER[0]['id']}"])
        self.assertEqual((out["patch"], out["sourcePatch"], out["dataVersion"]), ("26.19", "16.19", "16.19.1"))
        self.assertEqual((out["dataDate"], out["observedAt"]), ("2026-09-26", None))
        self.assertEqual(out["augments"]["listed"], 30)
        self.assertEqual(out["augments"]["keyEqualsCdragonAugmentId"], out["augments"]["withKey"])
        self.assertEqual(out["champions"], {"listed": 5, "ranked": 5, "pickRateSumPct": 29.0})
        self.assertEqual(out["sampleChampion"]["winRateSemantics"], ["not-published"])
        self.assertEqual(out["populations"]["champion"], "tencent/CN")

    def test_probe_runs_the_client_with_a_three_credit_budget(self):
        import probe_aramgg
        from unittest.mock import patch
        seen = {}

        class Capture:
            def __init__(self, contract, **kwargs):
                seen.update(kwargs)
                raise CreditBudgetExceeded("stop here")

        with patch("aramgg_client.AramggHttpClient", Capture), self.assertRaises(CreditBudgetExceeded):
            probe_aramgg.main()
        self.assertEqual(seen["credit_budget"], 3)


if __name__ == "__main__":
    unittest.main()
