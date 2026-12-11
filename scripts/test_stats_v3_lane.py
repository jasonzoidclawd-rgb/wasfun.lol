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
             aramkit_exit: int | tuple[int, ...] = 2, aramhex_exit: int = 2, own_exit: int = 2,
             cp_fails: bool = False) -> subprocess.CompletedProcess:
    """Stub python3: every step 'writes' its outputs; the step named fail_at exits 1.
    The ARAMKit, own-data, AramHex and ARAMGG steps exit `aramkit_exit` / `own_exit` /
    `aramhex_exit` / `aramgg_exit` (2 = not enabled) and write their provider's feeds only on 0.
    `aramkit_exit` may be a sequence: one exit per ARAMKit call, in order.
    Every invocation is logged to $DATA_DIR/../calls; an ARAMKit call made with
    WASFUN_ARAMHEX_GAP=off is logged with a trailing ":gap-off"."""
    kit_exits = " ".join(str(e) for e in (aramkit_exit if isinstance(aramkit_exit, tuple) else (aramkit_exit,)))
    stub = f"""#!/usr/bin/env bash
case "$1" in *fetch_aramkit_stats*) echo "$1${{WASFUN_ARAMHEX_GAP:+:gap-$WASFUN_ARAMHEX_GAP}}" >> "$DATA_DIR/../calls";;
  *) echo "$1" >> "$DATA_DIR/../calls";; esac
case "$1" in *fetch_aramkit_stats*)
  exits=({kit_exits})
  n=$(grep -c fetch_aramkit_stats "$DATA_DIR/../calls")
  code=${{exits[$((n - 1))]:-${{exits[-1]}}}}
  [ "$code" -eq 0 ] && for f in augment-stats-feed.json champion-build-feed.json; do echo '"provider": "aramkit"' > "$DATA_DIR/$f"; done
  exit "$code";;
esac
case "$1" in *fetch_own_stats*)
  [ {own_exit} -eq 0 ] && for f in augment-stats-feed.json champion-build-feed.json; do echo '"provider": "wasfun"' > "$DATA_DIR/$f"; done
  exit {own_exit};;
esac
case "$1" in *fetch_aramhex_stats*)
  [ {aramhex_exit} -eq 0 ] && for f in augment-stats-feed.json champion-build-feed.json; do echo '"provider": "aramhex"' > "$DATA_DIR/$f"; done
  exit {aramhex_exit};;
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
    if cp_fails:  # a backup copy that cannot be made (disk full, permissions)
        (bin_dir / "cp").write_text("#!/usr/bin/env bash\nexit 1\n")
        os.chmod(bin_dir / "cp", 0o755)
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

    def test_a_failed_backup_stops_the_lane_before_anything_can_be_deleted(self):
        # the lane runs with errexit off; the restore would otherwise rm a live feed that has no backup
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp) / "data"
            data.mkdir()
            for f in FILES[:3]:
                (data / f).write_text("old")
            result = run_lane(data, "never-matches", cp_fails=True)
            self.assertEqual(result.returncode, 1, result.stderr)
            for f in FILES[:3]:
                self.assertEqual((data / f).read_text(), "old", f)
            self.assertFalse((Path(tmp) / "calls").exists(), "no acquisition ran after the failed backup")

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


ARAMHEX = "scripts/fetch_aramhex_stats.py"
OWN = "scripts/fetch_own_stats.py"


class AramhexGapTests(unittest.TestCase):
    """AramHex only while ARAMKit steps aside (exit 4); whole feeds; ARAMKit takes them back."""

    def lane(self, aramkit_exit, aramhex_exit: int = 2, aramgg_exit: int = 0, feed: str | None = None):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        data = Path(tmp.name) / "data"
        data.mkdir()
        for f in FILES:
            (data / f).write_text("old")
        if feed is not None:
            (data / FILES[0]).write_text(feed)
            (data / FILES[1]).write_text(feed)
        result = run_lane(data, "nothing-fails", aramgg_exit, aramkit_exit=aramkit_exit, aramhex_exit=aramhex_exit)
        calls = (Path(tmp.name) / "calls").read_text().split()
        return result, calls, {f: (data / f).read_text().strip() for f in FILES}

    def test_aramkit_behind_and_aramhex_has_the_patch_promotes_aramhex_alone(self):
        result, calls, files = self.lane((4,), aramhex_exit=0)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls[:3], [ARAMKIT, OWN, ARAMHEX])
        self.assertEqual(calls.count(ARAMKIT), 1)
        self.assertNotIn("scripts/fetch_aramgg_stats.py", calls)
        self.assertNotIn("scripts/scrape_mayhem_stats.py", calls)

    def test_aramhex_without_the_patch_reruns_aramkit_without_the_riot_patch_check(self):
        result, calls, files = self.lane((4, 0), aramhex_exit=2)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls[:4], [ARAMKIT, OWN, ARAMHEX, f"{ARAMKIT}:gap-off"])
        self.assertNotIn("scripts/fetch_aramgg_stats.py", calls)

    def test_failed_aramhex_keeps_its_newer_feeds_when_aramkit_is_still_behind(self):
        feed = '{"provenance": {"provider": "aramhex"}}'
        result, calls, files = self.lane((4, 4), aramhex_exit=3, feed=feed)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls[:4], [ARAMKIT, OWN, ARAMHEX, f"{ARAMKIT}:gap-off"])
        self.assertNotIn("scripts/fetch_aramgg_stats.py", calls)
        self.assertNotIn("scripts/scrape_mayhem_stats.py", calls)

    def test_failed_aramkit_keeps_promoted_aramhex_feeds_and_never_tries_aramgg(self):
        feed = '{"provenance": {"provider": "aramhex"}}'
        result, calls, files = self.lane((3,), feed=feed)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(calls, [ARAMKIT])
        self.assertEqual(files[FILES[1]], feed)

    def test_aramkit_with_the_patch_takes_the_feeds_back_without_calling_aramhex(self):
        feed = '{"provenance": {"provider": "aramhex"}}'
        result, calls, files = self.lane((0,), aramhex_exit=0, feed=feed)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls[0], ARAMKIT)
        self.assertNotIn(ARAMHEX, calls)
        self.assertNotIn(OWN, calls)


class OwnDataGapTests(unittest.TestCase):
    """Own data first in the gap (owner decision 2026-12-11); below its gate AramHex runs as before."""

    def lane(self, aramkit_exit, own_exit: int = 2, aramhex_exit: int = 2, feed: str | None = None):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        data = Path(tmp.name) / "data"
        data.mkdir()
        for f in FILES:
            (data / f).write_text("old")
        if feed is not None:
            (data / FILES[0]).write_text(feed)
            (data / FILES[1]).write_text(feed)
        result = run_lane(data, "nothing-fails", 0, aramkit_exit=aramkit_exit, aramhex_exit=aramhex_exit,
                          own_exit=own_exit)
        calls = (Path(tmp.name) / "calls").read_text().split()
        return result, calls, {f: (data / f).read_text().strip() for f in FILES}

    def test_own_data_over_the_gate_promotes_alone_and_aramhex_is_not_asked(self):
        result, calls, files = self.lane((4,), own_exit=0, aramhex_exit=0)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls[:2], [ARAMKIT, OWN])
        self.assertNotIn(ARAMHEX, calls)
        self.assertNotIn("scripts/fetch_aramgg_stats.py", calls)
        self.assertNotIn("scripts/scrape_mayhem_stats.py", calls)

    def test_own_data_below_the_gate_hands_the_gap_to_aramhex(self):
        result, calls, files = self.lane((4,), own_exit=2, aramhex_exit=0)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls[:3], [ARAMKIT, OWN, ARAMHEX])

    def test_failed_own_data_keeps_its_newer_feeds_when_nobody_else_has_the_patch(self):
        feed = '{"provenance": {"provider": "wasfun"}}'
        result, calls, files = self.lane((4, 4), own_exit=3, aramhex_exit=2, feed=feed)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls[:4], [ARAMKIT, OWN, ARAMHEX, f"{ARAMKIT}:gap-off"])
        self.assertNotIn("scripts/fetch_aramgg_stats.py", calls)
        self.assertNotIn("scripts/scrape_mayhem_stats.py", calls)

    def test_failed_aramkit_keeps_promoted_own_feeds_and_never_tries_aramgg(self):
        feed = '{"provenance": {"provider": "wasfun"}}'
        result, calls, files = self.lane((3,), feed=feed)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(calls, [ARAMKIT])
        self.assertEqual(files[FILES[1]], feed)


if __name__ == "__main__":
    unittest.main()
