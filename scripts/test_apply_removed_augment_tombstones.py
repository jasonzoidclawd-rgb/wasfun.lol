#!/usr/bin/env python3

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import apply_removed_augment_tombstones as tombstones

TOMBSTONE = {"slug": "gone", "name": "Gone", "flags": {"removed": True}}


class TombstoneTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.augments = self.dir / "augments.json"
        self.events = self.dir / "patch-events.json"
        self.snapshot = self.dir / "cdragon.json"
        self.events.write_text(json.dumps({"events": [
            {"entity_type": "augment", "change_kind": "removed", "slug": "gone"},
        ]}))
        for name, path in (("AUGMENTS_PATH", self.augments), ("PATCH_EVENTS_PATH", self.events),
                           ("CDRAGON_SNAPSHOT_PATH", self.snapshot)):
            patcher = mock.patch.object(tombstones, name, path)
            patcher.start()
            self.addCleanup(patcher.stop)
        patcher = mock.patch.dict(tombstones.REMOVED_TOMBSTONES, {"gone": TOMBSTONE}, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_a_missing_live_snapshot_fails_instead_of_meaning_nothing_is_live(self):
        # Without the snapshot the live check cannot run: a live augment would be tombstoned.
        self.augments.write_text(json.dumps({"augments": []}))
        with self.assertRaisesRegex(SystemExit, "cdragon"):
            tombstones.main()

    def test_a_tombstone_is_written_when_the_catalog_has_no_augments_key(self):
        self.augments.write_text(json.dumps({}))
        self.snapshot.write_text(json.dumps({"entities": []}))
        tombstones.main()
        written = json.loads(self.augments.read_text())
        self.assertEqual([row["slug"] for row in written["augments"]], ["gone"])

    def test_a_tombstone_for_a_live_augment_is_skipped(self):
        self.augments.write_text(json.dumps({"augments": []}))
        self.snapshot.write_text(json.dumps({"entities": [{"slug": "gone"}]}))
        tombstones.main()
        self.assertEqual(json.loads(self.augments.read_text())["augments"], [])


if __name__ == "__main__":
    unittest.main()
