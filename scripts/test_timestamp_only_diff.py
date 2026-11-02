#!/usr/bin/env python3

from __future__ import annotations

import unittest

from timestamp_only_diff import timestamp_only

HEADER = """diff --git a/public/data/pbe-preview.json b/public/data/pbe-preview.json
index 072fb93..cdf5f27 100644
--- a/public/data/pbe-preview.json
+++ b/public/data/pbe-preview.json
"""


class TimestampOnlyDiffTests(unittest.TestCase):
    def test_restamped_observation_times_are_timestamp_only(self):
        diff = HEADER + """@@ -7 +7 @@
-  "observed_at": "2026-11-02T01:23:32.331690Z",
+  "observed_at": "2026-11-02T03:46:36.637901Z",
@@ -38 +38 @@
-      "detected_at": "2026-11-02T01:23:32.331690Z",
+      "detected_at": "2026-11-02T03:46:36.637901Z",
@@ -90 +90 @@
-          "last_seen_at": "2026-11-02T01:23:32.331690Z"
+          "last_seen_at": "2026-11-02T03:46:36.637901Z"
"""
        self.assertTrue(timestamp_only(diff))

    def test_a_changed_value_is_a_real_change(self):
        diff = HEADER + """@@ -7,2 +7,2 @@
-  "observed_at": "2026-11-02T01:23:32Z",
-      "rarity": "gold",
+  "observed_at": "2026-11-02T03:46:36Z",
+      "rarity": "prismatic",
"""
        self.assertFalse(timestamp_only(diff))

    def test_an_added_event_is_a_real_change(self):
        diff = HEADER + """@@ -38,0 +39 @@
+      "detected_at": "2026-11-02T03:46:36Z",
"""
        self.assertFalse(timestamp_only(diff))

    def test_other_time_keys_are_not_ignored(self):
        diff = HEADER + """@@ -3 +3 @@
-  "released": "2026-11-04",
+  "released": "2026-11-05",
"""
        self.assertFalse(timestamp_only(diff))

    def test_an_empty_diff_is_not_timestamp_only(self):
        self.assertFalse(timestamp_only(""))


if __name__ == "__main__":
    unittest.main()
