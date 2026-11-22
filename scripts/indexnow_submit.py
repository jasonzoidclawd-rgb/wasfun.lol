#!/usr/bin/env python3
"""Tell IndexNow search engines (Bing, Yandex, Naver, Seznam) which pages changed.

Bing's index feeds Bing, Copilot, DuckDuckGo and Yahoo answers, so a page it
re-crawls the day the data changes is a page those answers can quote with
today's numbers instead of last week's. IndexNow is the push channel for it:
one POST with the changed URLs instead of waiting for a crawl.

What counts as changed: a guide or a patch-note page carries the date of its
own text in the live sitemap's <lastmod>, and is sent when that date falls in
the last --window-hours. Every other page (champions, augments, items, tier
lists, home) is a data page whose <lastmod> moves with the daily statistics
refresh. Sending all of them each day (about 12,000 URLs a run in November
2026) is what Bing Webmaster Tools flagged on 2026-11-22 as "IndexNow is in
batch mode", so data pages are sent only after their game text changed: on
each of the days after the structural patch was published
(/data/pipeline-status.json `structural.published_at`), at most --daily-cap
of them a day, languages built at deploy time first, until each has been sent
once. A statistics-only refresh sends no data page; Bing still reads them from
the sitemap.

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
# Data pages sent per day after a patch: ~12,000 URLs take six daily runs.
DEFAULT_DAILY_CAP = 2_000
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


def own_dated(url: str) -> bool:
    """A guide or patch-note page: its <lastmod> is the date of its own text, not the data clock."""
    segments = urllib.parse.urlsplit(url).path.strip("/").split("/")
    if segments[0] in CODES:
        segments = segments[1:]
    if segments and segments[0] == "patch-notes":
        return True  # the list and each patch page
    return len(segments) >= 2 and segments[0] == "guides"  # a guide, not the /guides list


def structural_published_at(status_json: str) -> datetime | None:
    """When the live structural patch's game text was first published (pipeline-status.json)."""
    try:
        return parse_time((json.loads(status_json).get("structural") or {}).get("published_at"))
    except (ValueError, AttributeError):
        return None


def data_pages_for_today(
    entries: Iterable[tuple[str, datetime | None]],
    host: str,
    now: datetime,
    published_at: datetime,
    daily_cap: int,
) -> tuple[list[str], int, int]:
    """Today's slice of the data pages dated on or after the patch: (urls, day index, total).

    Day 0 is the first run after the patch was published. The order puts
    languages built at deploy time first, so English and the main languages
    go out on the first days.
    """
    seen: set[str] = set()
    pages = []
    for loc, lastmod in entries:
        if loc in seen or own_dated(loc) or lastmod is None or lastmod < published_at:
            continue
        if urllib.parse.urlsplit(loc).hostname != host:
            continue
        seen.add(loc)
        pages.append(loc)
    first = set(PRERENDERED_CODES)
    pages.sort(key=lambda url: url_locale(url) not in first)  # stable: sitemap order within each group
    day = int((now - published_at) // timedelta(days=1))
    if day < 0:
        return [], day, len(pages)
    return pages[day * daily_cap : (day + 1) * daily_cap], day, len(pages)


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
    daily_cap: int = DEFAULT_DAILY_CAP,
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
    urls = [url for url in changed_urls(entries, host, now, window_hours) if own_dated(url)]
    report.append(f"{len(urls)} guide and patch-note pages changed in the last {window_hours:g} h")

    status, status_json = get(f"{base}/data/pipeline-status.json")
    published_at = structural_published_at(status_json) if status == 200 else None
    if published_at is None:
        report.append(f"structural patch date unknown (pipeline-status.json HTTP {status}); no data page sent")
    else:
        data, day, total = data_pages_for_today(entries, host, now, published_at, daily_cap)
        report.append(
            f"data pages: {len(data)} sent today (day {day + 1} after the patch published {published_at:%Y-%m-%d %H:%MZ}, "
            f"{total} dated since, at most {daily_cap} a day)"
        )
        urls.extend(url for url in data if url not in urls)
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
    parser.add_argument("--daily-cap", type=int, default=DEFAULT_DAILY_CAP, help="data pages sent per day after a patch")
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
        daily_cap=args.daily_cap,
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
