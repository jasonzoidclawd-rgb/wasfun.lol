#!/usr/bin/env python3
"""The publish gate runs every script test except the paused pipelines'."""

from __future__ import annotations

import unittest
from pathlib import Path

import run_unit_tests as R

HERE = Path(__file__).resolve().parent


class UnitTestGroupsTests(unittest.TestCase):
    def test_every_test_module_is_in_exactly_one_group(self):
        everything = sorted(p.stem for p in HERE.glob("test_*.py"))
        gate, paused = R.modules(False), R.modules(True)
        self.assertEqual(sorted(gate + paused), everything)
        self.assertFalse(set(gate) & set(paused))

    def test_the_paused_group_is_only_paused_pipelines(self):
        self.assertTrue(all(name.startswith(("test_shorts_", "test_replay_", "test_creator_")) for name in R.PAUSED))
        # every test of a paused pipeline is paused, so none of them holds back a publish
        prefixed = {p.stem for p in HERE.glob("test_*.py")
                    if p.stem.startswith(("test_shorts_", "test_replay_", "test_creator_"))}
        self.assertEqual(sorted(prefixed - R.PAUSED), [])
        # this file and the data lanes stay in the gate
        for name in ("test_run_unit_tests", "test_push_data_commit", "test_structural_clock"):
            self.assertIn(name, R.modules(False))


if __name__ == "__main__":
    unittest.main()
