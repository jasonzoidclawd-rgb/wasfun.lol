#!/usr/bin/env python3
"""Run the script unit tests in two groups (run from scripts/).

    python3 run_unit_tests.py           every test except the paused pipelines'
    python3 run_unit_tests.py --paused  only the paused pipelines' tests

The data publishers (update-data.yml, update-pbe-preview.yml) and the deploy's
green-CI record run the first group. The second runs in its own CI job that
gates nothing: the short-video and creator pipelines are paused (AGENTS.md,
step 4), and their storyboards read the published data, so a new patch turned
them red and stopped the 26.23 publish (Update Data run 44196475261). A red
paused-pipeline test still shows on every PR; it no longer holds back the
site's data or its deploys.
"""

from __future__ import annotations

import argparse
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent

# Tests of paused pipelines only (AGENTS.md "Paused (step 4)").
PAUSED = frozenset({
    "test_shorts_ledger",
    "test_shorts_render",
    "test_shorts_review",
    "test_replay_clips",
    "test_creator_watch",
    "test_shorts_taste_check",
    "test_shorts_uploads",
    "test_shorts_emotes",
    "test_shorts_game_audio",
    "test_replay_follow",
})


def modules(paused: bool) -> list[str]:
    names = sorted(p.stem for p in HERE.glob("test_*.py"))
    missing = PAUSED.difference(names)
    if missing:
        raise SystemExit(f"run_unit_tests: listed as paused but not found: {sorted(missing)}")
    return [name for name in names if (name in PAUSED) == paused]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--paused", action="store_true")
    args = parser.parse_args()
    sys.path.insert(0, str(HERE))
    suite = unittest.defaultTestLoader.loadTestsFromNames(modules(args.paused))
    result = unittest.TextTestRunner(verbosity=1).run(suite)
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
