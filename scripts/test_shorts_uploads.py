"""Tests for data/shorts/uploads.json upload and performance tracker."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UPLOADS = ROOT / "data/shorts/uploads.json"
VALID_STATUSES = {"board_ready", "rendered", "uploaded", "dropped"}
VALID_LOCALES = {"zh-TW", "en", "ko", "zh-CN"}
METRIC_KEYS = {"views", "avg_view_pct", "viewed_vs_swiped_pct", "likes"}


class ShortsUploadsTrackerTests(unittest.TestCase):
    def test_uploads_tracker_schema_and_files(self) -> None:
        data = json.loads(UPLOADS.read_text(encoding="utf-8"))
        self.assertEqual(data.get("schema_version"), 1)
        entries = data.get("entries")
        self.assertIsInstance(entries, list)
        self.assertGreater(len(entries), 0)

        seen_boards: set[str] = set()
        for entry in entries:
            board = entry["board"]
            self.assertNotIn(board, seen_boards, f"duplicate board row: {board}")
            seen_boards.add(board)
            self.assertTrue((ROOT / "data/shorts" / board).is_file(), f"missing board file: {board}")
            self.assertIn(entry["locale"], VALID_LOCALES, board)
            self.assertIn(entry["status"], VALID_STATUSES, board)
            self.assertEqual(set(entry["metrics"].keys()), METRIC_KEYS, board)
            if entry["status"] == "dropped":
                self.assertTrue((entry.get("notes") or "").strip(), f"dropped row needs a reason: {board}")
            if entry["status"] == "uploaded":
                self.assertTrue(entry.get("uploaded_at"), f"uploaded row needs uploaded_at: {board}")


if __name__ == "__main__":
    unittest.main()
