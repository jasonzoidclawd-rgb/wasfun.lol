#!/usr/bin/env python3
"""The champion catalog follows the promoted provider as a whole, never row by row."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("champion_catalog_provider.py")
LEGACY = {"patch": "26.19", "scraped_at": "2026-10-06T00:00:00Z", "champions": [
    {"slug": "teemo", "name": "Teemo", "tier": "S+", "rank": 1, "win_rate": 53.4, "pick_rate": None, "kit_tags": ["poke"]},
    {"slug": "ahri", "name": "Ahri", "tier": "A", "rank": 2, "win_rate": 51.0, "pick_rate": None},
    {"slug": "zed", "name": "Zed", "tier": "C", "rank": 3, "win_rate": 48.0, "pick_rate": None},
    {"slug": "lux", "name": "Lux", "tier": "B", "rank": 4, "win_rate": 50.0, "pick_rate": None},
]}
AUGMENTS = {"patch": "26.19", "counts": {"augments": 2, "winRateCoverage": 2}, "augments": [
    {"slug": "tank-engine", "augmentId": "A1", "win_rate": 58.0, "provenance": {"win_rate": "arammayhem:augment-winrate-feed", "name": "wiki"}},
    {"slug": "blade", "augmentId": "A2", "win_rate": 51.0, "provenance": {"win_rate": "arammayhem:augment-winrate-feed"}},
]}
WINRATE = {"schemaVersion": 1, "source": "arammayhem", "win_rates": {"A1": 58.0, "A2": 51.0}}
META = {"patch": "26.19", "scraped_at": "2026-10-06T00:00:00Z", "source": "https://arammayhem.com"}


def feed(provider: str, patch: str = "26.19") -> dict:
    return {"patch": patch, "fetchedAt": "2026-10-07T22:00:00Z", "provenance": {"provider": provider}, "champions": {
        "teemo": {"winRate": 49.0, "pickRate": 3.1, "sourceTier": 4},
        "ahri": {"winRate": 54.0, "pickRate": 6.0, "sourceTier": 1},
        "lux": {"winRate": 52.0, "pickRate": 5.0, "sourceTier": 1},
    }}


def stats(provider: str, patch: str = "26.19") -> dict:
    return {"patch": patch, "fetchedAt": "2026-10-07T22:00:00Z", "provenance": {"provider": provider},
            "rows": [{"augmentId": "A1", "winRate": 60.5}, {"augmentId": None, "winRate": 40.0}]}


def run(provider: str, patch: str = "26.19", build: dict | None = None):
    tmp = tempfile.TemporaryDirectory()
    data = Path(tmp.name)
    (data / "champions.json").write_text(json.dumps(LEGACY))
    (data / "meta.json").write_text(json.dumps(META))
    (data / "champion-build-feed.json").write_text(json.dumps(build or feed(provider, patch)))
    (data / "augment-stats-feed.json").write_text(json.dumps(stats(provider, patch)))
    (data / "augments.json").write_text(json.dumps(AUGMENTS))
    (data / "augment-winrate-feed.json").write_text(json.dumps(WINRATE))
    result = subprocess.run([sys.executable, str(SCRIPT)], env={**os.environ, "MAYHEM_DATA_DIR": str(data)},
                            capture_output=True, text=True)
    out = {n: json.loads((data / n).read_text()) for n in ("champions.json", "meta.json", "augments.json", "augment-winrate-feed.json")}
    tmp.cleanup()
    return result, out


class ChampionCatalogProviderTests(unittest.TestCase):
    def test_data_dir_follows_the_repos_mayhem_data_dir_override(self):
        # an isolated update-data.sh run exports MAYHEM_DATA_DIR only; reading it must not need a write
        with tempfile.TemporaryDirectory() as tmp:
            result = subprocess.run(
                [sys.executable, "-c", "import champion_catalog_provider as c; print(c.DATA_DIR)"],
                cwd=SCRIPT.parent, capture_output=True, text=True,
                env={**{k: v for k, v in os.environ.items() if k != "DATA_DIR"}, "MAYHEM_DATA_DIR": tmp})
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(Path(result.stdout.strip()).resolve(), Path(tmp).resolve())

    def test_aramgg_replaces_every_statistic_and_names_itself(self):
        result, out = run("aramgg")
        self.assertEqual(result.returncode, 0, result.stderr)
        rows = {r["slug"]: r for r in out["champions.json"]["champions"]}
        self.assertEqual((rows["ahri"]["tier"], rows["ahri"]["rank"], rows["ahri"]["win_rate"]), ("S+", 1, 54.0))
        self.assertEqual((rows["teemo"]["tier"], rows["teemo"]["rank"], rows["teemo"]["pick_rate"]), ("B", 3, 3.1))
        self.assertEqual(rows["teemo"]["kit_tags"], ["poke"], "non-statistical fields are kept")
        self.assertEqual(out["meta.json"]["source"], "https://aramgg.com")
        self.assertEqual(out["champions.json"]["scraped_at"], "2026-10-07T22:00:00Z")

    def test_a_champion_aramgg_does_not_list_gets_no_legacy_numbers(self):
        _, out = run("aramgg")
        zed = next(r for r in out["champions.json"]["champions"] if r["slug"] == "zed")
        self.assertEqual([zed[k] for k in ("tier", "rank", "win_rate", "pick_rate")], [None] * 4)

    def test_augment_win_rates_switch_as_a_whole(self):
        _, out = run("aramgg")
        rows = {r["slug"]: r for r in out["augments.json"]["augments"]}
        self.assertEqual((rows["tank-engine"]["win_rate"], rows["tank-engine"]["provenance"]["win_rate"]),
                         (60.5, "aramgg:augment-stats-feed"))
        self.assertEqual(rows["tank-engine"]["provenance"]["name"], "wiki")
        self.assertEqual((rows["blade"]["win_rate"], rows["blade"]["provenance"]["win_rate"]),
                         (None, "aramgg:augment-stats-feed:null"), "no arammayhem number survives")
        self.assertEqual(out["augments.json"]["counts"]["winRateCoverage"], 1)
        self.assertEqual((out["augment-winrate-feed.json"]["source"], out["augment-winrate-feed.json"]["win_rates"]),
                         ("aramgg", {"A1": 60.5}))

    def test_aramkit_owns_the_catalog_the_same_way(self):
        result, out = run("aramkit")
        self.assertEqual(result.returncode, 0, result.stderr)
        rows = {r["slug"]: r for r in out["champions.json"]["champions"]}
        self.assertEqual((rows["ahri"]["tier"], rows["ahri"]["rank"]), ("S+", 1))
        self.assertEqual(out["meta.json"]["source"], "https://aramkit.com")
        aug = {r["slug"]: r for r in out["augments.json"]["augments"]}
        self.assertEqual(aug["tank-engine"]["provenance"]["win_rate"], "aramkit:augment-stats-feed")
        self.assertEqual(out["augment-winrate-feed.json"]["source"], "aramkit")

    def test_rank_follows_the_providers_own_rank_when_the_feed_carries_it(self):
        # ARAMKit ranks by a confidence-adjusted win rate, so a higher raw win rate on fewer games can sit
        # below a lower one: ahri 54.0 raw is ranked 2nd, lux 52.0 raw is ranked 1st
        build = feed("aramkit")
        build["champions"]["ahri"]["sourceRank"] = 2
        build["champions"]["lux"]["sourceRank"] = 1
        build["champions"]["teemo"]["sourceRank"] = 3
        _, out = run("aramkit", build=build)
        rows = {r["slug"]: r for r in out["champions.json"]["champions"]}
        self.assertEqual((rows["lux"]["rank"], rows["ahri"]["rank"], rows["teemo"]["rank"]), (1, 2, 3))
        self.assertEqual((rows["ahri"]["tier"], rows["lux"]["tier"]), ("S+", "S+"), "tier is untouched")

    def test_rank_falls_back_to_tier_then_win_rate_without_a_provider_rank(self):
        _, out = run("aramkit")
        rows = {r["slug"]: r for r in out["champions.json"]["champions"]}
        self.assertEqual((rows["ahri"]["rank"], rows["lux"]["rank"], rows["teemo"]["rank"]), (1, 2, 3))

    def test_augments_follow_the_provider_onto_a_new_patch(self):
        # augments.json is assembled before this step, from the previous meta.json; when the provider
        # publishes a newer patch, meta.json moves and augments.json must move with it (data-integrity gate)
        result, out = run("aramkit", patch="26.21")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(out["meta.json"]["patch"], "26.21")
        self.assertEqual(out["champions.json"]["patch"], "26.21")
        self.assertEqual(out["augments.json"]["patch"], "26.21")

    def test_legacy_feed_leaves_the_catalog_alone(self):
        result, out = run("arammayhem.com")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(out["champions.json"], LEGACY)
        self.assertEqual(out["meta.json"], META)
        self.assertEqual(out["augments.json"], AUGMENTS)
        self.assertEqual(out["augment-winrate-feed.json"], WINRATE)


if __name__ == "__main__":
    unittest.main()
