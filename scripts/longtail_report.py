#!/usr/bin/env python3
"""Before/after table for the long-tail searches in data/seo/longtail-targets.json.

Search Console has no free API here (no service account), so the input is what
its Performance report exports: a Queries table and a Pages table per period,
as the CSV files inside the export zip or as tab-separated text copied from the
screen. Columns are read by position (name, clicks, impressions, CTR,
position), because the header row is written in the account's language.

    python3 scripts/longtail_report.py --before DIR --after DIR

Each DIR holds a queries file and a pages file (Queries.csv / Pages.csv from
the export, or queries.tsv / pages.tsv; Chinese export names 查詢.csv / 網頁.csv
are accepted too). Search Console lists only part of the searches behind a
page's clicks, so every target is reported twice: the search itself, and the
page it should land on. A missing row means Search Console showed none, which
is not the same as position zero.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import unicodedata
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
TARGETS = ROOT / "data" / "seo" / "longtail-targets.json"
QUERY_FILES = ("queries.tsv", "queries.csv", "Queries.csv", "查詢.csv", "查询.csv")
PAGE_FILES = ("pages.tsv", "pages.csv", "Pages.csv", "網頁.csv", "网页.csv")

Row = dict[str, float]


def number(text: str) -> float:
    cleaned = text.strip().replace(",", "").replace("%", "")
    return float(cleaned) if cleaned else 0.0


def query_key(text: str) -> str:
    """Searches compare without case, width or spacing differences."""
    return " ".join(unicodedata.normalize("NFKC", text).lower().split())


def page_key(text: str) -> str:
    """A page compares by its path: host, query string and trailing slash dropped."""
    path = unquote(urlsplit(text.strip()).path) if "://" in text else unquote(text.strip())
    return path.rstrip("/") or "/"


def read_table(path: Path, key) -> dict[str, Row]:
    text = path.read_text(encoding="utf-8-sig")
    delimiter = "\t" if "\t" in text.splitlines()[0] else ","
    rows: dict[str, Row] = {}
    for index, cells in enumerate(csv.reader(text.splitlines(), delimiter=delimiter)):
        if index == 0 or len(cells) < 5 or not cells[0].strip():
            continue
        rows[key(cells[0])] = {
            "clicks": number(cells[1]),
            "impressions": number(cells[2]),
            "position": number(cells[4]),
        }
    return rows


def read_period(folder: Path) -> tuple[dict[str, Row], dict[str, Row]]:
    def first(names: tuple[str, ...]) -> Path | None:
        return next((folder / name for name in names if (folder / name).is_file()), None)

    queries, pages = first(QUERY_FILES), first(PAGE_FILES)
    return (read_table(queries, query_key) if queries else {}, read_table(pages, page_key) if pages else {})


def cell(row: Row | None) -> str:
    if row is None:
        return "–"
    return f"{row['clicks']:g} / {row['impressions']:g} / {row['position']:.1f}"


def build_report(targets: list[dict], before, after) -> str:
    lines = [
        "| Target | Search (clicks / impressions / position) before → after | Page before → after |",
        "|---|---|---|",
    ]
    for target in targets:
        query = target.get("query")
        q_before = before[0].get(query_key(query)) if query else None
        q_after = after[0].get(query_key(query)) if query else None
        page = page_key(target["page"])
        lines.append(
            f"| {query or '(page only)'} → {target['page']} | {cell(q_before)} → {cell(q_after)} | "
            f"{cell(before[1].get(page))} → {cell(after[1].get(page))} |"
        )
    seen = sum(1 for t in targets if t.get("query") and query_key(t["query"]) in after[0])
    pages_seen = sum(1 for t in targets if page_key(t["page"]) in after[1])
    lines.append("")
    lines.append(f"After: {seen} of {sum(1 for t in targets if t.get('query'))} searches and {pages_seen} of {len(targets)} pages have a row.")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--before", type=Path, required=True)
    parser.add_argument("--after", type=Path, required=True)
    parser.add_argument("--targets", type=Path, default=TARGETS)
    args = parser.parse_args(argv)
    targets = json.loads(args.targets.read_text(encoding="utf-8"))["targets"]
    print(build_report(targets, read_period(args.before), read_period(args.after)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
