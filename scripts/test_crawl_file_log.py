#!/usr/bin/env python3

from __future__ import annotations

import unittest

from crawl_file_log import parse, summarise

GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"


def line(at: str, path: str, ip: str | None, ua: str) -> str:
    ip_json = "null" if ip is None else f'"{ip}"'
    return f'crawl-file {{"at":"{at}","path":"{path}","ip":{ip_json},"ua":"{ua}"}}\n'


class CrawlFileLogTests(unittest.TestCase):
    def test_only_crawl_file_lines_are_read(self):
        log = [
            " ✓ Ready in 412ms\n",
            line("2026-11-14T03:12:09.120Z", "/sitemap.xml", "66.249.66.1", GOOGLEBOT),
            "R2 put failed: 403 AccessDenied\n",
            "crawl-file {not json\n",
            'crawl-file {"path":"/sitemap.xml"}\n',
        ]
        entries = parse(log)
        self.assertEqual(len(entries), 1)
        self.assertEqual(entries[0]["path"], "/sitemap.xml")

    def test_a_googlebot_user_agent_counts_only_from_a_google_address(self):
        entries = parse([
            line("2026-11-14T03:12:09.120Z", "/sitemap.xml", "66.249.66.1", GOOGLEBOT),
            line("2026-11-14T03:12:10.000Z", "/sitemaps/pages.xml", "66.249.66.1", GOOGLEBOT),
            line("2026-11-14T05:00:00.000Z", "/sitemap.xml", "203.0.113.9", GOOGLEBOT),
            line("2026-11-14T06:00:00.000Z", "/sitemap.xml", None, GOOGLEBOT),
            line("2026-11-15T01:00:00.000Z", "/robots.txt", "198.51.100.7", "curl/8.7.1"),
        ])
        asked: list[str] = []

        def verify(ip: str, suffixes: tuple[str, ...]) -> bool:
            asked.append(ip)
            return ip.startswith("66.249.")

        counts = summarise(entries, verify)
        self.assertEqual(counts[("2026-11-14", "/sitemap.xml", "Googlebot")], 1)
        self.assertEqual(counts[("2026-11-14", "/sitemaps/pages.xml", "Googlebot")], 1)
        self.assertEqual(counts[("2026-11-14", "/sitemap.xml", "claims to be Googlebot")], 1)
        self.assertEqual(counts[("2026-11-14", "/sitemap.xml", "claims to be Googlebot (no address logged)")], 1)
        self.assertEqual(counts[("2026-11-15", "/robots.txt", "other")], 1)
        # one lookup per address, none for a user agent that claims nothing
        self.assertEqual(sorted(asked), ["203.0.113.9", "66.249.66.1"])

    def test_without_dns_the_label_says_it_is_only_the_user_agent(self):
        entries = parse([line("2026-11-14T03:12:09.120Z", "/sitemap.xml", "66.249.66.1", GOOGLEBOT)])
        counts = summarise(entries, None)
        self.assertEqual(counts[("2026-11-14", "/sitemap.xml", "Googlebot (user agent only)")], 1)


if __name__ == "__main__":
    unittest.main()
