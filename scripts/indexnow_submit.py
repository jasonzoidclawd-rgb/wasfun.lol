#!/usr/bin/env python3
"""Tell IndexNow search engines (Bing, Yandex, Naver, Seznam) which pages changed.

Bing's index feeds Bing, Copilot, DuckDuckGo and Yahoo answers, so a page it
re-crawls the day the data changes is a page those answers can quote with
today's numbers instead of last week's. IndexNow is the push channel for it:
one POST with the changed URLs instead of waiting for a crawl.

What counts as changed comes from the live sitemap's <lastmod>: every page the
data refresh touched carries the refresh time, while patch-note pages keep
their own date and a guide keeps the date of its text. Only URLs modified in
the last --window-hours are sent, so an old patch page or an untouched guide
is never resubmitted.

By default only languages built at deploy time are pushed (locale_registry
PRERENDERED_CODES): every other language renders on its first request after
each deploy, and on Vercel's Hobby plan pushing ~9,000 of those URLs a day
paused the site on 2026-11-02 (Fluid Active CPU and ISR writes over their
limits). Since 2026-11-08 the site is self-hosted on the Mac mini, where such a
render costs no quota, so the scheduled run passes --all-locales
(verify-live-seo.yml): Bing feeds ChatGPT search, and its French and Spanish
pages are where those visitors land.

The key is public by design: it lives in public/<key>.txt and the engines
fetch it from the site to prove we own the host. The script refuses to submit
when the live copy of that file is missing, which is also how a broken deploy
stops it.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable, Iterable

from locale_registry import CODES, PRERENDERED_CODES

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT / "public"
DEFAULT_BASE_URL = "https://wasfun.lol"
ENDPOINT = "https://api.indexnow.org/indexnow"
# The protocol's per-request ceiling.
BATCH_SIZE = 10_000
DEFAULT_WINDOW_HOURS = 26
USER_AGENT = "wasfunlol-indexnow/1.0"
KEY_FILE = re.compile(r"^([0-9a-f]{32})\.txt$")
SITEMAP_NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"

Getter = Callable[[str], tuple[int, str]]
Poster = Callable[[str, bytes], int]


def find_key(public_dir: Path = PUBLIC_DIR) -> str:
    """The one public/<32 hex>.txt file whose content is its own name."""
    keys = [
        match.group(1)
        for path in sorted(public_dir.iterdir())
        if (match := KEY_FILE.match(path.name)) and path.read_text(encoding="utf-8").strip() == match.group(1)
    ]
    if len(keys) != 1:
        raise SystemExit(f"expected exactly one IndexNow key file in {public_dir}, found {len(keys)}")
    return keys[0]


def parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def child_sitemaps(xml_text: str) -> list[str]:
    """The section files a <sitemapindex> lists (empty for a plain <urlset>)."""
    root = ET.fromstring(xml_text)
    if root.tag != f"{SITEMAP_NS}sitemapindex":
        return []
    return [loc.strip() for loc in (s.findtext(f"{SITEMAP_NS}loc") for s in root.iter(f"{SITEMAP_NS}sitemap")) if loc]


def sitemap_entries(xml_text: str) -> list[tuple[str, datetime | None]]:
    root = ET.fromstring(xml_text)
    entries = []
    for url in root.iter(f"{SITEMAP_NS}url"):
        loc = url.findtext(f"{SITEMAP_NS}loc")
        if loc:
            entries.append((loc.strip(), parse_time(url.findtext(f"{SITEMAP_NS}lastmod"))))
    return entries


def changed_urls(
    entries: Iterable[tuple[str, datetime | None]],
    host: str,
    now: datetime,
    window_hours: float,
) -> list[str]:
    """Same-host URLs modified inside the window, each once, in sitemap order."""
    since = now - timedelta(hours=window_hours)
    seen: set[str] = set()
    urls = []
    for loc, lastmod in entries:
        if lastmod is None or lastmod < since or loc in seen:
            continue
        if urllib.parse.urlsplit(loc).hostname != host:
            continue
        seen.add(loc)
        urls.append(loc)
    return urls


DEFAULT_LOCALE = "en"


def url_locale(url: str) -> str:
    """The site language of a URL: its first path segment, else English (as-needed prefix)."""
    segments = urllib.parse.urlsplit(url).path.strip("/").split("/")
    return segments[0] if segments[0] in CODES else DEFAULT_LOCALE


def prerendered_only(urls: Iterable[str], prerendered: Iterable[str] = PRERENDERED_CODES) -> list[str]:
    """Drop URLs in languages that render on demand (each push costs a render and an ISR write)."""
    keep = set(prerendered)
    return [url for url in urls if url_locale(url) in keep]


def payloads(host: str, key: str, key_location: str, urls: list[str]) -> list[bytes]:
    return [
        json.dumps(
            {"host": host, "key": key, "keyLocation": key_location, "urlList": urls[i : i + BATCH_SIZE]}
        ).encode("utf-8")
        for i in range(0, len(urls), BATCH_SIZE)
    ]


def http_get(url: str) -> tuple[int, str]:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return response.status, response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as error:
        return error.code, ""


def http_post(url: str, body: bytes) -> int:
    request = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={"Content-Type": "application/json; charset=utf-8", "User-Agent": USER_AGENT},
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code


def run(
    base_url: str,
    key: str,
    *,
    now: datetime,
    window_hours: float = DEFAULT_WINDOW_HOURS,
    dry_run: bool = False,
    all_locales: bool = False,
    get: Getter = http_get,
    post: Poster = http_post,
) -> tuple[int, list[str]]:
    """Returns (exit code, report lines)."""
    base = base_url.rstrip("/")
    host = urllib.parse.urlsplit(base).hostname or ""
    key_location = f"{base}/{key}.txt"
    report: list[str] = []

    status, body = get(key_location)
    if status != 200 or body.strip() != key:
        return 1, [f"key file {key_location} is not live (HTTP {status}); nothing submitted"]

    status, sitemap = get(f"{base}/sitemap.xml")
    if status != 200:
        return 1, [f"sitemap {base}/sitemap.xml returned HTTP {status}; nothing submitted"]
    entries = sitemap_entries(sitemap)
    for child in child_sitemaps(sitemap):
        # the index's own host may differ from --base on a preview; read each section from base
        child_url = f"{base}{urllib.parse.urlsplit(child).path}"
        status, section = get(child_url)
        if status != 200:
            return 1, [f"sitemap section {child_url} returned HTTP {status}; nothing submitted"]
        entries.extend(sitemap_entries(section))
    urls = changed_urls(entries, host, now, window_hours)
    report.append(f"{len(urls)} of {len(entries)} sitemap URLs changed in the last {window_hours:g} h")
    if not all_locales:
        changed = len(urls)
        urls = prerendered_only(urls)
        report.append(f"{len(urls)} of {changed} are in languages built at deploy time ({', '.join(PRERENDERED_CODES)}); only those are sent")
    if not urls:
        return 0, report
    if dry_run:
        report.append("dry run: nothing submitted")
        return 0, report

    failed = False
    for index, body_bytes in enumerate(payloads(host, key, key_location, urls), start=1):
        code = post(ENDPOINT, body_bytes)
        # 200 = accepted, 202 = accepted while the key is still being verified
        ok = code in (200, 202)
        failed |= not ok
        report.append(f"batch {index}: HTTP {code}{'' if ok else ' (rejected)'}")
    return (1 if failed else 0), report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL)
    parser.add_argument("--window-hours", type=float, default=DEFAULT_WINDOW_HOURS)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--all-locales",
        action="store_true",
        help="also send languages that render on demand (one render each on the host)",
    )
    args = parser.parse_args()

    code, report = run(
        args.base_url,
        find_key(),
        now=datetime.now(timezone.utc),
        window_hours=args.window_hours,
        dry_run=args.dry_run,
        all_locales=args.all_locales,
    )
    for line in report:
        print(line)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write("### IndexNow\n" + "".join(f"- {line}\n" for line in report))
    return code


if __name__ == "__main__":
    sys.exit(main())
