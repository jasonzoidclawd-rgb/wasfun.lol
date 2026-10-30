#!/usr/bin/env python3
"""ARAMKit's item, rarity and map files → data/internal/aramkit-extras.json.

Synthetic files in the shape read from ARAMKit on 2026-10-30 (release
data/16.21-20261028-630a0df07f2a) go through the real client and normalizer."""

import gzip
import io
import json
import unittest
from datetime import datetime, timezone
from urllib.error import HTTPError

import fetch_aramkit_extras as extras
from aramkit_client import AramkitHttpClient
from aramkit_contract import DATA_HOST

NOW = datetime(2026, 10, 30, 0, 0, tzinfo=timezone.utc)
RELEASE = "data/16.21-20261028-630a0df07f2a"
NAMES = extras.load_item_names()
# real catalog ids, in a stable order; 123430 is Rite of Ruin in ARAMKit's list
ITEM_IDS = sorted((int(i) for i in NAMES if i.isdigit() and int(i) < 10_000), key=int)[:80] + [123430]
FEED = {"dataVersion": RELEASE, "dataDate": "2026-10-28", "patch": "26.21", "provenance": {"provider": "aramkit"}}


def _row(iid: int, i: int, scale: float = 1.0) -> dict:
    return {"id": iid, "rank": i + 1, "tier": "S", "sampleCount": int((100_000 - i * 1000) * scale),
            "pickRate": round(0.02 - i * 0.0001, 4), "winRate": round(0.55 - i * 0.001, 4)}


def item_rankings(ids=ITEM_IDS) -> dict:
    lst = [_row(iid, i) for i, iid in enumerate(ids)]
    return {
        "all": lst,
        "slots": {str(s): [_row(iid, i, 1 / s) for i, iid in enumerate(ids)] for s in range(1, 7)},
        "roles": {r: {"all": [_row(iid, i, 0.2) for i, iid in enumerate(ids)], "slots": {}}
                  for r in ("Assassin", "Fighter", "Mage", "Marksman", "Support", "Tank")},
    }


def _odds(s: float, g: float, p: float, n: int = 1000) -> list[dict]:
    return [{"rarity": r, "sampleCount": int(n * v), "probability": v}
            for r, v in (("silver", s), ("gold", g), ("prismatic", p))]


def augment_rarity() -> dict:
    return {
        "stages": {
            "1": {"sampleCount": 22637199, "rows": _odds(0.120656, 0.600908, 0.278436)},
            "2": {"sampleCount": 22000000, "rows": _odds(0.15, 0.55, 0.30)},
        },
        "transitions": {
            "1-2": {"sampleCount": 22000000, "rows": [
                {"rarity": "silver", "sampleCount": 2600000, "next": _odds(0.0489, 0.5626, 0.3885)},
                {"rarity": "gold", "sampleCount": 13000000, "next": _odds(0.16, 0.55, 0.29)},
                {"rarity": "prismatic", "sampleCount": 6000000, "next": _odds(0.18, 0.56, 0.26)},
            ]},
        },
        "sequences": {"sampleCount": 18668862, "rows": []},
    }


def map_rankings() -> dict:
    return {"rows": [
        {"id": 1, "sampleCount": 2263719, "occurrenceRate": 1, "blueWinRate": 0.5206, "redWinRate": 0.4794,
         "averageGameDuration": 1010.9},
        {"id": 2, "sampleCount": 0, "occurrenceRate": 0, "blueWinRate": 0, "redWinRate": 0, "averageGameDuration": 0},
        {"id": 3, "sampleCount": 0, "occurrenceRate": 0, "blueWinRate": 0, "redWinRate": 0, "averageGameDuration": 0},
    ]}


def raw() -> dict:
    return {"item-rankings.json": item_rankings(), "augment-rarity.json": augment_rarity(),
            "map-rankings.json": map_rankings()}


class Build(unittest.TestCase):
    def doc(self, files=None):
        return extras.build(files or raw(), feed=FEED, names=NAMES, now=NOW)

    def test_items_are_keyed_by_name_with_slots_and_roles_in_percent(self):
        doc = self.doc()
        rite = doc["items"][NAMES["123430"].lower()]
        self.assertEqual(rite["id"], "123430")
        self.assertEqual(rite["all"]["winRate"], round((0.55 - 80 * 0.001) * 100, 2))
        self.assertEqual(sorted(rite["slots"]), ["1", "2", "3", "4", "5", "6"])
        self.assertEqual(sorted(rite["roles"]), ["assassin", "fighter", "mage", "marksman", "support", "tank"])
        # ARAMKit's tier letter is never kept (items are graded by build rate only)
        self.assertNotIn("tier", json.dumps(rite["all"]))
        self.assertEqual(doc["dataVersion"], RELEASE)

    def test_unknown_item_ids_are_reported_not_named(self):
        files = raw()
        files["item-rankings.json"]["all"].append(_row(999_999, 90))
        doc = self.doc(files)
        self.assertEqual(doc["unknownItemIds"], ["999999"])
        self.assertNotIn("999999", json.dumps(doc["items"]))

    def test_too_few_named_items_fail(self):
        files = raw()
        files["item-rankings.json"] = item_rankings(ITEM_IDS[:10])
        with self.assertRaises(extras.ExtrasError):
            self.doc(files)

    def test_rarity_odds_per_pick_and_after_each_rarity(self):
        r = self.doc()["rarity"]
        self.assertEqual(r["stages"]["1"]["odds"], {"silver": 12.07, "gold": 60.09, "prismatic": 27.84})
        self.assertEqual(r["next"]["1-2"]["silver"]["odds"]["prismatic"], 38.85)

    def test_odds_that_do_not_sum_to_one_fail(self):
        files = raw()
        files["augment-rarity.json"]["stages"]["1"]["rows"] = _odds(0.5, 0.5, 0.5)
        with self.assertRaises(extras.ExtrasError):
            self.doc(files)

    def test_unplayed_maps_are_left_out(self):
        maps = self.doc()["maps"]
        self.assertEqual([m["slug"] for m in maps], ["howling-abyss"])
        self.assertEqual((maps[0]["blueWinRate"], maps[0]["redWinRate"], maps[0]["durationSeconds"]), (52.06, 47.94, 1011))


class Fetch(unittest.TestCase):
    def test_reads_the_feeds_release_gzipped_and_retries_a_cut_off_body(self):
        body = json.dumps(map_rankings()).encode()
        packed = gzip.compress(body)
        calls = []

        class Resp(io.BytesIO):
            def __init__(self, data, headers):
                super().__init__(data)
                self.headers = headers

        def opener(request, timeout=None):
            calls.append((request.full_url, request.get_header("Accept-encoding")))
            if len(calls) == 1:  # the transfer stops short of Content-Length
                return Resp(packed[:10], {"Content-Length": str(len(packed)), "Content-Encoding": "gzip"})
            return Resp(packed, {"Content-Length": str(len(packed)), "Content-Encoding": "gzip"})

        client = AramkitHttpClient(opener=opener, sleep=lambda s: None, min_interval=0)
        client.data_path = RELEASE
        self.assertEqual(client.fetch_stats_file("map-rankings.json"), map_rankings())
        self.assertEqual(calls[0], (f"{DATA_HOST}/{RELEASE}/stats/all/map-rankings.json", "gzip"))
        self.assertEqual(len(calls), 2)

    def test_access_denied_writes_nothing(self):
        def opener(request, timeout=None):
            raise HTTPError(request.full_url, 403, "denied", {}, io.BytesIO(b""))

        client = AramkitHttpClient(opener=opener, sleep=lambda s: None, min_interval=0)
        client.data_path = RELEASE
        from aramgg_client import AramggError
        with self.assertRaises(AramggError):
            client.fetch_stats_file("item-rankings.json")


if __name__ == "__main__":
    unittest.main()
