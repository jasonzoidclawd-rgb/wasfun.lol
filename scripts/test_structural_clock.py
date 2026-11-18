#!/usr/bin/env python3
"""pipeline-status `structural.published_at` moves once per structural patch, never per daily run.

The sitemap dates data pages by it (src/lib/sitemap/entries.ts). Before it existed,
the 26.23 text went live on 2026-11-18 and all 4,186 augment URLs kept the
2026-11-15 statistics date, so IndexNow had nothing to send.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "update-data.sh"


def status_after(previous: dict | None, patch: str | None) -> dict:
    text = SCRIPT.read_text(encoding="utf-8")
    function = re.search(r"write_pipeline_status\(\) \{.*?\nPY\n\}\n", text, re.S).group(0)
    with tempfile.TemporaryDirectory() as tmp:
        data_dir = Path(tmp)
        if previous is not None:
            (data_dir / "pipeline-status.json").write_text(json.dumps(previous), encoding="utf-8")
        if patch is not None:
            (data_dir / "patch-metadata.json").write_text(json.dumps({"patch": patch}), encoding="utf-8")
        env = {**os.environ, "MAYHEM_DATA_DIR": str(data_dir)}
        result = subprocess.run(
            ["bash", "-c", "set -euo pipefail; DEGRADED_LANES=()\n" + function + "\nwrite_pipeline_status ok"],
            cwd=tmp, env=env, capture_output=True, text=True,
        )
        assert result.returncode == 0, result.stderr
        return json.loads((data_dir / "pipeline-status.json").read_text())


class StructuralClockTests(unittest.TestCase):
    def test_same_patch_keeps_the_first_publish_time(self):
        previous = {"structural": {"patch": "26.23", "published_at": "2026-11-18T11:14:41Z"}}
        self.assertEqual(status_after(previous, "26.23")["structural"]["published_at"], "2026-11-18T11:14:41Z")

    def test_a_new_patch_is_dated_by_this_run(self):
        previous = {"structural": {"patch": "26.22", "published_at": "2026-11-04T22:00:00Z"}}
        status = status_after(previous, "26.23")
        self.assertEqual(status["structural"]["published_at"], status["generated_at"])

    def test_no_previous_date_uses_this_run_late_rather_than_early(self):
        for previous in ({"structural": {"patch": "26.23"}}, None):
            with self.subTest(previous=previous):
                status = status_after(previous, "26.23")
                self.assertEqual(status["structural"]["published_at"], status["generated_at"])

    def test_unknown_patch_is_a_gap(self):
        self.assertIsNone(status_after(None, None)["structural"]["published_at"])


if __name__ == "__main__":
    unittest.main()
