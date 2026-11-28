#!/usr/bin/env python3

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from verify_public_bundle_boundary import verify_bundle_boundary


class PublicBundleBoundaryTests(unittest.TestCase):
    def _build(self, root: Path) -> None:
        (root / ".next/static/chunk").mkdir(parents=True)
        (root / ".next/server/app/[locale]/patch-notes").mkdir(parents=True)

    def test_clean_production_artifacts_pass(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            self._build(root)
            (root / ".next/static/chunk/app.js").write_bytes(b"public projection only")
            self.assertEqual(verify_bundle_boundary(root)["leaks"], 0)

    def test_internal_lineage_marker_fails(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            self._build(root)
            (root / ".next/static/chunk/app.js").write_bytes(b"comparison")
            with self.assertRaisesRegex(ValueError, "boundary violation"):
                verify_bundle_boundary(root)

    def test_a_prerendered_page_is_scanned_too(self):
        # server-rendered props reach the browser in the page's HTML and RSC payload,
        # not in a static chunk; server code itself (page.js) is not shipped
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            self._build(root)
            page = root / ".next/server/app/en/augments"
            page.mkdir(parents=True)
            (page / "tank-engine.js").write_bytes(b"server code may say comparison")
            self.assertEqual(verify_bundle_boundary(root)["leaks"], 0)
            (page / "tank-engine.rsc").write_bytes(b'1:{"first_seen_cycle":3}')
            with self.assertRaisesRegex(ValueError, "tank-engine.rsc"):
                verify_bundle_boundary(root)
            (page / "tank-engine.rsc").unlink()
            # translated prose may use the word; only the key, here escaped inside the
            # inline RSC string, or a file path is a leak
            (page / "tank-engine.html").write_bytes(b"<p>No snapshot comparison covers this patch</p>")
            self.assertEqual(verify_bundle_boundary(root)["leaks"], 0)
            (page / "tank-engine.html").write_bytes(b'<script>push("{\\"observed_cycles\\":[1]}")</script>')
            with self.assertRaisesRegex(ValueError, "tank-engine.html contains observed_cycles"):
                verify_bundle_boundary(root)
            (page / "tank-engine.html").write_bytes(b"<p>see data/internal/x.json</p>")
            with self.assertRaisesRegex(ValueError, "tank-engine.html contains data/internal/"):
                verify_bundle_boundary(root)


if __name__ == "__main__":
    unittest.main()
