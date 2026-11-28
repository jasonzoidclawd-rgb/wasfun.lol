#!/usr/bin/env python3
"""The ARAMGG lane end to end with a fake API: a clean refresh promotes both
feeds and their snapshots together; a failure at any stage promotes nothing."""

import hashlib
import io
import json
import os
import shutil
import tempfile
import unittest
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import cdragon_snapshot_diff
import fetch_aramgg_stats as lane
from aramgg_adapter_contract import (
    DEFAULT_UNCONFIRMED_CONTRACT,
    NormalizedAramggBatch,
    NormalizedChampion,
    NormalizedChampionAugment,
    NormalizedGlobalAugment,
    Observation,
)
from aramgg_client import AuthError
from augment_stats_identity import load_identity_context
from test_aramgg_adapter_contract import confirmed_contract

ROOT = Path(__file__).resolve().parent.parent
REAL = ROOT / "data" / "internal"
NOW = datetime(2026, 9, 27, 12, 0, tzinfo=timezone.utc)
ROSTER = json.loads((ROOT / "public" / "data" / "champions.json").read_text(encoding="utf-8"))["champions"]
GLOBAL = [r for r in json.loads((REAL / "augment-stats-feed.json").read_text(encoding="utf-8"))["rows"]
          if r["availability"] == "live" and r.get("augmentId")]
IDENTITY = load_identity_context()


def fixture_batch(*, version="dv-100", semantics="champion-specific", copy_global=False, zero_games=False) -> NormalizedAramggBatch:
    glob = tuple(NormalizedGlobalAugment(r["sourceSlug"], r["name"], r["rarity"], "live", r["winRate"], r["pickRate"], 50_000)
                 for r in GLOBAL)
    champions = []
    for i, c in enumerate(ROSTER):
        rows = []
        for j, g in enumerate(GLOBAL[(i % 20):(i % 20) + 12]):
            wr = g["winRate"] if copy_global else round(min(95.0, g["winRate"] + ((i + j) % 7) - 3), 1)
            games = 0 if (zero_games and j == 0) else 1000 + j
            wins = round(wr * games / 100) if semantics == "champion-specific" else None
            rows.append(NormalizedChampionAugment(g["sourceSlug"], g["rarity"], wr, 10.0, games if semantics == "champion-specific" else None,
                                                  wins, semantics))
        champions.append(NormalizedChampion(str(c["id"]), 50.0 + (i % 9) - 4, 1000 / len(ROSTER), 40_000, tuple(rows), c["name"]))
    obs = Observation("26.19", (NOW - timedelta(hours=6)).isoformat(), version)
    return NormalizedAramggBatch(obs, glob, tuple(champions))


class FakeClient:
    def __init__(self, fail_on=None):
        self.fail_on = fail_on
        self.detail_calls = 0

    def fetch_version_payload(self):
        return {"v": 1}

    def fetch_global_augment_payload(self):
        return {"g": 1}

    def fetch_champion_index_payload(self):
        return {"ids": [str(c["id"]) for c in ROSTER]}

    def fetch_champion_detail_payload(self, cid):
        self.detail_calls += 1
        if self.fail_on == "detail" and self.detail_calls == 40:
            raise AuthError("champion-detail: HTTP 401; the key was rejected (not retried)")
        return {"id": cid}


class FakeNormalizer:
    def __init__(self, batch):
        self.batch = batch

    def champion_ids(self, index):
        return index["ids"]

    def normalize(self, version, glob, index, details):
        assert len(details) == len(ROSTER)
        return self.batch


def digest(directory: Path) -> dict[str, str]:
    return {str(p.relative_to(directory)): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(directory.rglob("*")) if p.is_file()}


class Lane(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        for name in lane.FEEDS + lane.COMPANIONS:
            shutil.copy(REAL / name, self.dir / name)
        self.contract = confirmed_contract()

    def tearDown(self):
        shutil.rmtree(self.dir)

    def refresh(self, batch=None, client=None, checkpoint=lambda s: None, now=NOW):
        return lane.run_refresh(client or FakeClient(), FakeNormalizer(batch or fixture_batch()), self.contract,
                                data_dir=self.dir, identity_ctx=IDENTITY, roster=ROSTER,
                                now=lambda: now, checkpoint=checkpoint)

    def feed(self, name):
        return json.loads((self.dir / name).read_text(encoding="utf-8"))

    def test_the_roster_is_the_champion_list_this_run_wrote(self):
        # step 8 writes champions.json into the data folder; the public copy is only
        # exported at the end, so a new champion is missing from it until the next day
        (self.dir / "champions.json").write_text(json.dumps({"champions": ROSTER}), encoding="utf-8")
        lane.run_refresh(FakeClient(), FakeNormalizer(fixture_batch()), self.contract, data_dir=self.dir,
                         identity_ctx=IDENTITY, now=lambda: NOW, checkpoint=lambda s: None)
        self.assertEqual(self.feed("augment-stats-feed.json")["provenance"]["provider"], "aramgg")
        (self.dir / "champions.json").write_text(json.dumps({"champions": []}), encoding="utf-8")
        with self.assertRaises(Exception):
            lane.run_refresh(FakeClient(), FakeNormalizer(fixture_batch()), self.contract, data_dir=self.dir,
                             identity_ctx=IDENTITY, now=lambda: NOW, checkpoint=lambda s: None)

    def test_clean_refresh_promotes_both_feeds_and_snapshots(self):
        summary = self.refresh()
        stats, build = self.feed("augment-stats-feed.json"), self.feed("champion-build-feed.json")
        for doc in (stats, build):
            self.assertEqual(doc["provenance"]["provider"], "aramgg")
            self.assertEqual(doc["provenance"]["transport"], "developer-api")
            self.assertEqual(doc["dataVersion"], "dv-100")
            self.assertEqual(doc["observationFirstSeenAt"], NOW.isoformat())
        self.assertEqual(build["semantics"]["augments[].winRate"]["status"], "champion-specific")
        self.assertEqual(build["counts"]["champions"], len(ROSTER))
        self.assertEqual(summary["champions"], len(ROSTER))
        self.assertTrue((self.dir / "stats-snapshots" / "2026-09-27" / "champion-build-feed.json.gz").exists())
        self.assertEqual(lane.validate_stats_feeds.validate(self.dir).errors, [])

    def test_same_observation_keeps_its_first_seen_time(self):
        self.refresh(now=NOW)
        self.refresh(now=NOW + timedelta(hours=12))
        self.assertEqual(self.feed("augment-stats-feed.json")["observationFirstSeenAt"], NOW.isoformat())
        self.assertEqual(self.feed("augment-stats-feed.json")["fetchedAt"], (NOW + timedelta(hours=12)).isoformat())
        # a new deployment of the same measurement is the same observation: the repeat clock keeps running
        self.refresh(batch=fixture_batch(version="dv-101"), now=NOW + timedelta(hours=13))
        self.assertEqual(self.feed("augment-stats-feed.json")["observationFirstSeenAt"], NOW.isoformat())
        # a new measurement starts a new one
        newer = replace(fixture_batch(version="dv-102"),
                        observation=Observation("26.19", (NOW + timedelta(hours=10)).isoformat(), "dv-102"))
        self.refresh(batch=newer, now=NOW + timedelta(hours=14))
        self.assertEqual(self.feed("augment-stats-feed.json")["observationFirstSeenAt"], (NOW + timedelta(hours=14)).isoformat())

    def test_failure_at_every_stage_promotes_nothing(self):
        for stage in ("after-global-fetch", "after-champion-index", "mid-champion-fetch", "after-normalization",
                      "after-first-feed", "during-snapshot", "before-promotion"):
            with self.subTest(stage=stage):
                before = digest(self.dir)

                def boom(s, stage=stage):
                    if s == stage:
                        raise OSError(f"injected at {s}")

                with self.assertRaises(lane.RefreshFailed):
                    self.refresh(checkpoint=boom)
                self.assertEqual(digest(self.dir), before)

    def test_identity_preflight_rejects_new_live_rows_before_champion_credits(self):
        class PreflightNormalizer(FakeNormalizer):
            def global_rows(self, version, glob):
                return (
                    NormalizedGlobalAugment(
                        "provider-new-9999", "Brand New Provider Augment", "gold",
                        "live", 51.0, 2.0, 1000,
                    ),
                )

        client = FakeClient()
        before = digest(self.dir)
        with self.assertRaises(lane.RefreshFailed) as ctx:
            lane.run_refresh(
                client,
                PreflightNormalizer(fixture_batch()),
                self.contract,
                data_dir=self.dir,
                identity_ctx=IDENTITY,
                roster=ROSTER,
                now=lambda: NOW,
            )
        self.assertEqual(ctx.exception.stage, "identity")
        self.assertEqual(client.detail_calls, 0)
        self.assertEqual(digest(self.dir), before)

    def test_auth_failure_mid_champions_promotes_nothing(self):
        before = digest(self.dir)
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(client=FakeClient(fail_on="detail"))
        self.assertEqual(ctx.exception.stage, "fetch")
        self.assertEqual(digest(self.dir), before)

    def test_crash_during_promotion_rolls_back(self):
        before = digest(self.dir)
        real = cdragon_snapshot_diff._atomic_write_many_unlocked
        with patch.object(cdragon_snapshot_diff, "_atomic_write_many_unlocked",
                          lambda values, root, fail_after=None: real(values, root=root, fail_after=1)):
            with self.assertRaises(lane.RefreshFailed):
                self.refresh()
        self.assertEqual(digest(self.dir), before)

    def test_process_killed_mid_promotion_is_recovered_next_run(self):
        before = digest(self.dir)
        # simulate a kill after the journal was written and one target replaced
        stage = self.dir / ".cdragon-pipeline-stage-x"
        (stage / "backup").mkdir(parents=True)
        target = self.dir / "augment-stats-feed.json"
        shutil.copyfile(target, stage / "backup" / "0.json")
        target.write_text("{}", encoding="utf-8")
        (self.dir / ".cdragon-pipeline-transaction.json").write_text(json.dumps(
            {"stage": str(stage), "targets": [{"target": str(target), "backup": str(stage / "backup" / "0.json")}]}))
        with self.assertRaises(lane.RefreshFailed):
            self.refresh(checkpoint=lambda s: (_ for _ in ()).throw(OSError("stop")) if s == "after-global-fetch" else None)
        self.assertEqual(digest(self.dir), before)

    def test_copied_global_rates_labelled_champion_specific_are_rejected(self):
        before = digest(self.dir)
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(batch=fixture_batch(copy_global=True))
        self.assertEqual(ctx.exception.stage, "build")
        self.assertEqual(digest(self.dir), before)

    def test_zero_game_rows_are_dropped_and_reported(self):
        summary = self.refresh(batch=fixture_batch(zero_games=True))
        build = self.feed("champion-build-feed.json")
        self.assertEqual(summary["droppedZeroGameRows"], len(ROSTER))
        self.assertTrue(all(r.get("games") for c in build["champions"].values() for r in c["augments"]))
        self.assertEqual(len(build["provenance"]["droppedZeroGameRows"]["championAugments"]), len(ROSTER))

    def test_global_copy_feed_keeps_synergy_off(self):
        self.refresh(batch=fixture_batch(semantics="global-copy", copy_global=True))
        self.assertEqual(self.feed("champion-build-feed.json")["semantics"]["augments[].winRate"]["status"], "global-copy")

    def test_stale_observation_is_rejected_not_restamped(self):
        old = replace(fixture_batch(), observation=Observation("26.19", (NOW - timedelta(days=9)).isoformat(), "dv-99"))
        before = digest(self.dir)
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(batch=old)
        self.assertEqual(ctx.exception.stage, "normalize")
        self.assertEqual(digest(self.dir), before)

    def test_without_a_clock_freshness_is_judged_at_the_wall_clock(self):
        # production passes no `now`: on any date, data observed 8 days before the wall clock is refused, 1 hour is not
        wall = datetime.now(timezone.utc)
        old = replace(fixture_batch(), observation=Observation("26.19", (wall - timedelta(days=8)).isoformat(), "dv-99"))
        before = digest(self.dir)
        with self.assertRaises(lane.RefreshFailed) as ctx:
            lane.run_refresh(FakeClient(), FakeNormalizer(old), self.contract, data_dir=self.dir, identity_ctx=IDENTITY,
                             roster=ROSTER)
        self.assertEqual(ctx.exception.stage, "normalize")
        self.assertIn("older than 7 days", str(ctx.exception))
        self.assertEqual(digest(self.dir), before)
        fresh = replace(old, observation=Observation("26.19", (wall - timedelta(hours=1)).isoformat(), "dv-100"))
        summary = lane.run_refresh(FakeClient(), FakeNormalizer(fresh), self.contract, data_dir=self.dir,
                                   identity_ctx=IDENTITY, roster=ROSTER)
        self.assertEqual(summary["champions"], len(ROSTER))

    def test_unconfirmed_contract_touches_nothing(self):
        before = digest(self.dir)
        with self.assertRaises(lane.RefreshFailed) as ctx:
            lane.run_refresh(FakeClient(), FakeNormalizer(fixture_batch()), DEFAULT_UNCONFIRMED_CONTRACT,
                             data_dir=self.dir, identity_ctx=IDENTITY, roster=ROSTER, now=lambda: NOW)
        self.assertEqual(ctx.exception.stage, "contract")
        self.assertEqual(digest(self.dir), before)

    def main_output(self, argv, env):
        out = io.StringIO()
        with patch.dict(os.environ, env, clear=True), redirect_stdout(out):
            code = lane.main(argv)
        return code, out.getvalue()

    def env_without_key(self, **extra):
        env = {k: v for k, v in os.environ.items()
               if k not in (lane.CONFIRMED_CONTRACT.secret_env_var, lane.LANE_SWITCH)}
        return {**env, **extra}

    def test_main_skips_until_the_lane_is_switched_on(self):
        # production stays on the previous acquisition until the owner switches the lane on
        code, out = self.main_output([], self.env_without_key(ARAMGG_DATA_API_KEY="hx_live_FAKE_for_tests"))
        self.assertEqual(code, 2)
        self.assertIn("not enabled", out)

    def test_main_skips_cleanly_while_the_contract_is_unconfirmed(self):
        with patch.object(lane, "CONFIRMED_CONTRACT", DEFAULT_UNCONFIRMED_CONTRACT):
            code, out = self.main_output(["--enable"], self.env_without_key())
        self.assertEqual(code, 2)
        self.assertIn("contract not confirmed", out)

    def test_main_skips_cleanly_without_a_key(self):
        # switched on, the confirmed contract, no key: skipped before any request (never reaches the network)
        code, out = self.main_output([], self.env_without_key(WASFUN_ARAMGG_LANE="on"))
        self.assertEqual(code, 2)
        self.assertIn("is not set", out)

    def test_the_shipped_contract_is_confirmed(self):
        from aramgg_adapter_contract import contract_missing_fields
        self.assertEqual(contract_missing_fields(lane.CONFIRMED_CONTRACT), [])


if __name__ == "__main__":
    unittest.main()
