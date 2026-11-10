#!/usr/bin/env python3
"""Offline Friday review of same-period short metrics and guide visits."""
from __future__ import annotations

import argparse
import csv
import math
import re
import sys
from collections import defaultdict
from pathlib import Path


def read_rows(path: Path, columns: set[str]) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None or set(reader.fieldnames) != columns or len(reader.fieldnames) != len(columns):
            raise ValueError(f"{path}: expected columns {', '.join(sorted(columns))}")
        rows = list(reader)
    if any(set(row) != columns or any(value is None or not value.strip() for value in row.values()) for row in rows):
        raise ValueError(f"{path}: incomplete or extra CSV fields")
    return [{key: value.strip() for key, value in row.items()} for row in rows]


def count(value: str) -> int:
    if not re.fullmatch(r"[0-9]+", value):
        raise ValueError(f"expected a nonnegative integer, got {value!r}")
    return int(value)


def guide_path(value: str) -> str:
    if not re.fullmatch(r"/(?:[a-z]{2}(?:-[A-Z]{2})?/)?guides/[a-z0-9]+(?:-[a-z0-9]+)*", value):
        raise ValueError(f"expected a guide path, got {value!r}")
    return value


def review(shorts_path: Path, visits_path: Path) -> str:
    shorts = read_rows(shorts_path, {"short_id", "views", "average_retention", "skeleton", "guide_path"})
    visits = {}
    for row in read_rows(visits_path, {"guide_path", "visits"}):
        path = guide_path(row["guide_path"])
        if path in visits:
            raise ValueError(f"duplicate guide path: {path}")
        visits[path] = count(row["visits"])
    groups = defaultdict(list)
    seen = set()
    paths = set()
    for row in shorts:
        if row["short_id"] in seen:
            raise ValueError(f"duplicate short_id: {row['short_id']}")
        seen.add(row["short_id"])
        views = count(row["views"])
        retention = float(row["average_retention"])
        if not math.isfinite(retention) or retention < 0:
            raise ValueError("average_retention must be a finite nonnegative percentage")
        paths.add(guide_path(row["guide_path"]))
        groups[row["skeleton"]].append((views, retention))
    lines = ["Friday review — editorial thresholds, not statistical evidence.",
             "Use matching export periods. Guide visits are context, not attributed to shorts or skeletons."]
    if not groups:
        lines.append("No shorts to review.")
    for skeleton, rows in sorted(groups.items()):
        views = sum(v for v, _ in rows)
        measured = sum(v > 0 for v, _ in rows)
        retention = sum(v * r for v, r in rows) / views if views else 0
        if measured < 3 or views < 1000:
            verdict, reason = "change", "insufficient sample; collect at least 3 viewed shorts and 1000 views before keep/drop"
        elif retention >= 70:
            verdict, reason = "keep", "weighted retention >= 70%; repeat this structure"
        elif retention < 40:
            verdict, reason = "drop", "weighted retention < 40%; retire this structure for the next batch"
        else:
            verdict, reason = "change", "weighted retention 40% to <70%; rewrite the hook and shorten setup"
        metric = f"{retention:.1f}% weighted retention" if views else "retention unavailable"
        lines.append(f"{skeleton}: {verdict} — {reason} ({measured} viewed shorts, {views} views, {metric}).")
    for path in sorted(paths | visits.keys()):
        metric = f"{visits[path]} visits" if path in visits else "visits missing"
        lines.append(f"{path}: {metric} (page total; not attributed).")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("shorts", type=Path)
    parser.add_argument("visits", type=Path)
    args = parser.parse_args()
    try:
        print(review(args.shorts, args.visits))
    except (OSError, ValueError, csv.Error) as exc:
        print(f"shorts review: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
