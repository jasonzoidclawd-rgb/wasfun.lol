#!/usr/bin/env python3
"""The own-data lane end to end over a fake store: a synthetic aggregate result in
the shape build_sql returns goes through the real client mapping, normalizer,
gate and refresh, and comes out as both feeds; plus the counting SQL's guards,
the gate and the gap rule's own-data switch."""

import json
import shutil
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

import check_upstream_change as upstream
import fetch_aramgg_stats as lane
import fetch_own_stats
from aramgg_adapter_contract import BatchValidationError, validate_contract_for_ingest
from aramkit_normalize import load_catalog
from augment_stats_identity import load_identity_context
from fetch_aramkit_stats import gap_reason
from wasfun_stats_client import WasfunStoreClient, build_sql, psql_runner, shape, store_patch
from wasfun_stats_contract import WASFUN_CONTRACT
from wasfun_stats_normalize import WasfunNormalizer, release

ROOT = Path(__file__).resolve().parent.parent
REAL = ROOT / "data" / "internal"
NOW = datetime(2026, 12, 11, 12, 0, tzinfo=timezone.utc)
ROSTER = json.loads((ROOT / "public" / "data" / "champions.json").read_text(encoding="utf-8"))["champions"]
BASE = json.loads((REAL / "augment-base-catalog.json").read_text(encoding="utf-8"))
IDENTITY = load_identity_context()
CATALOG = load_catalog()
POOL = fetch_own_stats.pool_roster_ids(BASE)
SLUG_BY_ROSTER = {str(r["cdragon"]["rosterId"]): r["slug"] for r in BASE["augments"]
                  if (r.get("cdragon") or {}).get("rosterId") is not None}
# cards the identity map knows, so the refresh's identity gate passes
CARDS = sorted((rid for rid in POOL if rid in CATALOG and CATALOG[rid]["augmentId"] in IDENTITY.known_ids), key=int)
GAMES = 600


def store_result(games: int = GAMES, *, extra_champion: tuple[str, int] | None = None, patch: str = "26.24") -> dict:
    """What build_sql returns: every roster champion `games` times; 60 cards a champion, rotated."""
    champions, pairs = [], []
    per_card = 60
    for i, c in enumerate(ROSTER):
        wins = games * (47 + i % 7) // 100
        champions.append([c["slug"], games, wins])
        for k in range(per_card):
            rid = CARDS[(i * per_card + k) % len(CARDS)]
            g = games // 4
            pairs.append([c["slug"], SLUG_BY_ROSTER[rid], g, g * (45 + (k + i) % 10) // 100])
        pairs.append([c["slug"], "not-a-catalog-augment", 3, 1])
    if extra_champion:
        champions.append([extra_champion[0], extra_champion[1], extra_champion[1] // 2])
    matches = games * len(ROSTER) // 10
    return {"patch": patch, "stored": matches + 40, "wrongShape": 3, "short": 30, "duplicates": 7,
            "matches": matches, "observedAt": "2026-12-11T03:04:05.678+00:00",
            "champions": champions, "pairs": pairs, "spells": [[ROSTER[0]["slug"], 32, 4, games // 2, games // 4]]}


def client_for(result: dict, patch: str = "26.24") -> WasfunStoreClient:
    calls = []

    def run_sql(sql: str) -> str:
        calls.append(sql)
        return json.dumps(result)

    client = WasfunStoreClient(patch, run_sql, roster=ROSTER, base_catalog=BASE)
    client.calls = calls
    return client


class Sql(unittest.TestCase):
    def test_counts_one_patch_by_content_and_never_writes(self):
        sql = build_sql("26.24.1")
        self.assertIn("m.patch = '26.24'", sql)
        self.assertIn("DISTINCT ON (fp)", sql)
        self.assertIn("d >= 480", sql)
        self.assertIn("NOT LIKE 'roster-317%'", sql)
        for verb in ("INSERT", "UPDATE", "DELETE", "DROP", "ALTER", "TRUNCATE"):
            self.assertNotIn(verb, sql.upper().replace("UPDATE_", ""))

    def test_a_client_version_or_garbage_never_reaches_the_query(self):
        for bad in ("16.24", "26.24'; drop table x; --", "", "26"):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                build_sql(bad)
        self.assertEqual(store_patch("27.1"), "27.1")


class PsqlSession(unittest.TestCase):
    def test_reads_sort_in_memory_not_in_temp_files(self):
        # 2026-12-17: the 26.24 champion-augment read failed writing a temp file ("No space left on device")
        seen = []

        class Done:
            returncode, stdout = 0, "{}"

        import subprocess
        real = subprocess.run
        subprocess.run = lambda argv, **kw: seen.append(argv) or Done()
        try:
            psql_runner("postgres://x", "psql")("select 1")
        finally:
            subprocess.run = real
        self.assertIn("set work_mem = '64MB'", seen[0])
        self.assertIn("set default_transaction_read_only = on", seen[0])
        self.assertEqual(seen[0][-1], "select 1")


class Mapping(unittest.TestCase):
    def test_slugs_map_to_riot_keys_and_roster_ids_and_the_rest_is_listed(self):
        result = store_result(extra_champion=("newchamp", 12))
        payloads = shape(result, {c["slug"]: str(c["id"]) for c in ROSTER},
                         {r["slug"]: {"rosterId": str(r["cdragon"]["rosterId"]), "rarity": r["rarity"], "name": r["name"]}
                          for r in BASE["augments"] if (r.get("cdragon") or {}).get("rosterId") is not None})
        first = str(ROSTER[0]["id"])
        self.assertEqual(payloads["index"][first]["games"], GAMES)
        self.assertEqual(payloads["unmapped"]["champions"], {"newchamp": 12})
        self.assertEqual(payloads["unmapped"]["augments"]["not-a-catalog-augment"], 3 * len(ROSTER))
        self.assertEqual(payloads["spells"][first], {"32+4": {"games": GAMES // 2, "wins": GAMES // 4}})
        self.assertEqual(sorted(r["rank"] for r in payloads["index"].values()), list(range(1, len(ROSTER) + 1)))

    def test_the_query_runs_once_per_refresh(self):
        client = client_for(store_result())
        client.fetch_version_payload()
        client.fetch_champion_index_payload()
        client.fetch_champion_detail_payload(str(ROSTER[0]["id"]))
        self.assertEqual(len(client.calls), 1)


class Release(unittest.TestCase):
    def test_release_names_the_patch_and_the_game_count(self):
        rel = release(client_for(store_result()).fetch_version_payload())
        self.assertEqual((rel["patch"], rel["dataDate"]), ("26.24", "2026-12-11"))
        self.assertTrue(rel["dataVersion"].startswith(f"wasfun/26.24-g{GAMES * len(ROSTER) // 10}-"))

    def test_an_empty_or_foreign_release_fails_closed(self):
        good = client_for(store_result()).fetch_version_payload()
        for bad in ({**good, "provider": "aramhex"}, {**good, "matches": 0}, {**good, "observedAt": "2026-12-11"},
                    {**good, "dataVersion": "wasfun/26.23-g1-x"}):
            with self.subTest(bad=bad), self.assertRaises(BatchValidationError):
                release(bad)

    def test_contract_is_ingest_ready(self):
        validate_contract_for_ingest(WASFUN_CONTRACT)


class Gate(unittest.TestCase):
    def test_ready_only_when_both_shares_reach_ninety_percent(self):
        client = client_for(store_result())
        client.quality()
        self.assertTrue(fetch_own_stats.gate(client.payloads, ROSTER, set(CARDS))["ready"])
        thin = client_for(store_result(games=300))
        thin.quality()
        g = fetch_own_stats.gate(thin.payloads, ROSTER, set(CARDS))
        self.assertFalse(g["ready"])
        self.assertEqual(g["champions"], [0, len(ROSTER)])


class Lane(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        for name in lane.FEEDS + lane.COMPANIONS:
            shutil.copy(REAL / name, self.dir / name)
        self.base = {**BASE, "augments": [r for r in BASE["augments"]
                                          if str((r.get("cdragon") or {}).get("rosterId")) in set(CARDS)
                                          or not ((r.get("cdragon") or {}).get("kiwi") or {}).get("pool")]}

    def tearDown(self):
        shutil.rmtree(self.dir)

    def run_lane(self, result, argv=("--enable",), structural="26.24"):
        return fetch_own_stats.main(list(argv), client=client_for(result, structural),
                                    normalizer=WasfunNormalizer(CATALOG), structural=structural, roster=ROSTER,
                                    base_catalog=self.base, data_dir=self.dir, identity_ctx=IDENTITY,
                                    now=lambda: NOW)

    def test_over_the_gate_promotes_own_feeds_as_a_whole(self):
        self.assertEqual(self.run_lane(store_result()), 0)
        for name in lane.FEEDS:
            doc = json.loads((self.dir / name).read_text(encoding="utf-8"))
            self.assertEqual((doc["provenance"]["provider"], doc["patch"]), ("wasfun", "26.24"))
            self.assertTrue(doc["dataVersion"].startswith("wasfun/26.24-g"))
        build = json.loads((self.dir / lane.FEEDS[1]).read_text(encoding="utf-8"))
        self.assertEqual(build["counts"]["champions"], len(ROSTER))

    def test_below_the_gate_is_a_skip_that_touches_nothing(self):
        before = (self.dir / lane.FEEDS[0]).read_bytes()
        self.assertEqual(self.run_lane(store_result(games=300)), 2)
        self.assertEqual((self.dir / lane.FEEDS[0]).read_bytes(), before)

    def test_check_promotes_nothing(self):
        before = (self.dir / lane.FEEDS[0]).read_bytes()
        self.assertEqual(self.run_lane(store_result(), argv=("--check",)), 0)
        self.assertEqual((self.dir / lane.FEEDS[0]).read_bytes(), before)

    def test_champions_the_roster_cannot_name_fail_the_refresh(self):
        before = (self.dir / lane.FEEDS[0]).read_bytes()
        self.assertEqual(self.run_lane(store_result(extra_champion=("newchamp", 5000))), 3)
        self.assertEqual((self.dir / lane.FEEDS[0]).read_bytes(), before)

    def test_off_unless_switched_on_and_no_database_is_a_skip(self):
        self.assertEqual(fetch_own_stats.main([]), 2)
        import os
        from unittest import mock
        with mock.patch.dict(os.environ, {"SUPABASE_DB_URL": ""}):
            self.assertEqual(fetch_own_stats.main(["--enable"], structural="26.24", roster=ROSTER,
                                                  base_catalog=BASE), 2)


class GapRule(unittest.TestCase):
    def test_the_own_lane_switch_makes_aramkit_step_aside_too(self):
        on = {"WASFUN_OWN_STATS_LANE": "on"}
        self.assertIn("Riot's patch is 26.24", gap_reason("26.23", "26.24", "26.23", environ=on))
        self.assertIsNone(gap_reason("26.24", "26.24", "26.24", environ=on))

    def test_an_aramkit_release_older_than_own_feeds_is_not_news(self):
        stats = {"provider": "wasfun", "patch": "26.24", "dataVersion": "wasfun/26.24-g20000-202612110304"}
        decide = lambda aramkit: upstream.decide(published="26.24", builds=set(), riot_patch="26.24",  # noqa: E731
                                                 cdragon_build=None, aramkit_published=stats["dataVersion"],
                                                 aramkit_release=aramkit, stats=stats)
        self.assertFalse(decide("data/16.23-20261120-c9fac5df0262")["refresh"])
        self.assertTrue(decide("data/16.24-20261212-0123456789ab")["refresh"])


if __name__ == "__main__":
    unittest.main()
