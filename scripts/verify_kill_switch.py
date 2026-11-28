#!/usr/bin/env python3
"""Crawl a running build and prove the augment-statistics kill switch.

With WASFUN_AUGMENT_STATS=off the site must serve no augment statistic on any
page, static payload, script chunk or API response. This crawls:

- every URL in the sitemap (and nested sitemaps), rewritten onto --base;
- every /api/v1 resource and every public/data/*.json file;
- every /_next/static script the crawled pages reference;
- the augment-statistics APIs (decision evaluate / champion matrix, overlay
  bootstrap, overlay champion rates), which must answer 503 while the switch
  is off;

and runs three independent detectors on everything it fetches:

1. the `data-augment-stat` attribute every augment-number element carries;
2. JSON objects that name an augment and carry a numeric statistic;
3. a fingerprint: an augment's name, id or slug followed within a short window
   by that augment's own current win rate written as a rate: followed by "%",
   or right after a statistic key (`"win_rate":60.1`, `winRate: 60.1`). It reads
   the rendered text AND the raw body, so RSC flight payloads and inline JSON are
   covered. A bare number is not enough: base-stat tables are full of them.
   It does not depend on markup conventions, so it catches a surface that forgot
   the marker.

Any 5xx response fails the crawl: a page that crashed proves nothing.

--expect on inverts the verdict: at least one detection is required, which
proves the detectors see numbers when they are there.

Usage:
    python3 scripts/verify_kill_switch.py --base http://localhost:3000 --expect off [--max 0] [--report FILE]
"""

from __future__ import annotations

import argparse
from decimal import ROUND_HALF_UP, Decimal
import html as html_module
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
STATS_FEED = ROOT / "data" / "internal" / "augment-stats-feed.json"
CATALOG = ROOT / "data" / "internal" / "augments.json"
PUBLIC_DATA = ROOT / "public" / "data"

STAT_KEYS = {"win_rate", "winRate", "pick_rate", "pickRate", "appearanceRate", "lift", "letter", "grade",
             "score", "oracleScore"}
AUGMENT_KEYS = {"augmentId", "augmentSlug", "augment_id"}
WINDOW = 200
RATE_KEY = (r"(?:(?:win_?rate|winrate|pick_?rate|pickrate|appearance_?rate|appearancerate)[\\\"']*\s*[:=]\s*[\\\"']*"
            r"|\\?\"(?:w|wr|p|pr)\\?\"\s*:\s*)")  # quoted short keys; RSC payloads escape the quotes
OVERLAY_DATA = "/api/overlay/data"
STATS_APIS = (
    ("POST", "/api/decision/evaluate"),
    ("POST", "/api/decision/champion-matrix"),
    ("GET", "/api/overlay/bootstrap"),
    ("GET", "/api/overlay/champion-rates?champion=garen"),
    ("GET", "/api/augments/synergy?id=ARAM_TankEngine"),
    ("GET", "/api/augments/champions?id=ARAM_TankEngine"),
)


def fetch(url: str, method: str = "GET") -> tuple[int, str, str]:
    req = Request(url, method=method, data=b"{}" if method == "POST" else None,
                  headers={"User-Agent": "wasfun-kill-switch-crawl", "Content-Type": "application/json"})
    try:
        with urlopen(req, timeout=60) as resp:
            return resp.status, resp.headers.get("Content-Type", ""), resp.read().decode("utf-8", errors="replace")
    except HTTPError as exc:
        return exc.code, exc.headers.get("Content-Type", ""), exc.read().decode("utf-8", errors="replace")


# ── detectors ───────────────────────────────────────────────────────────────


def rate_strings(rate: float) -> set[str]:
    """Every way a page may print this rate: two decimals, one decimal, and both
    roundings of a half (Python's format rounds 56.25 to "56.2", JavaScript's
    toFixed(1) to "56.3"). The rounding starts from the feed's own number, which
    may carry more than two decimals (AramHex: 1.4493 is "1.45" and "1.4",
    never "1.5")."""
    half_up = str(Decimal(str(rate)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))
    return {f"{rate:.2f}", f"{rate:.1f}", half_up}


def load_fingerprints() -> list[tuple[str, list[str]]]:
    """(lower-cased token, [rate strings]) per augment the feed lists (live or
    not: a page must not show a retired row's rate either): its display name in
    every locale the catalog carries, its CDragon id and its slugs. Both its win
    rate and its pick rate are fingerprinted."""
    feed = json.loads(STATS_FEED.read_text(encoding="utf-8"))
    catalog = {a.get("augmentId"): a for a in json.loads(CATALOG.read_text(encoding="utf-8"))["augments"]}
    out = []
    for row in feed["rows"]:
        values_set: set[str] = set()
        for rate in (row.get("winRate"), row.get("pickRate")):
            if rate is None:
                continue
            values_set |= rate_strings(rate)
        if not values_set:
            continue
        values = sorted(values_set)
        aug = catalog.get(row.get("augmentId")) or {}
        # Display names as written (in every locale). Slugs and ids only when
        # distinctive: a bare word like "stats" (the slug of "Stats!") appears in
        # ordinary page text next to unrelated numbers.
        names = {row["name"], *[v for v in (aug.get("names") or {}).values() if isinstance(v, str)]}
        codes = {row["sourceSlug"], row.get("augmentId"), aug.get("slug")}
        names |= {c for c in codes if c and (len(c) >= 6 or any(ch in c for ch in "-_"))}
        for name in names:
            if len(name) >= 4:
                out.append((name.lower(), values))
    return out


# A grade letter is derived from the statistics, so it is one too: a rendered
# chip, or a letter prop in the RSC flight data a client component receives.
# Champion letters are the exception: they grade champions' own win rates, not
# augment statistics, so the switch leaves them on. They are marked
# data-grade-kind="champion" and reach client components as `grade`, not `letter`.
LETTER_PROP = re.compile(r'\\*"letter\\*"\s*:\s*\\*"(?:S\+|[SABCD])\\*"')
CHIP = re.compile(r'data-grade(?!-kind)\\*"?\s*[=:]\s*\\*"[SABCD]')
CHAMPION_KIND = re.compile(r'^.{0,40}?data-grade-kind\\*"?\s*[=:]\s*\\*"champion', re.S)


def detect_marker(body: str) -> list[str]:
    hits = []
    if "data-augment-stat" in body:
        hits.append("data-augment-stat attribute")
    if any(not CHAMPION_KIND.match(body[m.end():m.end() + 80]) for m in CHIP.finditer(body)):
        hits.append("grade letter chip")
    if LETTER_PROP.search(body):
        hits.append("grade letter in payload")
    return hits


def detect_json(body: str) -> list[str]:
    try:
        doc = json.loads(body)
    except ValueError:
        return []
    hits: list[str] = []

    def walk(node):
        if isinstance(node, dict):
            if AUGMENT_KEYS & node.keys():
                for key in STAT_KEYS & node.keys():
                    if isinstance(node[key], (int, float)) and not isinstance(node[key], bool):
                        hits.append(f"json {key} on {node.get('augmentId') or node.get('augmentSlug')}")
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(doc)
    return hits


def page_text(body: str, content_type: str) -> str:
    if "html" in content_type:
        body = re.sub(r"<script\b[^>]*>(?!\s*self\.__next_f)", " ", body)  # keep RSC payload text
        body = html_module.unescape(re.sub(r"<[^>]+>", " ", body))
    return re.sub(r"\s+", " ", body).lower()


def detect_fingerprint(text: str, fingerprints) -> list[str]:
    """The augment's own win rate, written as a rate, within WINDOW characters
    after one of its tokens: "60.1%" or "win_rate":60.1 (lower-cased text)."""
    hits = []
    for name, values in fingerprints:
        start = 0
        while (i := text.find(name, start)) >= 0:
            window = text[i + len(name) : i + len(name) + WINDOW]
            for value in values:
                number = re.escape(value) + r"(?![\d])"
                # eight locales print a comma decimal ("60,1 %"), Turkish puts % first ("%60,1")
                comma = re.escape(value.replace(".", ",")) + r"(?![\d])"
                if (re.search(r"(?<![\d.])" + number + r"\s*%", window) or re.search(RATE_KEY + number, window)
                        or re.search(r"(?<![\d,])" + comma + r"\s*%", window)
                        or re.search(r"%" + comma, window)):
                    hits.append(f"fingerprint {name!r} {value}")
                    break
            start = i + len(name)
    return hits


# ── crawl ───────────────────────────────────────────────────────────────────


def sitemap_urls(base: str) -> list[str]:
    seen, queue, pages = set(), [urljoin(base, "/sitemap.xml")], []
    while queue:
        url = queue.pop()
        if url in seen:
            continue
        seen.add(url)
        status, _, body = fetch(url)
        if status != 200:
            continue
        for loc in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", body):
            path = urlparse(loc).path or "/"
            target = urljoin(base, path)
            (queue if path.endswith(".xml") else pages).append(target)
    return sorted(set(pages))


def api_urls(base: str) -> list[str]:
    status, _, body = fetch(urljoin(base, "/api/v1"))
    urls = [urljoin(base, "/api/v1")]
    if status == 200:
        try:
            index = json.loads(body)
        except ValueError:
            index = {}
        resources = index.get("endpoints") or index.get("resources") or index.get("available") or []
        names = resources.keys() if isinstance(resources, dict) else resources
        urls += [urljoin(base, f"/api/v1/{name}") for name in names if isinstance(name, str)]
    urls += [urljoin(base, f"/data/{p.name}") for p in sorted(PUBLIC_DATA.glob("*.json"))]
    # what the overlay downloads: its augments carry win_rate next to slug and name
    urls.append(urljoin(base, OVERLAY_DATA))
    return urls


def overlay_withheld(body: str) -> bool | None:
    """The overlay data's own flag: true when it tells overlays to clear tiers and rates."""
    try:
        flags = json.loads(body).get("withheld") or {}
    except (ValueError, AttributeError):
        return None
    return flags.get("augmentStats") is True


def scan(url: str, fingerprints) -> dict:
    status, ctype, body = fetch(url)
    raw = re.sub(r"\s+", " ", html_module.unescape(body)).lower()
    hits = (detect_marker(body) + detect_json(body)
            + detect_fingerprint(page_text(body, ctype), fingerprints) + detect_fingerprint(raw, fingerprints))
    scripts = re.findall(r'src="(/_next/static/[^"]+\.js)"', body) if "html" in ctype else []
    return {"url": url, "status": status, "hits": hits, "scripts": scripts}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--expect", choices=("off", "on"), required=True)
    ap.add_argument("--max", type=int, default=0, help="cap the number of sitemap pages (0 = all)")
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--report", type=Path)
    ap.add_argument("--old-paths", type=Path,
                    help="paths published before this build (one per line, e.g. the production sitemap's); "
                         "each must still resolve, directly or by redirect, never 404")
    args = ap.parse_args(argv)

    fingerprints = load_fingerprints()
    pages = sitemap_urls(args.base)
    if args.max:
        pages = pages[: args.max]
    apis = api_urls(args.base)
    if not any("/api/v1/" in u for u in apis):
        raise SystemExit("found no /api/v1 resources to crawl; the index shape may have changed")
    targets = pages + apis
    with ThreadPoolExecutor(args.workers) as pool:
        results = list(pool.map(lambda u: scan(u, fingerprints), targets))
    scripts = sorted({urljoin(args.base, s) for r in results for s in r["scripts"]})
    with ThreadPoolExecutor(args.workers) as pool:
        results += list(pool.map(lambda u: scan(u, fingerprints), scripts))

    api_checks = []
    for method, path in STATS_APIS:
        status, _, body = fetch(urljoin(args.base, path), method)
        api_checks.append({"api": f"{method} {path}", "status": status, "body": body[:120]})
    status, _, body = fetch(urljoin(args.base, OVERLAY_DATA))
    withheld = overlay_withheld(body) if status == 200 else None

    old = []
    if args.old_paths:
        paths = [p.strip() for p in args.old_paths.read_text(encoding="utf-8").splitlines() if p.strip()]
        with ThreadPoolExecutor(args.workers) as pool:
            old = list(pool.map(lambda p: (p, fetch(urljoin(args.base, p))[0]), paths))

    hits = [r for r in results if r["hits"]]
    failed_fetch = [r for r in results if r["status"] >= 500]
    # a page the sitemap lists, or one published before, must never 404
    not_found = [r["url"] for r in results[: len(pages)] if r["status"] in (404, 410)]
    not_found += [urljoin(args.base, p) for p, status in old if status in (404, 410)]
    report = {
        "base": args.base, "expect": args.expect,
        "fetched": {"pages": len(pages), "apiAndData": len(targets) - len(pages), "scripts": len(scripts)},
        "detections": [{"url": r["url"], "hits": r["hits"][:5]} for r in hits],
        "statsApis": api_checks,
        "overlayWithheld": withheld,
        "serverErrors": [r["url"] for r in failed_fetch],
        "oldPathsChecked": len(old),
        "notFound": not_found,
    }
    ok = True
    if failed_fetch or not_found:
        ok = False
    elif args.expect == "off":
        ok = not hits and all(c["status"] == 503 for c in api_checks) and withheld is True
    else:
        ok = bool(hits) and withheld is False
    report["verdict"] = "pass" if ok else "fail"
    if args.report:
        args.report.write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("fetched", "statsApis", "overlayWithheld", "oldPathsChecked", "verdict")}, indent=1))
    for u in not_found[:20]:
        print(f"  404: {u}")
    for r in hits[:20]:
        print(f"  hit: {r['url']} {r['hits'][:3]}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
