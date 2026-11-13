#!/usr/bin/env python3
"""Who fetched robots.txt and the sitemaps, read from the web log.

The site proxy (src/proxy.ts) writes one line per fetch of /robots.txt,
/sitemap.xml and /sitemaps/*.xml:

    crawl-file {"at":"2026-11-14T03:12:09.120Z","path":"/sitemap.xml","ip":"66.249.66.1","ua":"...Googlebot/2.1..."}

This prints, per day, file and crawler, how many fetches there were. A user
agent is only a claim, so a fetch counts as Google's or Bing's own only when
its address resolves back to their crawler hosts and forward again to the same
address (the check Google and Microsoft document); the rest are listed as
"claims to be ...".

Usage (Mac mini):
    python3 scripts/crawl_file_log.py /opt/wasfun/log/web.log
    python3 scripts/crawl_file_log.py /opt/wasfun/log/web.log --no-dns   # offline: user agents only
"""

from __future__ import annotations

import argparse
import json
import socket
import sys
from collections import Counter
from typing import Callable, Iterable

MARK = "crawl-file "

# user-agent token -> (label, host suffixes the address must resolve to)
CRAWLERS: list[tuple[str, str, tuple[str, ...]]] = [
    ("googlebot", "Googlebot", (".googlebot.com", ".google.com")),
    ("google-inspectiontool", "Google inspection tool", (".googlebot.com", ".google.com")),
    ("bingbot", "Bingbot", (".search.msn.com",)),
]

Resolver = Callable[[str], bool]


def parse(lines: Iterable[str]) -> list[dict]:
    """The crawl-file entries in a log, skipping every other line and any broken one."""
    entries = []
    for line in lines:
        start = line.find(MARK)
        if start < 0:
            continue
        try:
            entry = json.loads(line[start + len(MARK):])
        except ValueError:
            continue
        if isinstance(entry, dict) and isinstance(entry.get("at"), str) and isinstance(entry.get("path"), str):
            entries.append(entry)
    return entries


def claimed(ua: str | None) -> tuple[str, tuple[str, ...]] | None:
    low = (ua or "").lower()
    for token, label, suffixes in CRAWLERS:
        if token in low:
            return label, suffixes
    return None


def dns_verified(ip: str, suffixes: tuple[str, ...]) -> bool:
    """Reverse then forward DNS: the address names a crawler host, and that host names the address."""
    try:
        host = socket.gethostbyaddr(ip)[0].lower()
        if not host.endswith(suffixes):
            return False
        return ip in {info[4][0] for info in socket.getaddrinfo(host, None)}
    except OSError:
        return False


def who(entry: dict, verify: Callable[[str, tuple[str, ...]], bool] | None, cache: dict[str, bool]) -> str:
    claim = claimed(entry.get("ua"))
    if claim is None:
        return "other"
    label, suffixes = claim
    if verify is None:
        return f"{label} (user agent only)"
    ip = entry.get("ip")
    if not isinstance(ip, str) or not ip:
        return f"claims to be {label} (no address logged)"
    if ip not in cache:
        cache[ip] = verify(ip, suffixes)
    return label if cache[ip] else f"claims to be {label}"


def summarise(entries: list[dict], verify: Callable[[str, tuple[str, ...]], bool] | None = dns_verified) -> Counter:
    """(day, path, crawler) -> fetches."""
    cache: dict[str, bool] = {}
    return Counter((entry["at"][:10], entry["path"], who(entry, verify, cache)) for entry in entries)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("log", nargs="+", help="web log file(s)")
    parser.add_argument("--no-dns", action="store_true", help="skip the DNS check; label by user agent only")
    args = parser.parse_args()

    entries: list[dict] = []
    for path in args.log:
        with open(path, encoding="utf-8", errors="replace") as handle:
            entries.extend(parse(handle))
    if not entries:
        print("no crawl-file lines: the release that logs them is not live yet, or nothing has asked")
        return 0

    counts = summarise(entries, None if args.no_dns else dns_verified)
    print(f"{'day':10}  {'file':24}  {'fetches':>7}  crawler")
    for (day, path, crawler), count in sorted(counts.items()):
        print(f"{day:10}  {path:24}  {count:7}  {crawler}")
    label = "Googlebot (user agent only)" if args.no_dns else "Googlebot"
    google = sum(count for (_, path, crawler), count in counts.items() if crawler == label and path != "/robots.txt")
    print(f"\nsitemap fetches by {'a Googlebot user agent (not verified)' if args.no_dns else 'verified Googlebot'}: {google}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
