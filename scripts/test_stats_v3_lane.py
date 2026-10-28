#!/usr/bin/env python3
"""The v3 statistics lane restores every file it touched when any step fails."""

import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("update-data.sh").read_text(encoding="utf-8")
FUNCTION = re.search(r"run_stats_v3\(\) \{.*?\n\}\n", SCRIPT, re.S).group(0)
FILES = ("augment-stats-feed.json", "champion-build-feed.json", "changed-augments.json", "augment-kit-tags.json")
ARAMKIT = "scripts/fetch_aramkit_stats.py"


# what the ARAMGG lane also promotes on success: today's snapshot
SNAPSHOTTING_ARAMGG = 'mkdir -p "$DATA_DIR/stats-snapshots/2026-09-26"; echo new > "$DATA_DIR/stats-snapshots/2026-09-26/x.json.gz"'


def run_lane(data: Path, fail_at: str, aramgg_exit: int = 2, aramgg_extra: str = "",
             aramkit_exit: int = 2) -> subprocess.CompletedProcess:
    """Stub python3: every step 'writes' its outputs; the step named fail_at exits 1.
    The ARAMKit and ARAMGG steps exit `aramkit_exit` / `aramgg_exit` (2 = not
    enabled) and write their provider's feeds only on 0.
    Every invocation is logged to $DATA_DIR/../calls."""
    stub = f"""#!/usr/bin/env bash
echo "$1" >> "$DATA_DIR/../calls"
case "$1" in *fetch_aramkit_stats*)
  [ {aramkit_exit} -eq 0 ] && for f in augment-stats-feed.json champion-build-feed.json; do echo '"provider": "aramkit"' > "$DATA_DIR/$f"; done
  exit {aramkit_exit};;
esac
case "$1" in *fetch_aramgg_stats*)
  [ {aramgg_exit} -eq 0 ] && for f in augment-stats-feed.json champion-build-feed.json; do echo aramgg > "$DATA_DIR/$f"; done
  [ {aramgg_exit} -eq 0 ] && {{ {aramgg_extra or ':'}; }}
  exit {aramgg_exit};;
esac
for f in {' '.join(FILES)}; do echo new > "$DATA_DIR/$f"; done
case "$1" in *{fail_at}*) exit 1;; esac
exit 0
"""
    bin_dir = data.parent / "bin"
    bin_dir.mkdir(exist_ok=True)
    (bin_dir / "python3").write_text(stub)
    os.chmod(bin_dir / "python3", 0o755)
    env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}", "DATA_DIR": str(data)}
    return subprocess.run(["bash", "-c", FUNCTION + "\nrun_stats_v3"], env=env, capture_output=True, text=True)


class StatsLaneRollbackTests(unittest.TestCase):
    def test_every_file_is_restored_whichever_step_fails(self):
        for step in ("scrape_mayhem_stats", "changed_augments", "augment_kit_tags", "validate_stats_feeds"):
            with tempfile.TemporaryDirectory() as tmp:
                data = Path(tmp) / "data"
                data.mkdir()
                for f in FILES[:3]:
                    (data / f).write_text("old")
                result = run_lane(data, step)
                self.assertEqual(result.returncode, 1, step)
                for f in FILES[:3]:
                    self.assertEqual((data / f).read_text(), "old", f"{step}: {f}")
                self.assertFalse((data / FILES[3]).exists(), f"{step}: a file that did not exist is removed")

    def test_success_keeps_the_new_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp) / "data"
            data.mkdir()
            result = run_lane(data, "never-matches")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual((data / FILES[0]).read_text().strip(), "new")



class AramggRoutingTests(unittest.TestCase):
    """ARAMGG first; the legacy scrape only while ARAMGG isn't configured; never both."""

    def lane(self, aramgg_exit: int):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        data = Path(tmp.name) / "data"
        data.mkdir()
        for f in FILES:
            (data / f).write_text("old")
        result = run_lane(data, "nothing-fails", aramgg_exit)
        calls = (Path(tmp.name) / "calls").read_text().split()
        return result, calls, {f: (data / f).read_text().strip() for f in FILES}

    def test_promoted_aramgg_skips_the_legacy_scrape(self):
        result, calls, files = self.lane(0)
        self.assertEqual(result.returncode, 0)
        self.assertNotIn("scripts/scrape_mayhem_stats.py", calls)
        self.assertIn("scripts/fetch_aramgg_stats.py", calls)

    def test_unconfigured_aramgg_falls_back_to_the_legacy_scrape(self):
        result, calls, _ = self.lane(2)
        self.assertEqual(result.returncode, 0)
        self.assertIn("scripts/scrape_mayhem_stats.py", calls)

    def test_failed_aramgg_before_any_promotion_falls_back_to_the_legacy_scrape(self):
        # owner decision 17B: arammayhem stays the automatic fallback until ARAMGG's retirement gates pass
        result, calls, files = self.lane(3)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls[:3], [ARAMKIT, "scripts/fetch_aramgg_stats.py", "scripts/scrape_mayhem_stats.py"])
        self.assertEqual(files[FILES[0]], "new")
        self.assertIn("falling back to the legacy scrape", result.stderr)

    def test_failed_aramgg_never_replaces_promoted_aramgg_feeds(self):
        for code in (2, 3):
            with self.subTest(aramgg_exit=code):
                tmp = tempfile.TemporaryDirectory()
                self.addCleanup(tmp.cleanup)
                data = Path(tmp.name) / "data"
                data.mkdir()
                aramgg_feed = '{"provenance": {"provider": "aramgg"}}'
                (data / FILES[1]).write_text(aramgg_feed)
                result = run_lane(data, "nothing-fails", code)
                calls = (Path(tmp.name) / "calls").read_text().split()
                self.assertEqual(result.returncode, 1)
                self.assertEqual(calls, [ARAMKIT, "scripts/fetch_aramgg_stats.py"])
                self.assertEqual((data / FILES[1]).read_text(), aramgg_feed)

    def test_legacy_scrape_never_replaces_promoted_aramgg_feeds(self):
        # the lane switched off (or the key removed) after ARAMGG feeds were promoted
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        data = Path(tmp.name) / "data"
        data.mkdir()
        aramgg_feed = '{"provenance": {"provider": "aramgg"}}'
        (data / FILES[0]).write_text(aramgg_feed)
        result = run_lane(data, "nothing-fails", 2)
        calls = (Path(tmp.name) / "calls").read_text().split()
        self.assertEqual(result.returncode, 1)
        self.assertNotIn("scripts/scrape_mayhem_stats.py", calls)
        self.assertEqual((data / FILES[0]).read_text(), aramgg_feed)

    def test_snapshots_go_back_with_the_feeds(self):
        # ARAMGG promotes feeds and a snapshot; a later step fails: both are rolled back
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        data = Path(tmp.name) / "data"
        (data / "stats-snapshots" / "2026-09-25").mkdir(parents=True)
        (data / "stats-snapshots" / "2026-09-25" / "old.json.gz").write_text("old")
        stub = SNAPSHOTTING_ARAMGG
        result = run_lane(data, "changed_augments", 0, aramgg_extra=stub)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(sorted(p.name for p in (data / "stats-snapshots").iterdir()), ["2026-09-25"])


class AramkitRoutingTests(unittest.TestCase):
    """ARAMKit first (owner decision 2026-10-13); ARAMGG and the legacy scrape only
    while ARAMKit is off or has never promoted; one provider's feeds, never mixed."""

    def lane(self, aramkit_exit: int, aramgg_exit: int = 2, feed: str | None = None):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        data = Path(tmp.name) / "data"
        data.mkdir()
        for f in FILES:
            (data / f).write_text("old")
        if feed is not None:
            (data / FILES[1]).write_text(feed)
        result = run_lane(data, "nothing-fails", aramgg_exit, aramkit_exit=aramkit_exit)
        calls = (Path(tmp.name) / "calls").read_text().split()
        return result, calls, {f: (data / f).read_text().strip() for f in FILES}

    def test_promoted_aramkit_calls_neither_aramgg_nor_the_legacy_scrape(self):
        result, calls, files = self.lane(0)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls[0], ARAMKIT)
        self.assertNotIn("scripts/fetch_aramgg_stats.py", calls)
        self.assertNotIn("scripts/scrape_mayhem_stats.py", calls)

    def test_failed_aramkit_keeps_promoted_aramkit_feeds(self):
        feed = '{"provenance": {"provider": "aramkit"}}'
        result, calls, files = self.lane(3, aramgg_exit=0, feed=feed)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(calls, [ARAMKIT])
        self.assertEqual(files[FILES[1]], feed)

    def test_failed_aramkit_before_any_promotion_tries_aramgg(self):
        result, calls, files = self.lane(3, aramgg_exit=0)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls[:2], [ARAMKIT, "scripts/fetch_aramgg_stats.py"])
        self.assertNotIn("scripts/scrape_mayhem_stats.py", calls)
        self.assertIn("trying ARAMGG", result.stderr)

    def test_aramkit_switched_off_hands_its_feeds_to_aramgg_as_a_whole(self):
        feed = '{"provenance": {"provider": "aramkit"}}'
        result, calls, files = self.lane(2, aramgg_exit=0, feed=feed)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls[:2], [ARAMKIT, "scripts/fetch_aramgg_stats.py"])
        self.assertNotIn("scripts/scrape_mayhem_stats.py", calls)

    def test_legacy_scrape_never_replaces_promoted_aramkit_feeds(self):
        feed = '{"provenance": {"provider": "aramkit"}}'
        result, calls, files = self.lane(2, aramgg_exit=2, feed=feed)
        self.assertEqual(result.returncode, 1)
        self.assertNotIn("scripts/scrape_mayhem_stats.py", calls)
        self.assertEqual(files[FILES[1]], feed)


if __name__ == "__main__":
    unittest.main()
