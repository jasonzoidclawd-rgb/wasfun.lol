#!/usr/bin/env python3
"""`pipeline-status.json` must describe the FINAL outcome of the run.

Regression: the status was written at step 18, before the public export and the
roster-coverage gate. A run that failed one of those still left an artifact
claiming `{"overall": "ok"}` — the one file whose entire purpose is to report
degradation was able to lie about it.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "update-data.sh"


class PipelineStatusFinalizationTests(unittest.TestCase):
    def test_final_status_write_happens_after_every_required_gate(self):
        text = SCRIPT.read_text(encoding="utf-8")
        finalize = text.index("write_pipeline_status ok")
        for gate in (
            "python3 scripts/export_public_catalog.py",
            "python3 scripts/check_roster_coverage.py",
        ):
            self.assertLess(
                text.index(gate), finalize, f"{gate} must run before the final status write"
            )

    def test_run_is_marked_in_flight_before_any_lane(self):
        text = SCRIPT.read_text(encoding="utf-8")
        self.assertLess(
            text.index("write_pipeline_status running"),
            text.index('step "1/19'),
        )

    def test_exit_before_completion_is_recorded_as_failed(self):
        """A required gate failing after an optimistic write must not leave 'ok'."""
        with tempfile.TemporaryDirectory() as tmp:
            data_dir = Path(tmp)
            # Seed the exact hazard: a stale success from a previous run.
            (data_dir / "pipeline-status.json").write_text(
                json.dumps({"overall": "ok", "note": "stale"}), encoding="utf-8"
            )
            env = {**os.environ, "MAYHEM_DATA_DIR": str(data_dir)}
            result = subprocess.run(
                ["bash", str(SCRIPT)],
                cwd=str(ROOT), env=env, capture_output=True, text=True,
            )
            self.assertNotEqual(result.returncode, 0, "run was expected to fail")
            status = json.loads((data_dir / "pipeline-status.json").read_text())

        self.assertEqual(status["overall"], "failed")
        self.assertNotEqual(status["overall"], "ok")
        self.assertIn("before completing required gates", status.get("detail", ""))

    def test_isolated_run_does_not_publish_its_status(self):
        published_before = json.loads(
            (ROOT / "public" / "data" / "pipeline-status.json").read_text()
        )
        with tempfile.TemporaryDirectory() as tmp:
            env = {**os.environ, "MAYHEM_DATA_DIR": tmp}
            subprocess.run(
                ["bash", str(SCRIPT)],
                cwd=str(ROOT), env=env, capture_output=True, text=True,
            )
        published_after = json.loads(
            (ROOT / "public" / "data" / "pipeline-status.json").read_text()
        )
        self.assertEqual(published_before, published_after)


if __name__ == "__main__":
    unittest.main()


class AugmentStatsProvenanceTests(unittest.TestCase):
    """The recorded augment-stats source is read from the promoted feed, so it switches with the data."""

    def status_for(self, feed: dict | None) -> dict:
        text = SCRIPT.read_text(encoding="utf-8")
        function = re.search(r"write_pipeline_status\(\) \{.*?\nPY\n\}\n", text, re.S).group(0)
        with tempfile.TemporaryDirectory() as tmp:
            data_dir = Path(tmp)
            if feed is not None:
                (data_dir / "augment-stats-feed.json").write_text(json.dumps(feed), encoding="utf-8")
            env = {**os.environ, "MAYHEM_DATA_DIR": str(data_dir)}
            result = subprocess.run(
                ["bash", "-c", "set -euo pipefail; DEGRADED_LANES=()\n" + function + "\nwrite_pipeline_status ok"],
                cwd=tmp, env=env, capture_output=True, text=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            return json.loads((data_dir / "pipeline-status.json").read_text())["statistics"]["augment_stats"]

    def test_names_the_promoted_provider(self):
        for provider in ("aramgg", "arammayhem.com"):
            with self.subTest(provider=provider):
                stats = self.status_for({"provenance": {"provider": provider}, "patch": "26.20",
                                         "dataDate": "2026-10-07"})
                self.assertEqual(stats, {"provider": provider, "patch": "26.20", "data_date": "2026-10-07"})

    def test_missing_feed_records_nothing_rather_than_a_guess(self):
        self.assertEqual(self.status_for(None), {"provider": None, "patch": None, "data_date": None})


class StructuralLaneDegradationTests(unittest.TestCase):
    """A champion published without base stats is a gap, whether it was carried forward or never observed."""

    def status_for(self, degraded: dict) -> dict:
        text = SCRIPT.read_text(encoding="utf-8")
        function = re.search(r"write_pipeline_status\(\) \{.*?\nPY\n\}\n", text, re.S).group(0)
        with tempfile.TemporaryDirectory() as tmp:
            data_dir = Path(tmp)
            (data_dir / "cdragon-champion-latest.json").write_text(
                json.dumps({"degraded": degraded}), encoding="utf-8"
            )
            env = {**os.environ, "MAYHEM_DATA_DIR": str(data_dir)}
            result = subprocess.run(
                ["bash", "-c", "set -euo pipefail; DEGRADED_LANES=()\n" + function + "\nwrite_pipeline_status ok"],
                cwd=tmp, env=env, capture_output=True, text=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            return json.loads((data_dir / "pipeline-status.json").read_text())

    def test_bootstrapped_without_base_stats_degrades_the_lane(self):
        status = self.status_for({"base_stats_retained": [], "bootstrapped_without_base_stats": ["950"]})
        self.assertEqual(status["structural_lane"]["status"], "degraded")
        self.assertIn("cdragon-live", status["degraded_lanes"])
        self.assertEqual(status["overall"], "degraded")

    def test_carried_forward_base_stats_degrade_the_lane(self):
        status = self.status_for({"base_stats_retained": ["40"], "bootstrapped_without_base_stats": []})
        self.assertEqual(status["structural_lane"]["status"], "degraded")
        self.assertEqual(status["overall"], "degraded")

    def test_fully_observed_roster_is_ok(self):
        status = self.status_for({})
        self.assertEqual(status["structural_lane"]["status"], "ok")
        self.assertEqual(status["overall"], "ok")
