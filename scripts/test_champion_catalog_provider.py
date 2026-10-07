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
]}
META = {"patch": "26.19", "scraped_at": "2026-10-06T00:00:00Z", "source": "https://arammayhem.com"}


def feed(provider: str) -> dict:
    return {"patch": "26.19", "fetchedAt": "2026-10-07T22:00:00Z", "provenance": {"provider": provider}, "champions": {
        "teemo": {"winRate": 49.0, "pickRate": 3.1, "sourceTier": 4},
        "ahri": {"winRate": 54.0, "pickRate": 6.0, "sourceTier": 1},
        "lux": {"winRate": 52.0, "pickRate": 5.0, "sourceTier": 1},
    }}


def run(provider: str):
    tmp = tempfile.TemporaryDirectory()
    data = Path(tmp.name)
    (data / "champions.json").write_text(json.dumps(LEGACY))
    (data / "meta.json").write_text(json.dumps(META))
    (data / "champion-build-feed.json").write_text(json.dumps(feed(provider)))
    result = subprocess.run([sys.executable, str(SCRIPT)], env={**os.environ, "DATA_DIR": str(data)},
                            capture_output=True, text=True)
    out = {n: json.loads((data / n).read_text()) for n in ("champions.json", "meta.json")}
    tmp.cleanup()
    return result, out


class ChampionCatalogProviderTests(unittest.TestCase):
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

    def test_legacy_feed_leaves_the_catalog_alone(self):
        result, out = run("arammayhem.com")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(out["champions.json"], LEGACY)
        self.assertEqual(out["meta.json"], META)


if __name__ == "__main__":
    unittest.main()
