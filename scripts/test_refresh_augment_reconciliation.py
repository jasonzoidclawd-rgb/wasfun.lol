#!/usr/bin/env python3
"""The reconciliation report follows augments.json's availability, so a refresh
that moves an augment between statuses no longer blocks the publish gate."""

import json
import shutil
import tempfile
import unittest
from pathlib import Path

import refresh_augment_reconciliation as r

REAL = Path(__file__).resolve().parent.parent / "data" / "internal"


def load():
    report = json.loads((REAL / r.REPORT).read_text(encoding="utf-8"))
    augments = json.loads((REAL / r.AUGMENTS).read_text(encoding="utf-8"))["augments"]
    return report, augments


class Refresh(unittest.TestCase):
    def test_committed_data_is_already_aligned(self):
        report, augments = load()
        self.assertEqual(r.serialize(r.refreshed(report, augments)), (REAL / r.REPORT).read_text(encoding="utf-8"))

    def test_two_augments_confirmed_live_upstream(self):
        # the 2026-09-26 failure: upstream confirmed two unverified_legacy augments as live
        report, augments = load()
        # the committed catalog may hold fewer than two legacy rows; demote removed ones to get two
        legacy = [a for a in augments if a["availability"]["status"] == "unverified_legacy"]
        removed = sorted((a for a in augments if a["availability"]["status"] == "removed"), key=lambda a: a["slug"])
        for a in removed[: max(0, 2 - len(legacy))]:
            a["availability"] = {**a["availability"], "status": "unverified_legacy"}
        report = r.refreshed(report, augments)
        before = report["availability"]["byStatus"]
        moved = sorted(a["slug"] for a in augments if a["availability"]["status"] == "unverified_legacy")[:2]
        for a in augments:
            if a["slug"] in moved:
                a["availability"] = {**a["availability"], "status": "confirmed_live"}
        out = r.refreshed(report, augments)
        self.assertEqual(out["availability"]["byStatus"]["confirmed_live"], before["confirmed_live"] + 2)
        self.assertEqual(out["availability"]["byStatus"]["unverified_legacy"], before["unverified_legacy"] - 2)
        self.assertEqual(out["unverifiedLegacy"]["count"], before["unverified_legacy"] - 2)
        self.assertFalse(set(moved) & {e["slug"] for e in out["unverifiedLegacy"]["augments"]})
        # the sections that are not derived from availability are untouched
        for key in ("wikiOnly", "wikiContradictions", "unmatched", "sourceCounts", "step7Backlog"):
            self.assertEqual(out[key], report[key], key)

    def test_a_newly_listed_augment_gets_a_fresh_entry_and_others_keep_theirs(self):
        report, augments = load()
        live = next(a for a in augments if a["availability"]["status"] == "confirmed_live")
        live["availability"] = {**live["availability"], "status": "removed"}
        out = r.refreshed(report, augments)
        rows = {e["slug"]: e for e in out["removed"]["augments"]}
        self.assertEqual(rows[live["slug"]]["signals"], live["availability"]["signals"])
        kept = report["removed"]["augments"][0]
        self.assertEqual(rows[kept["slug"]], kept)
        self.assertEqual([e["slug"] for e in out["removed"]["augments"]], sorted(rows))

    def test_curated_breaker_status_follows_augments(self):
        report, augments = load()
        target = report["curatedBreakerReconciliation"][0]["slug"]
        for a in augments:
            if a["slug"] == target:
                a["availability"] = {**a["availability"], "status": "disabled"}
        out = r.refreshed(report, augments)
        self.assertEqual(out["curatedBreakerReconciliation"][0]["availability"]["status"], "disabled")

    def test_an_unknown_status_is_refused(self):
        report, augments = load()
        augments[0]["availability"] = {**augments[0]["availability"], "status": "mystery"}
        with self.assertRaises(ValueError):
            r.refreshed(report, augments)

    def test_check_and_write(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            shutil.copy(REAL / r.REPORT, d / r.REPORT)
            shutil.copy(REAL / r.AUGMENTS, d / r.AUGMENTS)
            self.assertEqual(r.main(["--check"], data_dir=d), 0)
            doc = json.loads((d / r.AUGMENTS).read_text(encoding="utf-8"))
            victim = next(a for a in doc["augments"] if a["availability"]["status"] == "unverified_legacy")
            victim["availability"]["status"] = "confirmed_live"
            (d / r.AUGMENTS).write_text(json.dumps(doc), encoding="utf-8")
            self.assertEqual(r.main(["--check"], data_dir=d), 1)
            self.assertEqual(r.main([], data_dir=d), 0)
            self.assertEqual(r.main(["--check"], data_dir=d), 0)


if __name__ == "__main__":
    unittest.main()
