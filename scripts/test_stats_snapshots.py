#!/usr/bin/env python3
"""A snapshot that keeps a measured outcome keeps the evidence that interprets it.

Proof run 36798238905 (astraHigh A2): the champion snapshot kept 20,082 pair win
rates and dropped every wins, games and outcome-provenance field, and the
verifier missed it because it only checked snapshot == slim(feed).

    cd scripts && python3 -m unittest test_stats_snapshots

With ARAMGG_CANDIDATE (a candidate replayed by this code) and
ARAMGG_ORIGINAL_CANDIDATE (the proof run's own candidate) set, the frozen
16.19.2 snapshots are checked too: the replayed ones must pass, the proof
run's must fail.
"""

import copy
import gzip
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path

import stats_snapshots

BUILD, STATS = "champion-build-feed", "augment-stats-feed"
OUTCOME_FIELDS = ("wins", "games", "population", "winRatePopulation", "winRatePatch", "winRateDate",
                  "winRateGeneratedAt", "winRateMinimumGames")
# the champion snapshot row before the fix: these six keys only
OLD_PAIR_KEYS = ("rarity", "sourceSlug", "augmentId", "listPosition", "appearanceRate", "winRate")

MEASURED = {
    "rarity": "gold", "sourceSlug": "2128", "name": "Combusting Interest", "listPosition": 1,
    "appearanceRate": 32.55, "winRate": 56.7, "augmentId": "BloodMoneyBurn", "identity": "key",
    "sourceKey": "BloodMoneyBurn", "population": "tencent/CN", "sourceRank": 1, "sourceTier": 1,
    "wins": 567, "games": 1000, "winRatePopulation": "aramgg-client-upload/WORLD", "winRatePatch": "26.19",
    "winRateDate": "2026-09-26", "winRateGeneratedAt": "2026-09-26T16:48:05.608Z", "winRateMinimumGames": 255,
}
UNPUBLISHED = {
    "rarity": "silver", "sourceSlug": "1044", "name": "Escapade", "listPosition": 2, "appearanceRate": 4.1,
    "winRate": None, "augmentId": "Escapade", "identity": "key", "sourceKey": "Escapade",
    "population": "tencent/CN", "sourceRank": 2, "sourceTier": 2,
}
LEGACY_PAIR = {"rarity": "prismatic", "sourceSlug": "dropkick", "name": "Dropkick", "listPosition": 1,
               "appearanceRate": 9.81, "winRate": 56.28, "augmentId": "ARAM_Dropkick", "identity": "name"}


def build_feed(rows: list[dict], status: str = "champion-specific", provider: str = "aramgg") -> dict:
    return {"schemaVersion": 1, "feed": BUILD, "patch": "26.19", "dataDate": "2026-09-26",
            "provenance": {"provider": provider}, "semantics": {"augments[].winRate": {"status": status}},
            "champions": {"yasuo": {"sourceSlug": "157", "winRate": 51.2, "pickRate": 4.1, "patch": "26.19",
                                    "dataDate": "2026-09-26", "augments": rows, "items": {}}}}


def stats_feed(rows: list[dict]) -> dict:
    return {"schemaVersion": 1, "feed": STATS, "patch": "26.19", "dataDate": "2026-09-26",
            "provenance": {"provider": "aramgg"}, "rows": rows}


def global_row(**over) -> dict:
    return {"sourceSlug": "1001", "name": "Titan's Resolve", "rarity": "prismatic", "availability": "live",
            "winRate": 47.68, "pickRate": 14.77, "augmentId": "ARAM_ImTheJuggernaut", "identity": "key",
            "sourceKey": "ARAM_ImTheJuggernaut", "population": "tencent/CN", **over}


def snapshot(feed: str, doc: dict) -> dict:
    """What a reader gets back: gzip, then JSON."""
    return json.loads(gzip.decompress(stats_snapshots.snapshot_bytes(feed, doc, doc["dataDate"])).decode("utf-8"))


def pair(snap: dict, index: int = 0) -> dict:
    return snap["champions"]["yasuo"]["augments"][index]


class SlimKeepsOutcomeEvidence(unittest.TestCase):
    def test_a_measured_pair_keeps_its_counts_and_outcome_provenance(self):
        row = pair(stats_snapshots.slim(BUILD, build_feed([MEASURED])))
        for key in ("winRate", "appearanceRate", *OUTCOME_FIELDS):
            self.assertEqual(row.get(key), MEASURED[key], key)
        # two populations, never merged: the provider's ranking/appearance one and the win rate's own
        self.assertEqual((row["population"], row["winRatePopulation"]), ("tencent/CN", "aramgg-client-upload/WORLD"))

    def test_an_unpublished_outcome_invents_nothing(self):
        row = pair(stats_snapshots.slim(BUILD, build_feed([UNPUBLISHED])))
        self.assertIsNone(row["winRate"])
        for key in ("wins", "games", "winRatePopulation", "winRatePatch", "winRateDate", "winRateGeneratedAt",
                    "winRateMinimumGames"):
            self.assertNotIn(key, row)

    def test_a_legacy_global_copy_feed_snapshots_as_before(self):
        # the provider never published denominators: nothing is fabricated, and the row is what it always was
        row = pair(stats_snapshots.slim(BUILD, build_feed([LEGACY_PAIR], "global-copy", "arammayhem.com")))
        self.assertEqual(row, {k: LEGACY_PAIR[k] for k in OLD_PAIR_KEYS})
        legacy_global = {k: v for k, v in global_row().items() if k not in ("population", "sourceKey")}
        self.assertEqual(stats_snapshots.slim(STATS, stats_feed([legacy_global]))["rows"][0],
                         {k: legacy_global[k] for k in ("sourceSlug", "augmentId", "rarity", "availability",
                                                        "winRate", "pickRate")})

    def test_a_global_row_keeps_its_outcome_evidence_when_published(self):
        uploads = global_row(winRate=52.1, games=40210, wins=20949, winRatePopulation="aramgg-client-upload/WORLD",
                             winRateMinimumGames=255)
        tencent = global_row(sourceSlug="1002", augmentId="ARAM_ApexInventor")
        rows = stats_snapshots.slim(STATS, stats_feed([uploads, tencent]))["rows"]
        for key in ("games", "wins", "population", "winRatePopulation", "winRateMinimumGames"):
            self.assertEqual(rows[0][key], uploads[key], key)
        # a Tencent row publishes no counts: none are invented
        self.assertEqual(rows[1]["population"], "tencent/CN")
        self.assertNotIn("games", rows[1])
        self.assertNotIn("wins", rows[1])


class SnapshotOutcomeValidation(unittest.TestCase):
    """validate_snapshot_outcomes is independent of slim(): it checks the snapshot against the rules and the source."""

    def problems(self, feed: str, snap: dict, source: dict | None = None) -> list[str]:
        return stats_snapshots.validate_snapshot_outcomes(feed, snap, source)

    def test_it_fails_the_snapshot_the_old_slim_wrote(self):
        old = {"snapshotDate": "2026-09-26", **build_feed([{k: MEASURED[k] for k in OLD_PAIR_KEYS}])}
        self.assertTrue(self.problems(BUILD, old))
        self.assertTrue(self.problems(BUILD, old, build_feed([MEASURED])))

    def test_it_fails_a_champion_specific_rate_without_counts(self):
        for cut in (("wins",), ("games",), ("wins", "games")):
            row = {k: v for k, v in MEASURED.items() if k not in cut}
            self.assertTrue(self.problems(BUILD, {"snapshotDate": "2026-09-26", **build_feed([row])}), cut)

    def test_it_fails_a_dropped_provenance_field(self):
        snap = snapshot(BUILD, build_feed([MEASURED]))
        for key in ("winRatePopulation", "winRatePatch", "winRateDate", "winRateGeneratedAt", "winRateMinimumGames",
                    "population"):
            cut = copy.deepcopy(snap)
            del pair(cut)[key]
            self.assertTrue(self.problems(BUILD, cut, build_feed([MEASURED])), key)

    def test_it_fails_counts_that_cannot_back_the_rate(self):
        for over in ({"wins": 1001}, {"games": 0}, {"wins": 56.7}, {"wins": -1}, {"wins": True}):
            snap = snapshot(BUILD, build_feed([MEASURED]))
            pair(snap).update(over)
            self.assertTrue(self.problems(BUILD, snap), over)

    def test_it_fails_a_row_the_snapshot_lost(self):
        snap = snapshot(BUILD, build_feed([MEASURED]))
        self.assertTrue(self.problems(BUILD, snap, build_feed([MEASURED, UNPUBLISHED])))

    def test_it_fails_a_global_row_that_lost_its_counts(self):
        uploads = global_row(games=40210, wins=20949, winRatePopulation="aramgg-client-upload/WORLD")
        snap = snapshot(STATS, stats_feed([uploads]))
        del snap["rows"][0]["games"]
        self.assertTrue(self.problems(STATS, snap, stats_feed([uploads])))

    def test_it_passes_a_global_row_that_states_games_without_wins(self):
        # the adapter contract lets a provider state a sample size and no wins count; what it states must be possible
        stats = stats_feed([global_row(games=50_000)])
        self.assertEqual(self.problems(STATS, snapshot(STATS, stats), stats), [])
        bad = snapshot(STATS, stats)
        bad["rows"][0]["games"] = 0
        self.assertTrue(self.problems(STATS, bad))

    def test_it_passes_the_fixed_snapshots(self):
        build = build_feed([MEASURED, UNPUBLISHED])
        self.assertEqual(self.problems(BUILD, snapshot(BUILD, build), build), [])
        stats = stats_feed([global_row(), global_row(sourceSlug="1002", games=40210, wins=20949,
                                                    winRatePopulation="aramgg-client-upload/WORLD")])
        self.assertEqual(self.problems(STATS, snapshot(STATS, stats), stats), [])

    def test_it_passes_a_legacy_global_copy_snapshot(self):
        legacy = build_feed([LEGACY_PAIR], "global-copy", "arammayhem.com")
        self.assertEqual(self.problems(BUILD, snapshot(BUILD, legacy)), [])
        self.assertEqual(self.problems(BUILD, snapshot(BUILD, legacy), legacy), [])


class SnapshotBytes(unittest.TestCase):
    def test_the_gzip_round_trip_keeps_every_pair_field(self):
        snap = snapshot(BUILD, build_feed([MEASURED, UNPUBLISHED]))
        row = pair(snap)
        for key in ("rarity", "sourceSlug", "augmentId", "listPosition", "appearanceRate", "winRate", *OUTCOME_FIELDS):
            self.assertEqual(row[key], MEASURED[key], key)
        self.assertEqual(pair(snap, 1), {k: UNPUBLISHED[k] for k in (*OLD_PAIR_KEYS, "population")})

    def test_the_gzip_header_is_the_same_on_every_platform(self):
        # zlib writes its build's OS code (3 on Linux, 19 on macOS): the snapshot fixes it, and mtime stays 0
        data = stats_snapshots.snapshot_bytes(BUILD, build_feed([MEASURED]), "2026-09-26")
        self.assertEqual(data[:4], b"\x1f\x8b\x08\x00")
        self.assertEqual(data[4:8], b"\x00\x00\x00\x00")
        self.assertEqual(data[9], 3)

    def test_take_snapshot_writes_the_bytes_snapshot_bytes_gives(self):
        tmp = Path(tempfile.mkdtemp())
        try:
            docs = {BUILD: build_feed([MEASURED, UNPUBLISHED]), STATS: stats_feed([global_row()])}
            for feed, doc in docs.items():
                (tmp / f"{feed}.json").write_text(json.dumps(doc), encoding="utf-8")
            stats_snapshots.take_snapshot("2026-09-26", data_dir=tmp, snap_dir=tmp / "snaps")
            for feed, doc in docs.items():
                self.assertEqual((tmp / "snaps" / "2026-09-26" / f"{feed}.json.gz").read_bytes(),
                                 stats_snapshots.snapshot_bytes(feed, doc, "2026-09-26"), feed)
        finally:
            shutil.rmtree(tmp)


def _candidate(var: str) -> tuple[dict, dict] | None:
    """{feed: source feed}, {feed: its snapshot of the data date} from the candidate directory `var` names."""
    root = os.environ.get(var)
    if not root:
        return None
    feeds = {f: json.loads((Path(root) / f"{f}.json").read_text(encoding="utf-8"))
             for f in stats_snapshots.FEEDS}
    date = feeds[BUILD]["dataDate"]
    snaps = {f: json.loads(gzip.decompress((Path(root) / "stats-snapshots" / date / f"{f}.json.gz").read_bytes()))
             for f in stats_snapshots.FEEDS}
    return feeds, snaps


class FrozenCandidateSnapshots(unittest.TestCase):
    """The frozen 16.19.2 snapshots, judged by the same rules: no slim() in sight."""

    @unittest.skipUnless(os.environ.get("ARAMGG_ORIGINAL_CANDIDATE"), "ARAMGG_ORIGINAL_CANDIDATE not set")
    def test_the_proof_runs_champion_snapshot_fails(self):
        feeds, snaps = _candidate("ARAMGG_ORIGINAL_CANDIDATE")
        problems = stats_snapshots.validate_snapshot_outcomes(BUILD, snaps[BUILD], feeds[BUILD])
        self.assertTrue(problems)
        # on its own terms too, without the feed: champion-specific rates with no counts
        self.assertTrue(stats_snapshots.validate_snapshot_outcomes(BUILD, snaps[BUILD]))

    @unittest.skipUnless(os.environ.get("ARAMGG_CANDIDATE"), "ARAMGG_CANDIDATE not set")
    def test_the_replayed_snapshots_keep_every_outcome(self):
        feeds, snaps = _candidate("ARAMGG_CANDIDATE")
        for feed in stats_snapshots.FEEDS:
            self.assertEqual(stats_snapshots.validate_snapshot_outcomes(feed, snaps[feed], feeds[feed]), [], feed)
        measured = [r for c in snaps[BUILD]["champions"].values() for r in c["augments"] if r.get("winRate") is not None]
        self.assertEqual(len(measured), 20082)
        self.assertTrue(all(type(r["wins"]) is int and type(r["games"]) is int and 0 <= r["wins"] <= r["games"]
                            and r["games"] > 0 and r.get("winRatePopulation") for r in measured))


if __name__ == "__main__":
    unittest.main()
