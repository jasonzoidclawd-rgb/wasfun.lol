#!/usr/bin/env python3
"""The AramHex gap lane end to end over a fake GitHub raw: synthetic files in the
shape read from AramHex's 16.22 release (seq 13, 2026-11-06) go through the real
client, normalizer and refresh, and come out as both feeds; plus the gap rule
that decides when ARAMKit steps aside, and the upstream watcher's view of it."""

import hashlib
import io
import json
import shutil
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError

import check_upstream_change as upstream
import fetch_aramgg_stats as lane
import fetch_aramhex_stats
from aramgg_adapter_contract import BatchValidationError, validate_normalized_batch
from aramgg_client import MalformedResponse
from aramhex_client import AramhexHttpClient
from aramhex_contract import ARAMHEX_CONTRACT, LATEST_URL, RAW_HOST, REPO
from aramhex_normalize import AramhexNormalizer, release, tiers_by_rank
from aramkit_normalize import HEADLINER_UPGRADE_IDS, load_catalog
from augment_stats_identity import load_identity_context
from fetch_aramkit_stats import gap_reason

ROOT = Path(__file__).resolve().parent.parent
REAL = ROOT / "data" / "internal"
NOW = datetime(2026, 11, 6, 12, 0, tzinfo=timezone.utc)
ROSTER = json.loads((ROOT / "public" / "data" / "champions.json").read_text(encoding="utf-8"))["champions"]
IDENTITY = load_identity_context()
CATALOG = load_catalog()
AUGMENTS = sorted((rid for rid, card in CATALOG.items() if card["augmentId"] in IDENTITY.known_ids), key=int)
MATCHES = 400_000
UPGRADE = sorted(HEADLINER_UPGRADE_IDS)[0]


def files() -> dict[str, object]:
    heroes, pairs, spells = {}, {}, {}
    for i, c in enumerate(ROSTER):
        cid = str(c["id"])
        games = 2 * MATCHES * 10 // (len(ROSTER) * 2)
        heroes[cid] = {"name": cid, "title": cid, "games": games, "wins": games * (47 + i % 7) // 100,
                       "win_rate": 0.5, "pick_rate": 0.005, "rank": i + 1}
        rows = {}
        # 60 rows a champion, rotated so every card is held by someone
        for n, aid in enumerate(AUGMENTS[(i * 13 + k) % len(AUGMENTS)] for k in range(60)):
            g = 1000 + (n * 37 + i) % 3000
            rows[aid] = {"games": g, "wins": g * (45 + (n + i) % 10) // 100, "win_rate": 0.5, "low_sample": g < 1000}
        rows[UPGRADE] = {"games": 50, "wins": 25, "win_rate": 0.5, "low_sample": True}
        pairs[cid] = rows
        spells[cid] = {"4+32": {"games": games // 2, "wins": games // 4}, "4+6": {"games": games // 4, "wins": games // 8}}
    cards = {aid: {"name": aid, "rarity": CATALOG[aid]["rarity"]} for aid in AUGMENTS}
    return {"augments.json": cards, "hero_augments.json": pairs, "heroes.json": heroes, "hero_spells.json": spells}


def latest(docs: dict[str, bytes], seq: int = 13, patch: str = "16.22", **over) -> dict:
    return {"bands": False, "seq": seq, "patch": patch, "mode": "normal", "mode_label": "常规",
            "path": f"patches/{patch}/normal", "release_status": "approved", "schema_version": 1,
            "snapshot_at": "2026-11-06T12:02:35+08:00", "matches": MATCHES,
            "files": {n: {"sha256": hashlib.sha256(b).hexdigest(), "size": len(b)} for n, b in docs.items()},
            **over}


class FakeRaw:
    """GitHub raw: latest.json on main, each file under its data-v<seq> tag."""

    def __init__(self, tamper: str | None = None, **over):
        self.docs = {n: json.dumps(d, ensure_ascii=False).encode() for n, d in files().items()}
        self.latest = latest(self.docs, **over)
        if tamper:
            self.docs[tamper] = self.docs[tamper] + b" "
        self.urls: list[str] = []

    def open(self, request, timeout=None):
        url = request.full_url
        self.urls.append(url)
        if url == LATEST_URL:
            return io.BytesIO(json.dumps(self.latest).encode())
        prefix = f"{RAW_HOST}/{REPO}/data-v{self.latest['seq']}/{self.latest['path']}/"
        if url.startswith(prefix) and url[len(prefix):] in self.docs:
            return io.BytesIO(self.docs[url[len(prefix):]])
        raise HTTPError(url, 404, "not found", {}, None)


def client_for(site: FakeRaw) -> AramhexHttpClient:
    return AramhexHttpClient(opener=site.open, sleep=lambda s: None, min_interval=0)


class Release(unittest.TestCase):
    def test_release_maps_client_patch_and_names_the_seq(self):
        rel = release(latest({}))
        self.assertEqual((rel["patch"], rel["dataVersion"], rel["dataDate"]), ("26.22", "aramhex/16.22-normal-seq13", "2026-11-06"))

    def test_event_rules_unapproved_and_odd_paths_fail_closed(self):
        for over in ({"mode": "first-prismatic"}, {"release_status": "candidate"}, {"path": "patches/16.21/normal"},
                     {"snapshot_at": "2026-11-06T12:02:35"}, {"matches": 0}):
            with self.subTest(over=over), self.assertRaises(BatchValidationError):
                release(latest({}, **over))

    def test_release_without_release_status_needs_a_window_ending_at_the_cut_off(self):
        # data-v14..v19 on 2026-11-08..17: no release_status, a closed window instead
        cut = "2026-11-06T12:02:35+08:00"
        bare = {k: v for k, v in latest({}).items() if k != "release_status"}
        self.assertEqual(release({**bare, "window": {"end_exclusive": cut}})["dataVersion"], "aramhex/16.22-normal-seq13")
        for bad in (bare, {**bare, "window": {"end_exclusive": "2026-11-05T00:00:00+08:00"}}, {**bare, "window": None}):
            with self.subTest(bad=bad), self.assertRaises(BatchValidationError):
                release(bad)

    def test_tiers_follow_rank_at_fixed_shares(self):
        tiers = tiers_by_rank([str(i) for i in range(100)])
        self.assertEqual([sum(1 for t in tiers.values() if t == k) for k in range(1, 6)], [10, 21, 37, 26, 6])
        self.assertEqual((tiers["0"], tiers["99"]), (1, 5))


class Client(unittest.TestCase):
    def test_reads_one_tag_and_slices_champions_without_requests(self):
        site = FakeRaw()
        client = client_for(site)
        client.fetch_version_payload()
        client.fetch_global_augment_payload()
        client.fetch_champion_index_payload()
        before = client.requests_made
        detail = client.fetch_champion_detail_payload(str(ROSTER[0]["id"]))
        detail = client.fetch_champion_detail_payload(str(ROSTER[1]["id"]))
        self.assertTrue(detail["augments"])
        self.assertEqual(client.requests_made, before + 1)  # hero_spells.json, once
        self.assertTrue(all(u == LATEST_URL or "/data-v13/" in u for u in site.urls))

    def test_a_file_that_does_not_match_its_checksum_fails(self):
        client = client_for(FakeRaw(tamper="heroes.json"))
        client.fetch_version_payload()
        with self.assertRaises(MalformedResponse):
            client.fetch_champion_index_payload()

    def test_a_later_release_read_returns_the_pinned_release(self):
        site = FakeRaw()
        client = client_for(site)
        first = client.fetch_version_payload()
        site.latest = {**site.latest, "seq": 14}
        self.assertEqual(client.fetch_version_payload()["seq"], first["seq"])


class Normalize(unittest.TestCase):
    def batch(self):
        client = client_for(FakeRaw())
        version = client.fetch_version_payload()
        glob, index = client.fetch_global_augment_payload(), client.fetch_champion_index_payload()
        normalizer = AramhexNormalizer(CATALOG)
        ids = normalizer.champion_ids(index)
        details = {cid: client.fetch_champion_detail_payload(cid) for cid in ids}
        return normalizer, normalizer.normalize(version, glob, index, details), glob

    def test_global_rows_are_sums_over_champions(self):
        normalizer, batch, glob = self.batch()
        validate_normalized_batch(batch, ARAMHEX_CONTRACT, now=NOW)
        row = next(r for r in batch.global_augments if r.source_id == AUGMENTS[0])
        held = [rows[AUGMENTS[0]] for rows in glob["heroAugments"].values() if AUGMENTS[0] in rows]
        games, wins = sum(r["games"] for r in held), sum(r["wins"] for r in held)
        self.assertEqual((row.games, row.wins), (games, wins))
        self.assertAlmostEqual(row.win_rate_pct, 100 * wins / games, places=1)
        self.assertAlmostEqual(row.pick_rate_pct, 100 * games / (MATCHES * 10), places=1)
        self.assertEqual(batch.observation.provider, "aramhex")

    def test_champion_rows_are_champion_specific_with_their_own_shares(self):
        _, batch, _ = self.batch()
        champion = batch.champions[0]
        self.assertTrue(all(r.win_rate_semantics == "champion-specific" and r.wins is not None for r in champion.augments))
        pair = champion.augments[0]
        self.assertAlmostEqual(pair.pick_rate_pct, 100 * pair.games / champion.games, places=1)
        # champion pick rate is games / matches, so the rates sum to 10 per game, as ARAMKit's do
        self.assertAlmostEqual(sum(c.pick_rate_pct for c in batch.champions), 1000, delta=10)
        self.assertEqual({c.source_tier for c in batch.champions}, {1, 2, 3, 4, 5})
        self.assertEqual([s["spells"] for s in champion.loadout["summoners"]], [["4", "32"], ["4", "6"]])

    def test_a_spell_pair_with_more_games_than_the_champion_fails_like_an_augment_pair(self):
        # A pick rate above 100% is an inconsistent count: named, never shown as 100%.
        with self.assertRaises(BatchValidationError):
            AramhexNormalizer._summoner_rows("1", {"4+32": {"games": 120, "wins": 60}}, 100, {"loadoutNotRecognised": []})

    def test_each_champions_pairs_carry_a_tier_cut_from_their_own_order(self):
        # AramHex has no pair tier; the champion pages' tier letters and the overlay's tiers need one
        _, batch, _ = self.batch()
        for champion in batch.champions:
            rows = champion.augments
            self.assertEqual([r.source_rank for r in rows], list(range(1, len(rows) + 1)))
            want = tiers_by_rank([r.source_augment_id for r in rows])
            self.assertEqual([r.source_tier for r in rows], [want[r.source_augment_id] for r in rows])
            self.assertEqual([r.source_tier for r in rows], sorted(r.source_tier for r in rows))

    def test_pentakill_upgrade_screens_never_become_augment_rows(self):
        normalizer, batch, _ = self.batch()
        self.assertNotIn(UPGRADE, {r.source_id for r in batch.global_augments})
        self.assertNotIn(UPGRADE, {r.source_augment_id for c in batch.champions for r in c.augments})
        self.assertIn(UPGRADE, normalizer.report["headlinerUpgradesExcluded"])


class Lane(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        for name in lane.FEEDS + lane.COMPANIONS:
            shutil.copy(REAL / name, self.dir / name)

    def tearDown(self):
        shutil.rmtree(self.dir)

    def run_lane(self, site, structural="26.22"):
        return fetch_aramhex_stats.main(["--enable"], client=client_for(site), normalizer=AramhexNormalizer(CATALOG),
                                        structural=structural, data_dir=self.dir, identity_ctx=IDENTITY,
                                        roster=ROSTER, now=lambda: NOW, archive_dir=self.dir / "archive")

    def test_clean_refresh_promotes_aramhex_feeds_as_a_whole(self):
        self.assertEqual(self.run_lane(FakeRaw()), 0)
        for name in lane.FEEDS:
            doc = json.loads((self.dir / name).read_text(encoding="utf-8"))
            self.assertEqual((doc["provenance"]["provider"], doc["patch"], doc["dataVersion"]),
                             ("aramhex", "26.22", "aramhex/16.22-normal-seq13"))

    def test_a_release_for_another_patch_is_a_skip_that_touches_nothing(self):
        before = (self.dir / lane.FEEDS[0]).read_bytes()
        self.assertEqual(self.run_lane(FakeRaw(), structural="26.23"), 2)
        self.assertEqual((self.dir / lane.FEEDS[0]).read_bytes(), before)

    def test_the_lane_is_off_unless_switched_on(self):
        self.assertEqual(fetch_aramhex_stats.main([]), 2)

    def test_a_zero_padded_release_patch_is_the_same_patch(self):
        class Padded:
            requests_made = 0

            def fetch_version_payload(self):
                return None

            def release_patch(self, version):
                return "27.01"

        for structural, expected_calls, code in (("27.1", 1, 0), ("27.2", 0, 2)):
            with self.subTest(structural=structural), \
                    mock.patch.object(fetch_aramhex_stats, "run_refresh", return_value={}) as refresh:
                self.assertEqual(fetch_aramhex_stats.main(["--enable"], client=Padded(), normalizer=Padded(),
                                                          structural=structural), code)
                self.assertEqual(refresh.call_count, expected_calls)


class GapRule(unittest.TestCase):
    ON = {"WASFUN_ARAMHEX_LANE": "on"}

    def test_off_means_aramkit_runs_as_before(self):
        self.assertIsNone(gap_reason("26.21", "26.22", "26.21", environ={}))

    def test_aramkit_behind_riots_patch_steps_aside(self):
        self.assertIn("Riot's patch is 26.22", gap_reason("26.21", "26.22", "26.21", environ=self.ON))

    def test_aramkit_on_riots_patch_takes_the_feeds_back(self):
        self.assertIsNone(gap_reason("26.22", "26.22", "26.22", environ=self.ON))

    def test_never_steps_back_a_patch_even_without_the_riot_check(self):
        env = {**self.ON, "WASFUN_ARAMHEX_GAP": "off"}
        self.assertIsNone(gap_reason("26.21", "26.22", "26.21", environ=env))
        self.assertIn("already hold 26.22", gap_reason("26.21", "26.22", "26.22", environ=env))


class Upstream(unittest.TestCase):
    HEX = {"patch": "26.22", "dataVersion": "aramhex/16.22-normal-seq13"}

    def decide(self, stats, aramkit=None, aramhex=None):
        return upstream.decide(published="26.22", builds=set(), riot_patch="26.22", cdragon_build=None,
                               aramkit_published=stats.get("dataVersion"), aramkit_release=aramkit,
                               stats=stats, aramhex_release=aramhex)

    def test_aramhex_release_for_the_patch_is_news_while_the_feeds_are_older(self):
        stats = {"provider": "aramkit", "patch": "26.21", "dataVersion": "data/16.21-20261102-c9fac5df0262"}
        self.assertTrue(self.decide(stats, aramhex=self.HEX)["refresh"])
        self.assertFalse(self.decide({**stats, "patch": "26.22"}, aramhex=self.HEX)["refresh"])

    def test_a_new_seq_is_news_and_the_same_seq_is_not(self):
        stats = {"provider": "aramhex", **self.HEX}
        self.assertFalse(self.decide(stats, aramhex=self.HEX)["refresh"])
        self.assertTrue(self.decide(stats, aramhex={**self.HEX, "dataVersion": "aramhex/16.22-normal-seq14"})["refresh"])

    def test_an_aramkit_release_older_than_the_gap_feeds_is_not_news(self):
        stats = {"provider": "aramhex", **self.HEX}
        self.assertFalse(self.decide(stats, aramkit="data/16.21-20261102-c9fac5df0262")["refresh"])
        self.assertTrue(self.decide(stats, aramkit="data/16.22-20261107-0123456789ab")["refresh"])


if __name__ == "__main__":
    unittest.main()
