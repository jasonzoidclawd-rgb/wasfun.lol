#!/usr/bin/env python3

from __future__ import annotations

import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from indexnow_submit import (
    BATCH_SIZE,
    ENDPOINT,
    PUBLIC_DIR,
    changed_urls,
    data_pages_for_today,
    find_key,
    own_dated,
    prerendered_only,
    run,
    sitemap_entries,
    url_locale,
)
from locale_registry import PRERENDERED_CODES

KEY = "0123456789abcdef0123456789abcdef"
NOW = datetime(2026, 10, 30, 0, 0, tzinfo=timezone.utc)
SITEMAP = """<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
<url><loc>https://wasfun.lol</loc><xhtml:link rel="alternate" hreflang="de" href="https://wasfun.lol/de" /><lastmod>2026-10-29T22:10:00.000Z</lastmod></url>
<url><loc>https://wasfun.lol/de/champions/ahri</loc><lastmod>2026-10-29T22:10:00.000Z</lastmod></url>
<url><loc>https://wasfun.lol/patch-notes/26-19</loc><lastmod>2026-09-24T00:00:00.000Z</lastmod></url>
<url><loc>https://wasfun.lol/guides/best-augments-for-marksmen</loc><lastmod>2026-10-29T00:00:00.000Z</lastmod></url>
<url><loc>https://wasfun.lol/no-date</loc></url>
<url><loc>https://elsewhere.example/de</loc><lastmod>2026-10-29T22:10:00.000Z</lastmod></url>
<url><loc>https://wasfun.lol/de/champions/ahri</loc><lastmod>2026-10-29T22:10:00.000Z</lastmod></url>
</urlset>"""


# The structural patch published the day before NOW: day 0 of the spread.
STATUS = json.dumps({"structural": {"patch": "26.21", "published_at": "2026-10-29T10:00:00Z"}})


def site(sitemap: str, status: str = STATUS):
    """A live site serving the key, the sitemap and pipeline-status.json."""

    def get(url: str):
        if url.endswith(f"/{KEY}.txt"):
            return 200, KEY
        if url.endswith("/data/pipeline-status.json"):
            return (200, status) if status else (404, "")
        return 200, sitemap

    return get


class IndexNowTests(unittest.TestCase):
    def test_only_same_host_urls_changed_inside_the_window_are_sent_once(self):
        urls = changed_urls(sitemap_entries(SITEMAP), "wasfun.lol", NOW, 26)
        self.assertEqual(
            urls,
            [
                "https://wasfun.lol",
                "https://wasfun.lol/de/champions/ahri",
                "https://wasfun.lol/guides/best-augments-for-marksmen",
            ],
        )

    def test_submits_with_the_live_key_and_batches_at_the_protocol_limit(self):
        many = "".join(
            f"<url><loc>https://wasfun.lol/guides/g{i}</loc><lastmod>2026-10-29T22:10:00Z</lastmod></url>"
            for i in range(BATCH_SIZE + 5)
        )
        sitemap = f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{many}</urlset>'
        posts: list[tuple[str, dict]] = []

        def get(url: str):
            return (200, KEY) if url.endswith(f"/{KEY}.txt") else (200, sitemap)

        def post(url: str, body: bytes) -> int:
            posts.append((url, json.loads(body)))
            return 202

        code, report = run("https://wasfun.lol/", KEY, now=NOW, get=get, post=post)
        self.assertEqual(code, 0, report)
        self.assertEqual([len(p["urlList"]) for _, p in posts], [BATCH_SIZE, 5])
        for url, payload in posts:
            self.assertEqual(url, ENDPOINT)
            self.assertEqual(payload["host"], "wasfun.lol")
            self.assertEqual(payload["key"], KEY)
            self.assertEqual(payload["keyLocation"], f"https://wasfun.lol/{KEY}.txt")

    def test_a_sitemap_index_is_followed_into_its_section_files(self):
        index = (
            '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
            "<sitemap><loc>https://wasfun.lol/sitemaps/pages.xml</loc></sitemap>"
            "<sitemap><loc>https://wasfun.lol/sitemaps/champions.xml</loc></sitemap>"
            "</sitemapindex>"
        )
        pages = (
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
            "<url><loc>https://wasfun.lol</loc><lastmod>2026-10-29T22:10:00Z</lastmod></url></urlset>"
        )
        champions = (
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
            "<url><loc>https://wasfun.lol/champions/ahri</loc><lastmod>2026-10-29T22:10:00Z</lastmod></url></urlset>"
        )
        bodies = {
            f"https://wasfun.lol/{KEY}.txt": KEY,
            "https://wasfun.lol/sitemap.xml": index,
            "https://wasfun.lol/sitemaps/pages.xml": pages,
            "https://wasfun.lol/sitemaps/champions.xml": champions,
            "https://wasfun.lol/data/pipeline-status.json": STATUS,
        }
        get = lambda url: (200, bodies[url]) if url in bodies else (404, "")  # noqa: E731
        sent: list[dict] = []
        code, report = run(
            "https://wasfun.lol", KEY, now=NOW, get=get, post=lambda url, body: sent.append(json.loads(body)) or 200
        )
        self.assertEqual(code, 0, report)
        self.assertEqual(sent[0]["urlList"], ["https://wasfun.lol", "https://wasfun.lol/champions/ahri"])

        bodies.pop("https://wasfun.lol/sitemaps/champions.xml")
        code, report = run("https://wasfun.lol", KEY, now=NOW, get=get, post=lambda url, body: 1 / 0)
        self.assertEqual(code, 1)
        self.assertIn("champions.xml returned HTTP 404", report[0])

    def test_url_locale_reads_the_prefix_and_defaults_to_english(self):
        self.assertEqual(url_locale("https://wasfun.lol"), "en")
        self.assertEqual(url_locale("https://wasfun.lol/champions/ahri"), "en")
        self.assertEqual(url_locale("https://wasfun.lol/zh-TW/augments/x"), "zh-TW")
        self.assertEqual(url_locale("https://wasfun.lol/pt-BR"), "pt-BR")

    def test_only_languages_built_at_deploy_time_are_sent(self):
        urls = [
            "https://wasfun.lol/champions/ahri",
            "https://wasfun.lol/de/champions/ahri",
            "https://wasfun.lol/pl/champions/ahri",
            "https://wasfun.lol/fr",
        ]
        self.assertEqual(
            prerendered_only(urls, ["en", "de"]),
            ["https://wasfun.lol/champions/ahri", "https://wasfun.lol/de/champions/ahri"],
        )
        # The shared registry decides; English (unprefixed) is always among them.
        self.assertIn("en", PRERENDERED_CODES)

    def test_on_demand_languages_are_held_back_unless_all_locales(self):
        sitemap = (
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
            "<url><loc>https://wasfun.lol/items/1</loc><lastmod>2026-10-29T22:10:00Z</lastmod></url>"
            "<url><loc>https://wasfun.lol/pl/items/1</loc><lastmod>2026-10-29T22:10:00Z</lastmod></url>"
            "</urlset>"
        )
        get = site(sitemap)
        for all_locales, expected in ((False, ["https://wasfun.lol/items/1"]), (True, ["https://wasfun.lol/items/1", "https://wasfun.lol/pl/items/1"])):
            posts: list[dict] = []
            code, report = run(
                "https://wasfun.lol", KEY, now=NOW, all_locales=all_locales, get=get,
                post=lambda url, body: posts.append(json.loads(body)) or 200,
            )
            self.assertEqual(code, 0, report)
            self.assertEqual(posts[0]["urlList"], expected)

    def test_guides_and_patch_notes_are_dated_by_their_own_text(self):
        self.assertTrue(own_dated("https://wasfun.lol/guides/best-augments-for-marksmen"))
        self.assertTrue(own_dated("https://wasfun.lol/zh-TW/guides/x"))
        self.assertTrue(own_dated("https://wasfun.lol/patch-notes"))
        self.assertTrue(own_dated("https://wasfun.lol/ko/patch-notes/26-19"))
        self.assertFalse(own_dated("https://wasfun.lol/guides"))
        self.assertFalse(own_dated("https://wasfun.lol"))
        self.assertFalse(own_dated("https://wasfun.lol/de/augments/bees"))

    def test_a_statistics_only_refresh_sends_no_data_page(self):
        # Bing flagged the daily ~12,000-URL push as batch mode (2026-11-22).
        old_patch = json.dumps({"structural": {"published_at": "2026-10-15T10:00:00Z"}})
        posts: list[dict] = []
        code, report = run(
            "https://wasfun.lol", KEY, now=NOW, get=site(SITEMAP, old_patch),
            post=lambda url, body: posts.append(json.loads(body)) or 200,
        )
        self.assertEqual(code, 0, report)
        self.assertEqual([p["urlList"] for p in posts], [["https://wasfun.lol/guides/best-augments-for-marksmen"]])
        self.assertIn("data pages: 0 sent today (day 15", report[1])

    def test_after_a_patch_data_pages_go_out_a_capped_slice_a_day_main_languages_first(self):
        pages = ["https://wasfun.lol/pl/items/1", "https://wasfun.lol/items/1", "https://wasfun.lol/pl/items/2",
                 "https://wasfun.lol/items/2", "https://wasfun.lol/de/items/1"]
        entries = [(url, datetime(2026, 10, 29, 22, 10, tzinfo=timezone.utc)) for url in pages]
        entries.append(("https://wasfun.lol/items/old", datetime(2026, 10, 1, tzinfo=timezone.utc)))
        published = datetime(2026, 10, 29, 10, 0, tzinfo=timezone.utc)
        slices = []
        for day in range(4):
            now = published + timedelta(days=day, hours=13)
            urls, index, total = data_pages_for_today(entries, "wasfun.lol", now, published, 2)
            self.assertEqual((index, total), (day, 5))
            slices.append(urls)
        self.assertIn("de", PRERENDERED_CODES)
        self.assertNotIn("pl", PRERENDERED_CODES)
        self.assertEqual(slices, [
            ["https://wasfun.lol/items/1", "https://wasfun.lol/items/2"],
            ["https://wasfun.lol/de/items/1", "https://wasfun.lol/pl/items/1"],
            ["https://wasfun.lol/pl/items/2"],
            [],
        ])

    def test_an_unknown_patch_date_sends_no_data_page(self):
        posts: list[dict] = []
        code, report = run(
            "https://wasfun.lol", KEY, now=NOW, get=site(SITEMAP, ""),
            post=lambda url, body: posts.append(json.loads(body)) or 200,
        )
        self.assertEqual(code, 0, report)
        self.assertEqual([p["urlList"] for p in posts], [["https://wasfun.lol/guides/best-augments-for-marksmen"]])
        self.assertIn("structural patch date unknown", report[1])

    def test_nothing_is_sent_when_the_key_file_is_not_live(self):
        posts: list[bytes] = []
        code, report = run(
            "https://wasfun.lol", KEY, now=NOW, get=lambda url: (404, ""), post=lambda url, body: posts.append(body) or 200
        )
        self.assertEqual(code, 1)
        self.assertEqual(posts, [])
        self.assertIn("not live", report[0])

    def test_a_rejected_batch_fails_the_run(self):
        get = lambda url: (200, KEY) if url.endswith(".txt") else (200, SITEMAP)  # noqa: E731
        code, report = run("https://wasfun.lol", KEY, now=NOW, get=get, post=lambda url, body: 403)
        self.assertEqual(code, 1)
        self.assertIn("rejected", report[-1])

    def test_dry_run_posts_nothing(self):
        get = lambda url: (200, KEY) if url.endswith(".txt") else (200, SITEMAP)  # noqa: E731
        code, report = run("https://wasfun.lol", KEY, now=NOW, dry_run=True, get=get, post=lambda url, body: 1 / 0)
        self.assertEqual(code, 0)
        self.assertIn("dry run", report[-1])

    def test_the_repository_ships_exactly_one_key_file(self):
        key = find_key(PUBLIC_DIR)
        self.assertRegex(key, r"^[0-9a-f]{32}$")
        self.assertEqual((PUBLIC_DIR / f"{key}.txt").read_text(encoding="utf-8").strip(), key)

    def test_a_missing_or_mismatched_key_file_is_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / f"{KEY}.txt").write_text("something else", encoding="utf-8")
            with self.assertRaises(SystemExit):
                find_key(Path(tmp))


if __name__ == "__main__":
    unittest.main()
