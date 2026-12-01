#!/usr/bin/env python3
"""export_vitals.py: the token file must be private, the copies land in a private dated folder,
and a refused or failed read writes nothing."""

import os
import tempfile
import unittest
from pathlib import Path

from export_vitals import export, read_token, validate_base

TOKEN = "t" * 48


class ReadToken(unittest.TestCase):
    def test_refuses_a_token_file_others_can_read(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp, "token")
            path.write_text(TOKEN + "\n")
            os.chmod(path, 0o644)
            with self.assertRaises(SystemExit):
                read_token(path)
            os.chmod(path, 0o600)
            self.assertEqual(read_token(path), TOKEN)

    def test_refuses_a_short_or_missing_token(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp, "token")
            with self.assertRaises(SystemExit):
                read_token(path)
            path.write_text("short")
            os.chmod(path, 0o600)
            with self.assertRaises(SystemExit):
                read_token(path)


class ValidateBase(unittest.TestCase):
    def test_accepts_only_the_production_origin(self):
        self.assertEqual(validate_base("https://wasfun.lol"), "https://wasfun.lol")
        self.assertEqual(validate_base("https://wasfun.lol/"), "https://wasfun.lol")
        self.assertEqual(validate_base("https://WASFUN.LOL:443"), "https://wasfun.lol")

    def test_rejects_other_origins_and_url_components(self):
        for base in (
            "http://wasfun.lol",
            "https://example.com",
            "https://wasfun.lol.attacker.example",
            "https://user:pass@wasfun.lol",
            "https://wasfun.lol:444",
            "https://wasfun.lol/path",
            "https://wasfun.lol?token=leak",
            "https://wasfun.lol#fragment",
            "//wasfun.lol",
            "https://wasfun.lol:invalid",
        ):
            with self.subTest(base=base):
                with self.assertRaises(SystemExit):
                    validate_base(base)

    def test_export_rejects_untrusted_base_before_writing_or_sending_token(self):
        calls = []
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(SystemExit):
                export(
                    "https://attacker.example", 30, TOKEN, Path(tmp), "2026-12-01",
                    lambda url, token: calls.append((url, token)),
                )
            self.assertEqual(calls, [])
            self.assertEqual(list(Path(tmp).iterdir()), [])


class Export(unittest.TestCase):
    def test_writes_the_three_copies_in_a_private_dated_folder(self):
        asked = []

        def fetch(url, token):
            asked.append((url, token))
            return b'{"schema":1}' if "format=text" not in url else f"text {url}".encode()

        with tempfile.TemporaryDirectory() as tmp:
            folder = export("https://wasfun.lol", 30, TOKEN, Path(tmp), "2026-12-01", fetch)
            self.assertEqual(folder, Path(tmp, "2026-12-01"))
            self.assertEqual(sorted(p.name for p in folder.iterdir()), ["vitals-claude.txt", "vitals-neon.txt", "vitals.json"])
            self.assertEqual(folder.stat().st_mode & 0o777, 0o700)
            self.assertIn("audience=neon", Path(folder, "vitals-neon.txt").read_text())
            self.assertTrue(all(token == TOKEN and "range=30" in url for url, token in asked))
            self.assertTrue(all(TOKEN not in url for url, _ in asked))

    def test_a_failed_read_leaves_no_partial_copy(self):
        def fetch(url, token):
            if "audience=neon" in url:
                raise OSError("HTTP 401")
            return b"{}"

        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(OSError):
                export("https://wasfun.lol", 30, TOKEN, Path(tmp), "2026-12-01", fetch)
            self.assertFalse(Path(tmp, "2026-12-01").exists())


if __name__ == "__main__":
    unittest.main()
