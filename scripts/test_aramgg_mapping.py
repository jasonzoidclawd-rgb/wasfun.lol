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
import shutil
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

import fetch_aramgg_stats as lane
from aramgg_adapter_contract import (
    CONFIRMED_CONTRACT,
    BatchValidationError,
    drop_zero_game_rows,
    validate_normalized_batch,
)
from aramgg_client import CreditBudgetExceeded
from aramgg_feeds import build_feeds
from aramgg_normalize import AramggNormalizer, patch_from_client_version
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
    # docs: Tencent source — rank/tier/pick_rate; win_rate, num_win_games, num_games null
    return {"tier": tier, "rank": str(rank), "total": total, "num_win_games": None, "win_rate": None,
            "num_games": None, "pick_rate": pick}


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

    def __init__(self, payloads, credits_remaining=None):
        self.p = payloads
        self.calls = []
        self.credits_remaining = credits_remaining

    def credit_cost(self, capability):
        return {"version": 0, "global-augment-stats": 1, "champion-index": 1, "champion-detail": 1}[capability]

    def fetch_version_payload(self):
        self.calls.append("version")
        return self.p.version

    def fetch_global_augment_payload(self):
        self.calls.append("global")
        return self.p.global_

    def fetch_champion_index_payload(self):
        self.calls.append("index")
        return self.p.index

    def fetch_champion_detail_payload(self, cid):
        self.calls.append(f"detail:{cid}")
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
        self.assertEqual(obs.observed_at, "2026-09-26T00:00:00+00:00")  # latest source date, 00:00 UTC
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

    def test_champion_rates_with_their_own_denominator(self):
        cid = ROSTER[0]["id"]
        aid = str(self.p.augment_rows[0]["id"])
        own = {**tencent_row(1), "win_rate": "0.58", "num_games": "400", "num_win_games": "232"}
        no_games = {**tencent_row(2), "win_rate": "0.51"}
        self.p.details[cid] = raw_champion(cid, {aid: own}, source="iesdev")
        batch, _ = normalize(self.p)
        row = batch.champions[0].augments[0]
        self.assertEqual((row.win_rate_semantics, row.win_rate_pct, row.games, row.wins), ("champion-specific", 58.0, 400, 232))
        # the same rate without a source denominator cannot be shown to be the champion's own
        self.p.details[cid] = raw_champion(cid, {aid: no_games}, source="iesdev")
        batch, _ = normalize(self.p)
        self.assertEqual(batch.champions[0].augments[0].win_rate_semantics, "unknown")
        # a Tencent rate is never promoted to champion-specific, whatever it carries
        self.p.details[cid] = raw_champion(cid, {aid: own}, source="tencent")
        batch, _ = normalize(self.p)
        self.assertEqual(batch.champions[0].augments[0].win_rate_semantics, "unknown")

    def test_counts_without_a_rate_are_an_anomaly_not_data(self):
        cid = ROSTER[0]["id"]
        self.p.details[cid] = raw_champion(cid, {str(self.p.augment_rows[0]["id"]): {**tencent_row(1), "num_games": "300"}})
        batch, n = normalize(self.p)
        row = batch.champions[0].augments[0]
        self.assertEqual((row.win_rate_semantics, row.games), ("not-published", None))
        self.assertEqual(len(n.report["anomalies"]), 1)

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
        self.payloads = Payloads()

    def tearDown(self):
        shutil.rmtree(self.dir)

    def refresh(self, client=None, now=NOW, **kw):
        return lane.run_refresh(client or FakeClient(self.payloads), AramggNormalizer(), CONFIRMED_CONTRACT,
                                data_dir=self.dir, identity_ctx=IDENTITY, roster=ROSTER, now=lambda: now, **kw)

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

    def test_unchanged_release_spends_nothing_and_keeps_the_clocks(self):
        self.refresh()
        first = self.feed("augment-stats-feed.json")
        later = datetime(2026, 9, 27, 22, 0, tzinfo=timezone.utc)
        client = FakeClient(self.payloads)
        summary = self.refresh(client=client, now=later)
        self.assertTrue(summary["unchanged"])
        self.assertEqual(client.calls, ["version"])  # config.json only: 0 credits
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

    def test_patch_far_from_the_structural_patch_is_refused(self):
        before = {n: (self.dir / n).read_bytes() for n in lane.FEEDS}
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(structural_patch="26.14")
        self.assertEqual(ctx.exception.stage, "normalize")
        self.assertEqual({n: (self.dir / n).read_bytes() for n in lane.FEEDS}, before)

    def test_structural_cross_check(self):
        lane.check_patch_against_structural("26.19", "26.19")
        lane.check_patch_against_structural("26.17", "26.19")
        lane.check_patch_against_structural("26.24", "27.1")
        lane.check_patch_against_structural("26.19", None)
        for stats, structural in (("26.16", "26.19"), ("36.19", "26.19"), ("26.19", "27.19")):
            with self.subTest(stats=stats), self.assertRaises(lane.ReleaseMismatch):
                lane.check_patch_against_structural(stats, structural)


class Probe(unittest.TestCase):
    def test_probe_fetches_four_resources_and_normalizes_one_champion(self):
        import probe_aramgg
        payloads = Payloads(champions=ROSTER[:5], augments=CATALOG[:30])
        client = FakeClient(payloads)
        out = probe_aramgg.probe(client, AramggNormalizer(), IDENTITY)
        self.assertEqual(client.calls, ["version", "global", "index", f"detail:{ROSTER[0]['id']}"])
        self.assertEqual((out["patch"], out["sourcePatch"], out["dataVersion"]), ("26.19", "16.19", "16.19.1"))
        self.assertEqual(out["observedAt"], "2026-09-26T00:00:00+00:00")
        self.assertEqual(out["augments"]["listed"], 30)
        self.assertEqual(out["augments"]["keyEqualsCdragonAugmentId"], out["augments"]["withKey"])
        self.assertEqual(out["champions"], {"listed": 5, "ranked": 5, "pickRateSumPct": 29.0})
        self.assertEqual(out["sampleChampion"]["winRateSemantics"], ["not-published"])
        self.assertEqual(out["populations"]["champion"], "tencent/CN")

    def test_probe_budget_is_three_credits(self):
        import probe_aramgg
        self.assertEqual(probe_aramgg.PROBE_CREDITS, 3)


if __name__ == "__main__":
    unittest.main()
