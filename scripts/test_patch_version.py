#!/usr/bin/env python3
"""One patch grammar everywhere: the Python and TypeScript parsers must agree."""

import json
import subprocess
import unittest
from pathlib import Path

import check_data_freshness
import stats_snapshots
from aramgg_adapter_contract import Observation  # noqa: F401  (contract imports the shared grammar)
from patch_version import compare_patches, is_patch, parse_patch, release_line, same_release

ROOT = Path(__file__).resolve().parent.parent
GRAMMAR = json.loads((ROOT / "scripts" / "fixtures" / "patch_grammar.json").read_text(encoding="utf-8"))
CASES = ["26.19", "26.19.1", "26.19.12", "26.20", "27.1", "1.2.3", "26.19.", "26.19.1.2", " 26.19", "26.x", "", "2026.1"]


class PatchVersion(unittest.TestCase):
    def test_grammar(self):
        self.assertEqual(parse_patch("26.19"), (26, 19, 0))
        self.assertEqual(parse_patch("26.19.1"), (26, 19, 1))
        for bad in ("26.19.", "26.19.1.2", " 26.19", "26.x", "", "2026.1", None):
            with self.subTest(bad=bad):
                self.assertFalse(is_patch(bad))

    def test_order_and_release_line(self):
        self.assertLess(compare_patches("26.19", "26.19.1"), 0)
        self.assertLess(compare_patches("26.19.9", "26.20"), 0)
        self.assertLess(compare_patches("26.24", "27.1"), 0)
        self.assertEqual(release_line("26.19.1"), "26.19")
        self.assertTrue(same_release("26.19", "26.19.1"))
        self.assertFalse(same_release("26.19", "26.20"))

    def test_shared_fixture(self):
        # the cases src/lib/__tests__/stats-provenance.test.ts pins for the TypeScript twin
        for patch, parsed in GRAMMAR["parse"]:
            with self.subTest(patch=patch):
                if parsed is None:
                    self.assertFalse(is_patch(patch))
                    with self.assertRaises(ValueError):
                        parse_patch(patch)
                else:
                    self.assertEqual(parse_patch(patch), tuple(parsed))
        for left, right, sign in GRAMMAR["compare"]:
            with self.subTest(left=left, right=right):
                self.assertEqual(compare_patches(left, right), sign)
        for left, right, same in GRAMMAR["sameRelease"]:
            with self.subTest(left=left, right=right):
                self.assertIs(same_release(left, right), same)

    def test_subsystems_share_it(self):
        # a hotfix of the published release is not "behind"
        self.assertEqual(check_data_freshness.patch_lag("26.19", "26.19.1"), 0)
        self.assertEqual(check_data_freshness.patch_lag("26.18", "26.19.1"), 1)
        self.assertIs(stats_snapshots.patch_key, check_data_freshness.patch_key)

    def test_typescript_twin_agrees(self):
        script = (
            "import { parsePatch, comparePatch, sameRelease } from './src/lib/patch';"
            f"const cases = {json.dumps(CASES)};"
            "console.log(JSON.stringify({parse: cases.map(parsePatch),"
            " cmp: [comparePatch('26.19','26.19.1'), comparePatch('26.19.9','26.20'), comparePatch('26.24','27.1')],"
            " same: [sameRelease('26.19','26.19.1'), sameRelease('26.19','26.20')]}));"
        )
        # Node runs the TypeScript itself (type stripping, Node 22.6+). tsx is no
        # dependency, so the old `npx --no-install tsx` always failed and every
        # failure was a skip: the check never ran. A failing TS side now fails.
        script = script.replace("'./src/lib/patch'", "'./src/lib/patch.ts'")
        try:
            out = subprocess.run(["node", "--experimental-strip-types", "--input-type=module", "-e", script],
                                 cwd=ROOT, capture_output=True, text=True, timeout=120)
        except FileNotFoundError:
            self.skipTest("node is not installed")
        self.assertEqual(out.returncode, 0, out.stderr[-500:])
        ts = json.loads(out.stdout.strip().splitlines()[-1])
        py = [list(parse_patch(c)) if is_patch(c) else None for c in CASES]
        self.assertEqual(ts["parse"], py)
        self.assertTrue(all(x < 0 for x in ts["cmp"]))
        self.assertEqual(ts["same"], [True, False])


if __name__ == "__main__":
    unittest.main()
